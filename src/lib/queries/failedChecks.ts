/**
 * Units held back by a failed equipment check (R-1223.6, O-111). The same rows that make a unit unavailable
 * in `availability.ts` and in the database's reservation check.
 */
import { supabase } from '../supabase'

const PAGE = 1000

export async function fetchFailedChecks(unitIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < unitIds.length; i += 100) {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from('cleaning_queue_entries')
        .select('id, unit_id, qc_fail_reason, problem_state')
        .in('unit_id', unitIds.slice(i, i + 100))
        .or('qc_fail_reason.not.is.null,problem_state.neq."No Problems"')
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) throw new Error(`Failed checks could not be read: ${error.message}`)
      for (const row of data ?? []) {
        const why = [row.problem_state === 'No Problems' ? null : row.problem_state, row.qc_fail_reason?.trim() || null].filter(Boolean).join(': ')
        if (!row.unit_id || !why) continue
        const earlier = out.get(row.unit_id)
        out.set(row.unit_id, earlier && earlier !== why ? `${earlier}; ${why}` : why)
      }
      if ((data?.length ?? 0) < PAGE) break
    }
  }
  return out
}
