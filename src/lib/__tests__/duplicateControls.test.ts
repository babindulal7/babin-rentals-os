import { describe, it, expect } from 'vitest'
import operationsSrc from '../../modules/operations/OperationsQueues.tsx?raw'
import todaySrc from '../../modules/today/Today.tsx?raw'

/**
 * RULING 2026-10-26 (R-26-3, audit items 18 and 19): where the same number or control
 * was shown twice on one screen, keep one. The cases that need heavy data to render
 * (an overdue queue, an overdue pickup) are pinned here against the source; the Today
 * date pickers, the Crew Assist buttons and the Rentals Items cell are covered by
 * rendered tests (`dashboardLayout`, `tier1-features`, `rentalsList.render`).
 */

const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')

describe('Operations: the overdue count is shown once', () => {
  const ops = code(operationsSrc)

  it('keeps the "N Overdue" chip beside the date button', () => {
    expect(ops).toMatch(/\{overdueCount\} Overdue/)
  })

  it('no longer repeats the count in the date button or its menu', () => {
    expect(ops).not.toMatch(/Today & Overdue \(\$\{overdueCount\}\)/)
    expect(ops.match(/'Today & Overdue'/g) ?? []).toHaveLength(2)
  })
})

describe('Today: one date-scope control and the overdue count once', () => {
  const today = code(todaySrc)

  it('gives the movement panels no date picker of their own', () => {
    expect(today).not.toMatch(/filterControl=/)
    expect(today).not.toMatch(/Date filter for (pickups|returns)/)
  })

  it('renders the master bar exactly once', () => {
    expect(today.match(/<MasterDispatchDateControl\b/g) ?? []).toHaveLength(1)
  })

  it('says the overdue pickup count once, in the sentence, not also in the title', () => {
    expect(today).toMatch(/<strong>Unresolved \/ Overdue Pickups<\/strong>/)
    expect(today).not.toMatch(/Overdue Pickups[^<]*\(\{overduePickups\.length\}\)/)
    expect(today).toMatch(/\{overduePickups\.length\}<\/span>\s*bookings are/)
  })
})
