import { describe, it, expect } from 'vitest'
import moduleShellCss from '../module-shell.css?raw'
import uiV2Css from '../../../../styles/ui-v2.css?raw'
import themeCss from '../../../../styles/theme.css?raw'
import todaySrc from '../../../../modules/today/Today.tsx?raw'

/**
 * Three text/background pairs that failed WCAG AA in the dark theme (audit
 * items 11-13, 22 Oct 2026):
 *
 *  - the `#902` ID badge was `color: var(--primary)` (the fill colour), 3.78:1;
 *  - the Today overdue banner's "Resolve in Operations" button had no fill, so
 *    the browser's #f0f0f0 sat behind light-orange text, 1.9:1;
 *  - the active tab's count chip was white on a 22% white overlay, 3.19:1.
 *
 * Like `scripts/check-contrast.cjs` this reads the SHIPPED css and theme files,
 * resolves each pair per theme and mixes colours the way `color-mix(in srgb)`
 * does, so it measures what merged and not what was intended.
 */

const norm = (s: string) => s.replace(/\r\n/g, '\n')
const shell = norm(moduleShellCss)
const ui = norm(uiV2Css)
const theme = norm(themeCss)

function ruleBody(source: string, selector: string): string {
  const i = source.indexOf(selector)
  if (i < 0) throw new Error(`missing ${selector}`)
  const open = source.indexOf('{', i)
  return source.slice(open + 1, source.indexOf('}', open)).replace(/\/\*[\s\S]*?\*\//g, '')
}
const decl = (body: string, prop: string) => new RegExp(`(?:^|[\\s;])${prop}:\\s*([^;]+);`).exec(body)?.[1]?.trim()

const THEMES: Array<[string, string]> = [
  ['light', ":root,\n:root[data-theme='light'] {"],
  ['dark', ":root[data-theme='dark'] {"],
  ['high-contrast', ":root[data-theme='high-contrast'] {"],
]

function tokens(selector: string): Record<string, string> {
  const i = theme.indexOf(selector)
  if (i < 0) throw new Error(`missing ${selector}`)
  const open = theme.indexOf('{', i)
  const out: Record<string, string> = {}
  for (const m of theme.slice(open + 1, theme.indexOf('\n}', open)).matchAll(/(--[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    out[m[1] as string] = m[2] as string
  }
  return out
}

type RGB = [number, number, number]
const toRgb = (hex: string): RGB => {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
/** `color-mix(in srgb, a pct%, b)` — the first colour at `pct`, the rest the second. */
const mix = (a: RGB, pct: number, b: RGB): RGB =>
  [0, 1, 2].map((i) => (a[i] as number) * (pct / 100) + (b[i] as number) * (1 - pct / 100)) as RGB

const channel = (c: number) => {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}
const luminance = ([r, g, b]: RGB) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
function ratio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const NAMED: Record<string, RGB> = { black: [0, 0, 0], white: [255, 255, 255] }
const BROWSER_BUTTON_GREY: RGB = [240, 240, 240]

/** Split on commas that are not inside parentheses. */
function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  out.push(cur.trim())
  return out
}

/**
 * Resolve a declared colour to RGB for one theme: `var(--x)`, #hex, black,
 * white, `rgba()` (blended over `backdrop`) and `color-mix(in srgb, A p%, B)`.
 */
function resolve(expr: string, t: Record<string, string>, backdrop: RGB): RGB {
  const e = expr.trim()
  const v = /^var\((--[a-z0-9-]+)\)$/.exec(e)
  if (v) {
    const hex = t[v[1] as string]
    if (!hex) throw new Error(`${v[1]} does not resolve`)
    return toRgb(hex)
  }
  if (e.startsWith('#')) return toRgb(e.length === 4 ? '#' + [...e.slice(1)].map((c) => c + c).join('') : e)
  if (NAMED[e]) return NAMED[e] as RGB
  const rgba = /^rgba\(([^)]+)\)$/.exec(e)
  if (rgba) {
    const [r, g, b, a] = (rgba[1] as string).split(',').map((x) => parseFloat(x)) as [number, number, number, number]
    return mix([r, g, b], a * 100, backdrop)
  }
  const cm = /^color-mix\(in srgb,(.*)\)$/.exec(e)
  if (cm) {
    const [first, second] = splitTop(cm[1] as string) as [string, string]
    const m = /^(.*)\s+([\d.]+)%$/.exec(first) as RegExpExecArray
    return mix(resolve(m[1] as string, t, backdrop), parseFloat(m[2] as string), resolve(second, t, backdrop))
  }
  throw new Error(`cannot resolve ${expr}`)
}

describe('ID badge (#902, #C-69) text', () => {
  const body = ruleBody(shell, '.module-table__code-badge {')

  it('uses the text-safe token, not the fill colour', () => {
    expect(decl(body, 'color')).toBe('var(--primary-text)')
  })

  it.each(THEMES)('meets 4.5:1 on its tinted badge in the %s theme', (_name, selector) => {
    const t = tokens(selector)
    const card = toRgb(t['--card'] as string)
    const text = resolve(decl(body, 'color') as string, t, card)
    const fill = resolve(decl(body, 'background') as string, t, card)
    expect(ratio(text, fill)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('tab count chips', () => {
  const tab = ruleBody(shell, '.module-filter-bar__tab.is-active {')
  const chip = ruleBody(shell, '.module-filter-bar__tab.is-active .module-filter-bar__tab-count {')

  it('take their text colour from --on-primary, not a literal white', () => {
    expect(decl(tab, 'color')).toBe('var(--on-primary)')
    expect(decl(chip, 'color')).toBe('var(--on-primary)')
  })

  it('no longer sit on a translucent white overlay', () => {
    expect(chip).not.toMatch(/rgba\(255,\s*255,\s*255/)
    expect(decl(chip, 'background')).toBe('color-mix(in srgb, var(--primary) 78%, black)')
  })

  it.each(THEMES)('meet 4.5:1 for the tab and its chip in the %s theme', (_name, selector) => {
    const t = tokens(selector)
    const primary = toRgb(t['--primary'] as string)
    // The tab is painted --primary; the chip's own fill is drawn over that.
    const tabText = resolve(decl(tab, 'color') as string, t, primary)
    const chipText = resolve(decl(chip, 'color') as string, t, primary)
    const chipFill = resolve(decl(chip, 'background') as string, t, primary)
    expect(ratio(tabText, primary)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(chipText, chipFill)).toBeGreaterThanOrEqual(4.5)
  })
})

describe('bare ui-button--outline (Today overdue banner)', () => {
  it('has a zero-specificity transparent base with token text, so no browser grey shows', () => {
    const body = ruleBody(ui, ':where(.ui-button--outline) {')
    expect(decl(body, 'background')).toBe('transparent')
    expect(decl(body, 'color')).toBe('var(--text)')
  })

  it('leaves the banner button its own warning text colour', () => {
    expect(todaySrc).toContain("color: 'var(--warn-text)'")
    expect(todaySrc).toContain("background: 'color-mix(in srgb, var(--warn) 12%, var(--card))'")
  })

  it.each(THEMES)('warning text meets 4.5:1 on the banner it now shows through to in the %s theme', (_name, selector) => {
    const t = tokens(selector)
    const banner = resolve('color-mix(in srgb, var(--warn) 12%, var(--card))', t, toRgb(t['--card'] as string))
    const declared = ui.includes(':where(.ui-button--outline) {')
      ? decl(ruleBody(ui, ':where(.ui-button--outline) {'), 'background')
      : undefined
    /* No declared fill means the browser's own grey is what shows. */
    const fill = declared === undefined ? BROWSER_BUTTON_GREY : declared === 'transparent' ? banner : resolve(declared, t, banner)
    expect(ratio(toRgb(t['--warn-text'] as string), fill)).toBeGreaterThanOrEqual(4.5)
  })
})
