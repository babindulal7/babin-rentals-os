// bug-review 2026-12-15 #35: the staging synthetic-account password was
// committed in the acceptance docs, the SQL bundles and a remediation script.
// It is now the placeholder <STAGING_PASSWORD>. This test keeps a real value
// from coming back in the places it lived, without naming the value itself.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const isPlaceholder = (value: string) => value === '' || /^<[A-Z_]+>$/.test(value)

function trackedFiles(...pathspecs: string[]): string[] {
  return execFileSync('git', ['ls-files', '--', ...pathspecs], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)
}

describe('staging secrets are placeholders in the repo (bug-review #35)', () => {
  it('every BABIN_STAGING_*PASSWORD* assignment in tracked docs and env examples is a placeholder', () => {
    const files = trackedFiles('docs', '*.example', '*.md')
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      for (const m of text.matchAll(/^\s*#?\s*(BABIN_STAGING_[A-Z_]*PASSWORD[A-Z_]*)=(.*)$/gm)) {
        if (!isPlaceholder((m[2] ?? '').trim())) offenders.push(`${file}: ${m[1]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the acceptance SQL bundles set the password from a placeholder, not a literal', () => {
    const files = trackedFiles('docs/security/acceptance/staging_bundles/*.sql')
    expect(files.length).toBeGreaterThan(0)
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      for (const m of text.matchAll(/crypt\(\s*'([^']*)'/gi)) {
        if (!isPlaceholder(m[1] ?? '')) offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the acceptance docs name the password only by placeholder', () => {
    const files = trackedFiles('docs/security/acceptance/*.md')
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      // "synthetic test password (`...`)" / "bcrypt password `...`"
      for (const m of text.matchAll(/password[^`\n]{0,20}`([^`]+)`/gi)) {
        if (!isPlaceholder(m[1] ?? '') && !(m[1] ?? '').includes('=')) offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })
})

// bug-review #35 follow-up: a second staging password, shaped as a word,
// "Pass", a four-digit year and "!", was still committed as the fallback in the
// scripts/verify-staging-*.mjs helpers and in the docs/verification SQL. The
// scripts now read BABIN_STAGING_PASSWORD_<ROLE> or BABIN_STAGING_SYNTHETIC_PASSWORD
// and the SQL/docs use <STAGING_PASSWORD>. These checks look at the shape of a
// literal, never at the value itself.
// PROGRESS.md is edited only by the merge step, so it is left out here; the
// merge must replace the literal there too, then drop this exclusion.
const SHAPE_EXCLUDED = new Set(['PROGRESS.md'])
const STAGING_PASSWORD_SHAPE = /[A-Za-z]+Pass(?:19|20)\d{2}!/

function isTextFile(file: string): boolean {
  return /\.(?:m?[jt]sx?|cjs|json|sql|md|txt|toml|ya?ml|html|example|env|ps1|sh)$/i.test(file)
}

describe('no staging password literal is committed (bug-review #35 follow-up)', () => {
  it('no tracked text file holds a <Word>Pass<year>! literal', () => {
    const offenders = trackedFiles('.')
      .filter((file) => isTextFile(file) && !SHAPE_EXCLUDED.has(file))
      .filter((file) => STAGING_PASSWORD_SHAPE.test(readFileSync(join(ROOT, file), 'utf8')))
    expect(offenders).toEqual([])
  })

  it('scripts take passwords from the environment, never from a literal or a literal fallback', () => {
    const files = trackedFiles('scripts/*.mjs', 'scripts/**/*.mjs')
    expect(files.length).toBeGreaterThan(0)
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      // const password = '...'   /   const authPassword = "..."
      if (/\b(?:const|let|var)\s+\w*[pP]assword\w*\s*=\s*(['"`])(?!<[A-Z_]+>\1)[^'"`$\n]+\1/.test(text)) {
        offenders.push(`${file}: literal password`)
      }
      // process.env.X_PASSWORD || '...'
      if (/PASSWORD[\w\]`'"]*\s*\|\|\s*(['"`])(?!<[A-Z_]+>\1)[^'"`$\n]+\1/.test(text)) {
        offenders.push(`${file}: literal password fallback`)
      }
      // crypt('...') in generated SQL
      for (const m of text.matchAll(/crypt\(\s*'([^']*)'/gi)) {
        if (!isPlaceholder(m[1] ?? '')) offenders.push(`${file}: crypt literal`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the docs/verification SQL sets passwords from a placeholder and says to replace it', () => {
    const files = trackedFiles('docs/verification/*.sql', 'docs/verification/**/*.sql')
    const offenders: string[] = []
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8')
      const crypts = [...text.matchAll(/crypt\(\s*'([^']*)'/gi)].map((m) => m[1] ?? '')
      if (crypts.some((value) => !isPlaceholder(value))) offenders.push(`${file}: crypt literal`)
      if (crypts.includes('<STAGING_PASSWORD>') && !/replace every <STAGING_PASSWORD>/i.test(text)) {
        offenders.push(`${file}: no replace-before-running note`)
      }
    }
    expect(offenders).toEqual([])
  })
})
