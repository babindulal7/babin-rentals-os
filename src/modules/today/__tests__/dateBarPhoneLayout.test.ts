import { describe, it, expect } from 'vitest'
import dashboardCss from '../dashboard.css?raw'

/**
 * Audit item 16 (22 Oct 2026): at 375px Today's day switcher was 268px wide.
 * The date picker's `width: 0` flex basis made the bar's natural width ignore it,
 * so "Next 7 Days" wrapped onto three lines (50px wide, 58px tall) and the date
 * read "T…" in a 22px label. jsdom has no layout engine, so this pins the two
 * phone rules that fixed it by reading the shipped stylesheet; the measured
 * result is recorded in PROGRESS.md.
 */

const css = dashboardCss.replace(/\r\n/g, '\n')

/** The body of every `@media (max-width: 767px) { ... }` block, brace-matched. */
function phoneBlocks(source: string): string[] {
  const blocks: string[] = []
  const marker = '@media (max-width: 767px) {'
  let from = 0
  for (;;) {
    const at = source.indexOf(marker, from)
    if (at < 0) return blocks
    let depth = 1
    let i = at + marker.length
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++
      if (source[i] === '}') depth--
      i++
    }
    blocks.push(source.slice(at + marker.length, i - 1))
    from = i
  }
}

const decls = (block: string, selector: string): string | undefined => {
  const i = block.indexOf(selector)
  if (i < 0) return undefined
  const open = block.indexOf('{', i)
  return block.slice(open + 1, block.indexOf('}', open)).replace(/\/\*[\s\S]*?\*\//g, '')
}

const phone = phoneBlocks(css).find((b) => b.includes('.dashboard-page-date-bar')) ?? ''

describe('Today day switcher at phone width', () => {
  it('has phone rules for the bar at all', () => {
    expect(phone).not.toBe('')
  })

  it('takes the whole row instead of its squeezed natural width', () => {
    const bar = decls(phone, '.dashboard-page-date-bar {')
    expect(bar).toMatch(/width:\s*100%/)
    expect(bar).toMatch(/box-sizing:\s*border-box/)
  })

  it('keeps each day button on one line at its own width, so "Next 7 Days" cannot wrap', () => {
    const buttons = decls(phone, '.dashboard-page-date-bar > button {')
    expect(buttons).toMatch(/flex:\s*0 0 auto/)
    expect(buttons).toMatch(/white-space:\s*nowrap/)
  })

  it('still lets the date picker absorb what is left, with its ellipsis', () => {
    const block = phoneBlocks(css).find((b) => /\.dashboard-master-date-control__date-btn \{[^}]*flex:\s*1 1 0/.test(b)) ?? ''
    expect(block).not.toBe('')
    expect(css).toMatch(/\.dashboard-master-date-control__primary,\s*\.dashboard-master-date-control__secondary \{\s*overflow:\s*hidden;\s*text-overflow:\s*ellipsis/)
  })
})
