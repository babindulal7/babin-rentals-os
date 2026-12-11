import { describe, it, expect } from 'vitest'
import { execFileSync, spawnSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as path from 'node:path'

const ROOT = process.cwd()

function trackedFiles(): string[] {
  const out = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' })
  return out.split('\0').filter(Boolean)
}

// Only allowlisted diagnostic categories are emitted; never log Git stderr or matches.
function checkedIndexedOutput(result: { status: number | null; signal: string | null; error?: Error & { code?: string }; stdout: string | null; stderr: string | null }): string[] {
  const code = result.error?.code
  const category = code === 'ENOBUFS' ? 'output-buffer' : code === 'E2BIG' ? 'argument-limit' : code === 'ETIMEDOUT' ? 'timeout' : result.error ? 'spawn-error' : result.signal ? 'signal' : result.stderr ? 'git-stderr' : 'git-exit'
  if (result.error || result.signal || result.stderr || (result.status !== 0 && result.status !== 1) || typeof result.stdout !== 'string') {
    throw new Error(`Failed to scan tracked Git content (category=${category}; exit=${result.status ?? 'none'})`)
  }
  if (result.status === 1) {
    if (result.stdout.length !== 0) throw new Error('Failed to scan tracked Git content (category=inconsistent-no-match)')
    return []
  }
  return result.stdout.split('\0').filter(Boolean)
}

function indexedMatches(pattern: string, candidates?: string[]): string[] {
  if (candidates?.length === 0) return []
  // Scan Git objects so thousands of cold Windows working-tree reads cannot
  // time out the gate. Git prints paths only, never the matching line.
  const result = spawnSync('git', ['--literal-pathspecs', 'grep', '--cached', '-z', '-l', '-E', '-e', pattern, '--', ...(candidates ?? [])], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  return checkedIndexedOutput(result)
}

describe('Indexed credential scan execution contract', () => {
  const clean = { status: 0, signal: null, stdout: '', stderr: '' }
  it('accepts successful path-only matches and clean no-match exit', () => {
    expect(checkedIndexedOutput({ ...clean, stdout: 'a.ts\0b.ts\0' })).toEqual(['a.ts', 'b.ts'])
    expect(checkedIndexedOutput({ ...clean, status: 1 })).toEqual([])
  })
  it('rejects errors even when Git reports a no-match exit', () => {
    expect(() => checkedIndexedOutput({ ...clean, status: 1, error: Object.assign(new Error('private diagnostic'), { code: 'ENOBUFS' }) })).toThrow('category=output-buffer')
    expect(() => checkedIndexedOutput({ ...clean, status: 1, stdout: 'a.ts\0' })).toThrow('inconsistent-no-match')
  })
  it('rejects interrupted and failed scans without exposing native diagnostic text', () => {
    expect(() => checkedIndexedOutput({ ...clean, status: null, signal: 'SIGTERM' })).toThrow('category=signal')
    expect(() => checkedIndexedOutput({ ...clean, status: 2, stderr: 'private diagnostic' })).toThrow(/^Failed to scan tracked Git content \(category=git-stderr; exit=2\)$/)
    expect(() => checkedIndexedOutput({ ...clean, stdout: null })).toThrow('Failed to scan tracked Git content')
  })
})

describe('BSEC-09 (P0 Batch 3): Secrets, Credentials, Separation & CI Log Redaction', () => {
  it('BSEC-09-01: repository contains no committed .env files, private keys, or live secret tokens', () => {
    const files = trackedFiles()

    const forbiddenEnvFiles = files.filter((f) => {
      const base = path.basename(f)
      if (base === '.env.example' || base === '.env.mock' || base === '.env.mock.example') return false
      return base === '.env' || base.startsWith('.env.') || /\.(pem|p12|key)$/i.test(base)
    })
    expect(forbiddenEnvFiles).toEqual([])

    const secretPatterns = [
      { name: 'Private Key Header', pattern: '-----BEGIN (RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----' },
      { name: 'Supabase Secret Key', pattern: '(^|[^A-Za-z0-9_])sb_secret_[A-Za-z0-9_-]{19,}[A-Za-z0-9_]($|[^A-Za-z0-9_])' },
      { name: 'AWS Access Key', pattern: '(^|[^A-Za-z0-9_])AKIA[0-9A-Z]{16}($|[^A-Za-z0-9_])' },
      { name: 'GitHub PAT', pattern: '(^|[^A-Za-z0-9_])(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})($|[^A-Za-z0-9_])' },
      { name: 'Resend Live Key', pattern: '(^|[^A-Za-z0-9_])re_[A-Za-z0-9]{24,}($|[^A-Za-z0-9_])' },
    ]

    const changed = execFileSync('git', ['diff', '--name-only', '--no-ext-diff', '-z', '--'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).split('\0').filter(Boolean)
    const scanned = (file: string) =>
      !/\.(png|jpg|jpeg|webp|woff2?|ico|pdf|rar|zip|lock)$/i.test(file) &&
      file !== 'package-lock.json' && file !== 'src/__tests__/secrets-and-credentials-hygiene.test.ts'
    // Scan every indexed file through Git and also inspect actual unstaged edits.
    const workingEdits = changed.filter(scanned).flatMap(file => {
      const full = path.join(ROOT, file)
      return fs.existsSync(full) && fs.statSync(full).isFile()
        ? [{ file, text: fs.readFileSync(full, 'utf8') }]
        : []
    })
    const findings: Array<{ file: string; pattern: string }> = []
    // One indexed scan on clean trees; classify only paths that actually match.
    // All original patterns and working-tree checks remain mandatory.
    const candidates = indexedMatches(secretPatterns.map(({ pattern }) => `(${pattern})`).join('|')).filter(scanned)
    for (const { name, pattern } of secretPatterns) {
      const matches = new Set(indexedMatches(pattern, candidates).filter(scanned))
      const changedPattern = new RegExp(pattern, 'm')
      for (const { file, text } of workingEdits) {
        if (changedPattern.test(text)) matches.add(file)
      }
      for (const file of matches) findings.push({ file, pattern: name })
    }
    expect(findings).toEqual([])
  })

  it('BSEC-09-02: frontend source and Vite config exclude service-role keys and disable sourcemaps', () => {
    const files = trackedFiles().filter(
      (f) =>
        (f.startsWith('src/') && !f.startsWith('src/archive/') && !/\.test\.[tj]sx?$/.test(f) && !f.includes('/__tests__/')) ||
        f === 'index.html' ||
        f === 'marketing.html'
    )

    const violations: string[] = []
    for (const rel of files) {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      if (/SUPABASE_SERVICE_ROLE_KEY|VITE_SUPABASE_SERVICE_ROLE|sb_secret_/i.test(text)) {
        violations.push(rel)
      }
    }
    expect(violations).toEqual([])

    const viteCfg = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8')
    expect(viteCfg).toMatch(/sourcemap:\s*false/)

    const siteEnv = fs.readFileSync(path.join(ROOT, 'scripts/check-site-env.mjs'), 'utf8')
    expect(siteEnv).toContain('sb_secret_|service_role')
    expect(siteEnv).toContain("payload.role !== 'anon'")
  })

  it('BSEC-09-03: staging/production guards enforce target separation and refuse production ref', () => {
    const stagingGuard = fs.readFileSync(path.join(ROOT, 'tests/e2e/staging-guard.mjs'), 'utf8')
    expect(stagingGuard).toContain('https://klhmsrunqrdxjudyhnkm.supabase.co')
    expect(stagingGuard).toContain('only the Babin staging project is permitted')

    const localApiGuard = fs.readFileSync(path.join(ROOT, 'scripts/check-local-api-access.mjs'), 'utf8')
    expect(localApiGuard).toMatch(/service_role|SAFETY BLOCK|requirePublicClientKey/i)
  })

  it('BSEC-09-04: staging credential remediation scripts do not hardcode static passwords or target production', () => {
    const remediate = fs.readFileSync(path.join(ROOT, 'scripts/remediate-staging-credentials.mjs'), 'utf8')
    expect(remediate).toContain('klhmsrunqrdxjudyhnkm')
    expect(remediate).toContain('randomBytes')
    expect(remediate).not.toMatch(/password\s*[:=]\s*['"][A-Za-z0-9!@#$%^&*]{8,}['"]/i)

    const seedUsers = fs.readFileSync(path.join(ROOT, 'scripts/e2e-seed-staging-users.mjs'), 'utf8')
    expect(seedUsers).toContain("STAGING_REF = 'klhmsrunqrdxjudyhnkm'")
    expect(seedUsers).toContain('randomBytes')
    expect(seedUsers).not.toMatch(/password\s*[:=]\s*['"][A-Za-z0-9!@#$%^&*]{8,}['"]/i)
  })

  it('BSEC-09-05: gitignore and backup/telemetry pipelines redact credentials and exclude sensitive artifacts', () => {
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
    for (const required of ['.env', '.env.*', '*.local', '*.pem', '*.p12', '*.key', 'playwright/.auth/']) {
      expect(gitignore).toContain(required)
    }

    const backupScript = fs.readFileSync(path.join(ROOT, 'scripts/backup-db.mjs'), 'utf8')
    expect(backupScript).toContain("key !== 'SUPABASE_DB_URL'")
    expect(backupScript).toContain("key !== 'PGPASSWORD'")
    expect(backupScript).toContain('Connection details are suppressed')

    const siteEnv = fs.readFileSync(path.join(ROOT, 'scripts/check-site-env.mjs'), 'utf8')
    expect(siteEnv).toContain('values are not printed')
  })
})
