import { describe, it, expect } from 'vitest'

/**
 * UI_UX_RULES §4 / §5 and Law 12 — no browser-native `alert()` or `confirm()`.
 * Failures render inline, successes use the toast, confirmations use
 * `ConfirmDialog`. Three `alert()` calls had survived in `DamageTab`,
 * `ReportTemplate` and `printSlip`; this is repo-wide so a fourth cannot arrive
 * unnoticed. Comments are stripped first, so a comment saying "no alert()" is
 * fine — the same technique `law17.test.ts` uses.
 */
const SOURCES = import.meta.glob<string>(
  [
    '/src/modules/**/*.{ts,tsx}',
    '/src/components/**/*.{ts,tsx}',
    '/src/lib/**/*.{ts,tsx}',
    '/src/actions/**/*.{ts,tsx}',
    '!**/__tests__/**',
  ],
  { query: '?raw', import: 'default', eager: true },
)

function code(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
}

/* `onConfirm(`, `.confirm(` on another object and `showAlert(` are not the
   native dialogs; only a bare call or one on window/globalThis is. */
const NATIVE = /(?:^|[^\w$.])(?:window\.|globalThis\.)?(?:alert|confirm)\s*\(/

describe('no native alert() / confirm() in application code', () => {
  it('scans the whole application, not a hand-picked list', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(150)
  })

  it('finds no call outside comments', () => {
    const hits: string[] = []
    for (const [path, src] of Object.entries(SOURCES)) {
      code(src).split('\n').forEach((line, n) => {
        if (NATIVE.test(line)) hits.push(`${path}:${n + 1}  ${line.trim().slice(0, 100)}`)
      })
    }
    expect(hits).toEqual([])
  })
})
