import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ rows: [] as unknown[], error: null as { message: string } | null }))
vi.mock('../../supabase', () => ({
  supabase: {
    from: () => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'in', 'or', 'order']) q[m] = () => q
      q['range'] = async (from: number, to: number) => ({ data: db.error ? null : db.rows.slice(from, to + 1), error: db.error })
      return q
    },
  },
}))
const { fetchFailedChecks } = await import('../failedChecks')
beforeEach(() => { db.rows = []; db.error = null })

describe('fetchFailedChecks (R-1223.6, O-111)', () => {
  it('says why each unit is held back, and leaves out a blank failure', async () => {
    db.rows = [
      { id: '1', unit_id: 'a', qc_fail_reason: 'Dead line', problem_state: 'No Problems' },
      { id: '2', unit_id: 'a', qc_fail_reason: 'Loose mount', problem_state: 'No Problems' },
      { id: '3', unit_id: 'b', qc_fail_reason: '  ', problem_state: 'No Problems' },
      { id: '4', unit_id: 'c', qc_fail_reason: null, problem_state: 'Damaged' },
    ]
    expect([...await fetchFailedChecks(['a', 'b', 'c'])]).toEqual([['a', 'Dead line; Loose mount'], ['c', 'Damaged']])
  })
  it('reads past the first thousand rows, and never answers "none" when the read failed', async () => {
    db.rows = Array.from({ length: 1001 }, (_, i) => ({ id: String(i), unit_id: `u${i}`, qc_fail_reason: 'x', problem_state: 'No Problems' }))
    expect((await fetchFailedChecks(['a'])).size).toBe(1001)
    db.error = { message: 'JWT expired' }
    await expect(fetchFailedChecks(['a'])).rejects.toThrow(/could not be read/)
  })
})
