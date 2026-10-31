import { describe, it, expect } from 'vitest'

/**
 * RULING 2026-10-26 (R-26-2): no text on a screen is set below 12px. The floor was
 * 10.5-11px across tables, badges and metadata (audit #6). Printed output keeps its
 * physical sizes, so the files below are the explicit, named exceptions.
 *
 * Audit #7 (Law 15): the bare table checkboxes in Operations and Inventory sit inside a
 * 44px label now. Checked by source, in the same way `singleH1.test.ts` checks headings.
 */

const APP = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx,css}', '!**/__tests__/**', '!/src/marketing/**', '!/src/archive/**'],
  { query: '?raw', import: 'default', eager: true },
)

/** Printed output: a thermal slip (80mm), a sticker preview in millimetres, a label printer. */
const PRINTED_OUTPUT = [
  '/src/lib/printSlip.ts',
  '/src/components/ui/PrintLabelModal.tsx',
  '/src/lib/labelPrinter.ts',
]

function code(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
}

/** A font size below 12px, in any of the forms the app writes: a font-size key or a variable named for one, a numeric React size, or a rem value. */
const SMALL = /(font-?[sS]ize|fontSize|FontSize)\w*\s*[:=][^;,\n]*['"](9|10|10\.5|11|11\.5)px|fontSize:\s*(9|10|10\.5|11|11\.5)[,} ]|font-?[sS]ize:\s*['"]?0\.(6[0-9]*|7[0-4]*)rem/

describe('R-26-2 — no screen text below 12px', () => {
  it('scans the application, not a hand-picked list', () => {
    expect(Object.keys(APP).length).toBeGreaterThan(300)
  })

  it('finds no sub-12px font size outside the printed-output exceptions', () => {
    const hits: string[] = []
    for (const [path, src] of Object.entries(APP)) {
      if (PRINTED_OUTPUT.includes(path)) continue
      code(src).split('\n').forEach((line, n) => {
        if (SMALL.test(line)) hits.push(`${path}:${n + 1}  ${line.trim().slice(0, 100)}`)
      })
    }
    expect(hits).toEqual([])
  })

  it('keeps the printed-output exceptions real, so the list cannot go stale quietly', () => {
    for (const path of PRINTED_OUTPUT) expect(APP[path]).toBeDefined()
  })

  it('sets the base text token at 12px or more', () => {
    const theme = APP['/src/styles/theme.css'] ?? ''
    expect(theme).toMatch(/--t-th: max\(12px, 0\.75rem\);/)
  })
})

describe('audit #7 — table checkboxes sit inside a 44px target', () => {
  const FILES = [
    '/src/modules/operations/OperationsQueues.tsx',
    '/src/modules/inventory/Inventory.tsx',
  ]

  it.each(FILES)('%s has no bare checkbox outside a label', (path) => {
    const src = code(APP[path] ?? '')
    const bare: string[] = []
    const pattern = /<input\s*\n?\s*type="checkbox"/g
    let m: RegExpExecArray | null
    while ((m = pattern.exec(src))) {
      const before = src.slice(Math.max(0, m.index - 160), m.index)
      if (before.lastIndexOf('<label') < before.lastIndexOf('</label>')) bare.push(src.slice(m.index, m.index + 60))
    }
    expect(bare).toEqual([])
  })

  it('makes a link inside a table cell a 44px target without changing row height', () => {
    const css = APP['/src/styles/ui-v2.css'] ?? ''
    expect(css).toMatch(/table td a\[href\], table th a\[href\] \{[^}]*min-height: 44px/)
  })
})
