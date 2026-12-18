import { describe, expect, it } from 'vitest'
// `?raw` imports, as in breakpoints.test.ts: this project ships no @types/node.
import indexHtml from '../../../index.html?raw'
import bookingHtml from '../../../booking.html?raw'
import marketingHtml from '../../../marketing.html?raw'
import vercelJson from '../../../vercel.json?raw'
import nginxConf from '../../../nginx.conf?raw'
import pagesHeaders from '../../../public/_headers?raw'

/**
 * bug-review 2026-12-15 #36: the CSP allowed inline scripts. The pre-paint
 * scripts now live in public/boot/ and load by src, so every host config can
 * drop 'unsafe-inline' from script-src. Both halves are pinned here: an inline
 * script coming back to an entry page, or 'unsafe-inline' coming back to any
 * script-src, fails this test.
 */
describe('CSP without inline scripts (bug-review #36)', () => {
  it('no HTML entry page has an inline <script>', () => {
    for (const [name, html] of [
      ['index.html', indexHtml],
      ['booking.html', bookingHtml],
      ['marketing.html', marketingHtml],
    ] as const) {
      const inline = [...html.matchAll(/<script\b([^>]*)>/gi)].filter((m) => !/\bsrc\s*=/.test(m[1] ?? ''))
      expect(inline.map((m) => m[0]), name).toEqual([])
    }
  })

  it("every script-src in the host configs omits 'unsafe-inline' and 'unsafe-eval'", () => {
    for (const [name, text] of [
      ['vercel.json', vercelJson],
      ['nginx.conf', nginxConf],
      ['public/_headers', pagesHeaders],
    ] as const) {
      const directives = [...text.matchAll(/script-src\b([^;"]*)/g)].map((m) => m[1] ?? '')
      expect(directives.length, `${name} has a script-src`).toBeGreaterThan(0)
      for (const d of directives) {
        expect(d, name).not.toMatch(/'unsafe-inline'|'unsafe-eval'/)
      }
    }
  })
})
