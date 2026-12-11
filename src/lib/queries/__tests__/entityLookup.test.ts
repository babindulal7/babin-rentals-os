import { describe, expect, it, vi } from 'vitest'

/**
 * ME-06: `searchEntityLookup` used to interpolate the raw search term into
 * PostgREST `or(…ilike…)` strings. A term containing `,` `(` `)` changed the
 * SHAPE of the filter instead of its value. The DB clauses must go through
 * the central `sanitiseSearchTerm` (listQuery.ts), exactly as `useList` and
 * `stockAudits` already do.
 */

const captured = vi.hoisted(() => ({ orArgs: [] as string[] }))

vi.mock('../../supabase', () => {
  const builder = () => {
    const b: Record<string, unknown> = {
      select: () => b,
      or: (arg: string) => {
        captured.orArgs.push(arg)
        return b
      },
      limit: () => b,
      then: (resolve: (v: { data: unknown[] }) => unknown) => resolve({ data: [] }),
    }
    return b
  }
  return {
    IS_MOCK: false,
    supabase: { from: () => builder() },
  }
})

import { searchEntityLookup } from '../entityLookup'

describe('searchEntityLookup — search term cannot reshape the filter (ME-06)', () => {
  it('strips filter-shape punctuation out of the database clauses', async () => {
    captured.orArgs.length = 0
    await searchEntityLookup('x*),stage.eq.Closed,(booking_no.ilike.*', 'all')
    expect(captured.orArgs.length).toBeGreaterThan(0)
    for (const arg of captured.orArgs) {
      expect(arg).not.toContain('stage.eq.Closed,(')
      expect(arg).not.toContain('),')
      // The clause structure itself must still be the intended one.
      expect(arg).toMatch(/^[a-z_]+\.ilike\.%[^%]*%/)
    }
  })

  it('keeps an ordinary term working, trimmed and case-insensitive downstream', async () => {
    captured.orArgs.length = 0
    await searchEntityLookup('  Sony FX6  ', 'equipment')
    expect(captured.orArgs).toEqual(['asset_tag.ilike.%sony fx6%,serial_no.ilike.%sony fx6%'])
  })

  it('sends no database clause for a term that sanitises to empty', async () => {
    captured.orArgs.length = 0
    await searchEntityLookup('***', 'client')
    expect(captured.orArgs).toEqual([])
  })
})
