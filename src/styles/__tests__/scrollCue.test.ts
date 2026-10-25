import { describe, it, expect } from 'vitest'
import uiV2Css from '../ui-v2.css?raw'
import moduleShellCss from '../../components/ui/module-shell/module-shell.css?raw'
import newRentalCss from '../../modules/rentals/new-rental-flow.css?raw'
import operationsCss from '../../modules/operations/operations.css?raw'

/**
 * Audit items 10 and 15 (22 Oct 2026): three tab strips scroll sideways and gave
 * no sign of it. At 375px Operations cut "Handover" mid-word and hid Return, Reset
 * and Cases; New Rental cut "Pricing" and hid Review. A shared edge-shadow rule in
 * `ui-v2.css` now marks whichever side still has content. jsdom has no layout, so
 * this pins the rule and that each strip really is a horizontal scroller (a cue
 * on something that never scrolls would be a lie); the on-screen result is
 * recorded in PROGRESS.md.
 */

const norm = (s: string) => s.replace(/\r\n/g, '\n')
const ui = norm(uiV2Css)

const STRIPS = ['.module-filter-bar__left', '.new-rental-jumpbar', '.operations-v2__queues'] as const

/** The declaration block of the rule that lists every strip as a selector. */
function cueRule(): string {
  const at = ui.indexOf('.module-filter-bar__left,\n.new-rental-jumpbar,\n.operations-v2__queues {')
  if (at < 0) return ''
  const open = ui.indexOf('{', at)
  return ui.slice(open + 1, ui.indexOf('\n}', open))
}

describe('scroll cue on sideways-scrolling tab strips', () => {
  const rule = cueRule()

  it('has one shared rule for all three strips', () => {
    expect(rule).not.toBe('')
  })

  it('draws a shadow gradient and a cover gradient on each side', () => {
    const image = /background-image:([\s\S]*?);/.exec(rule)?.[1] ?? ''
    expect((image.match(/linear-gradient/g) ?? []).length).toBe(4)
    expect(image).toContain('to right')
    expect(image).toContain('to left')
  })

  it('hides a shadow at its end of the strip: covers are `local`, shadows are `scroll`', () => {
    expect(rule).toMatch(/background-attachment:\s*local,\s*local,\s*scroll,\s*scroll/)
  })

  it('wins over each strip’s own background shorthand', () => {
    expect(rule).toMatch(/background-image:[\s\S]*!important;/)
    expect(rule).toMatch(/background-attachment:[^;]*!important/)
  })

  it.each(STRIPS)('%s names what it sits on, so its cover matches', (strip) => {
    const own = new RegExp(`${strip.replace('.', '\\.')} \\{ --cue-bg: var\\(--[a-z0-9-]+\\); \\}`)
    expect(ui).toMatch(own)
  })

  it('is applied only to strips that really scroll sideways', () => {
    expect(norm(moduleShellCss)).toMatch(/\.module-filter-bar__left \{[^}]*overflow-x:\s*auto/)
    expect(norm(newRentalCss)).toMatch(/\.new-rental-jumpbar \{[^}]*overflow-x:\s*auto/)
    expect(norm(operationsCss)).toMatch(/\.operations-v2__queues \{[^}]*overflow-x:\s*auto/)
  })
})
