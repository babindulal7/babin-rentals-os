import { describe, it, expect } from 'vitest'

/**
 * Audit item 9 (22 Oct 2026): every screen inside the shell gets exactly one
 * `<h1>`, and it is the header's current-page crumb (`components/shell/Header.tsx`).
 * Before that, 8 of 12 screens had none and three had their own, so a screen
 * reader's "next heading" key found nothing on most pages and a second `<h1>` on
 * the rest. An in-page title inside the shell is an `<h2>`.
 *
 * Two screens legitimately keep an `<h1>` because the shell header is not on
 * them: the sign-in card, and the Calendar full-view overlay, which covers the
 * header (`position: fixed; inset: 0`). Marketing pages have their own document.
 * Comments are stripped first, the way `law17.test.ts` does it.
 */
const SCREENS = import.meta.glob<string>(
  ['/src/modules/**/*.tsx', '/src/pages/**/*.tsx', '!**/__tests__/**'],
  { query: '?raw', import: 'default', eager: true },
)

const NO_SHELL_HEADER = ['/src/modules/auth/AuthCard.tsx', '/src/modules/calendar/Calendar.tsx']

function code(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
}

describe('one h1 per screen, owned by the shell header', () => {
  it('scans the whole screen layer, not a hand-picked list', () => {
    expect(Object.keys(SCREENS).length).toBeGreaterThan(150)
  })

  it('finds no in-page <h1> outside the two screens the header does not cover', () => {
    const hits: string[] = []
    for (const [path, src] of Object.entries(SCREENS)) {
      if (NO_SHELL_HEADER.includes(path)) continue
      code(src).split('\n').forEach((line, n) => {
        if (/<h1[\s>]/.test(line)) hits.push(`${path}:${n + 1}  ${line.trim().slice(0, 100)}`)
      })
    }
    expect(hits).toEqual([])
  })

  it('names the exceptions, so one cannot be added by editing this list quietly', () => {
    for (const path of NO_SHELL_HEADER) expect(/<h1[\s>]/.test(code(SCREENS[path] ?? ''))).toBe(true)
  })
})
