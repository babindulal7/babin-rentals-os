/**
 * CFG-01 H001 — the advance rule exists twice: `calculateAdvanceRequired`
 * (New Rental, pro-forma) and `calculate_advance_required` (payment intents,
 * 0258). Until CFG-06 moves both onto one policy table, this pins them to the
 * same thresholds and the same 50% tail, so changing one without the other
 * fails here instead of charging a client a different advance online.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { calculateAdvanceRequired } from '../pricingPipeline'
import type { Paisa } from '../money'

const sql = readFileSync(join(process.cwd(), 'supabase', 'migrations', '0258_payment_intents_and_fonepay.sql'), 'utf8')
const fn = sql.slice(sql.indexOf('calculate_advance_required'), sql.indexOf('$$;', sql.indexOf('calculate_advance_required')))

/** The SQL body, transcribed: numeric round() is half away from zero, same as roundHalfUp for positives. */
function sqlAdvance(total: number): number {
  if (total <= 0) return 0
  if (total <= 500000) return total
  if (total <= 1000000) return 500000
  return Math.round((total * 0.5) / 100) * 100
}

describe('advance rule: TypeScript and SQL agree', () => {
  it('the SQL still carries the thresholds this transcription assumes', () => {
    expect(fn).toMatch(/v_five_thousand constant bigint := 500000;/)
    expect(fn).toMatch(/v_ten_thousand constant bigint := 1000000;/)
    expect(fn).toMatch(/round\(\(p_total_paisa::numeric \* 0\.5\) \/ 100\.0\) \* 100/)
  })
  it.each([0, 1, 499_999, 500_000, 500_001, 999_999, 1_000_000, 1_000_001, 1_001_100, 1_234_567, 5_000_050, 98_765_432])(
    'total %i paisa',
    (total) => {
      expect(calculateAdvanceRequired(total as Paisa)).toBe(sqlAdvance(total))
    },
  )
})
