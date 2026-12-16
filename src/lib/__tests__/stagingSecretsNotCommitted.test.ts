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
