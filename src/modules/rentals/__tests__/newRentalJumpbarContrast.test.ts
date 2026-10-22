import { describe, it, expect } from 'vitest'
import flowCss from '../new-rental-flow.css?raw'
import themeCss from '../../../styles/theme.css?raw'

/**
 * The New Rental section tabs (`Client & dates · Equipment · …`).
 *
 * 22 Oct 2026: the active tab was painted `color: var(--st-primary-fg)` on a
 * `--card2` background. `--st-primary-fg` is an alias of `--on-primary`, the
 * text that sits ON a primary fill, so in the light theme it measured 255,255,255
 * on 237,243,250 — about 1.1:1, an invisible label on the one tab that says
 * where you are. This reads the SHIPPED css and theme files (same approach as
 * `scripts/check-contrast.cjs`), so it measures what merged.
 */

const css = flowCss.replace(/\r\n/g, '\n')
const theme = themeCss.replace(/\r\n/g, '\n')

function ruleBody(source: string, selector: string): string {
  const i = source.indexOf(selector)
  if (i < 0) throw new Error(`missing ${selector}`)
  const open = source.indexOf('{', i)
  return source.slice(open + 1, source.indexOf('\n}', open))
}

/** Hex custom properties declared in the block that opens with `selector`. */
function tokens(selector: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of ruleBody(theme, selector).matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    out[m[1] as string] = m[2] as string
  }
  return out
}

const channel = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}
function luminance(hex: string): number {
  const h = hex.replace('#', '')
  return (
    0.2126 * channel(parseInt(h.slice(0, 2), 16)) +
    0.7152 * channel(parseInt(h.slice(2, 4), 16)) +
    0.0722 * channel(parseInt(h.slice(4, 6), 16))
  )
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const active = ruleBody(
  css,
  ".new-rental-jumpbar button.is-active,\n.new-rental-jumpbar button[data-active='true']",
)
const decl = (prop: string) => new RegExp(`${prop}:\\s*var\\((--[a-z0-9-]+)\\)`).exec(active)?.[1]

describe('New Rental section tabs — the active tab is readable', () => {
  it('does not use an on-primary token as text on a non-primary background', () => {
      const declarations = active.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(declarations).not.toMatch(/--st-primary-fg|--on-primary/)
  })

  it('pairs the selected-state foreground and background tokens', () => {
    expect(decl('color')).toBe('--select-fg')
    expect(decl('background')).toBe('--select-bg')
  })

  it.each([
    ['light', ":root,\n:root[data-theme='light'] {"],
    ['dark', ":root[data-theme='dark'] {"],
    ['high-contrast', ":root[data-theme='high-contrast'] {"],
  ])('meets 4.5:1 in the %s theme', (_name, selector) => {
    const t = tokens(selector)
    const resolve = (name: string | undefined): string => {
      const v = name ? t[name] : undefined
      if (v) return v
      /* high-contrast defines the pair as aliases of --primary / --on-primary. */
      const alias = name
        ? new RegExp(`${name}:\\s*var\\((--[a-z0-9-]+)\\)`).exec(ruleBody(theme, selector))?.[1]
        : undefined
      const resolved = alias ? t[alias] : undefined
      if (!resolved) throw new Error(`${name} does not resolve in ${selector}`)
      return resolved
    }
    expect(ratio(resolve(decl('color')), resolve(decl('background')))).toBeGreaterThanOrEqual(4.5)
  })
})
