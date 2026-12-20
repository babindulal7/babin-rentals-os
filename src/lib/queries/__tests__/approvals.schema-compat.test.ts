import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  damageSelections: [] as string[],
  missingDecisionColumns: true,
  declinedRows: false,
}))

vi.mock('../../supabase', () => ({
  supabase: {
    from: (table: string) => {
      let projection = ''
      const query: Record<string, any> = {}
      query.select = (columns: string) => {
        projection = columns
        if (table === 'damage_findings_v') state.damageSelections.push(columns)
        return query
      }
      for (const method of ['is', 'order', 'limit', 'in']) query[method] = () => query
      query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        let result: { data: unknown; error: { code: string; message: string } | null }
        if (table === 'damage_findings_v' && state.missingDecisionColumns && projection.includes('declined_at')) {
          result = {
            data: null,
            error: { code: '42703', message: 'column damage_findings_v.declined_at does not exist' },
          }
        } else if (table === 'damage_findings_v' && state.declinedRows) {
          result = {
            data: [{
              id: 'd-declined',
              description: 'Lens mount damage',
              estimated_cost: '1200.00',
              approval_state: 'Pending Approval',
              created_at: '2026-12-20T04:00:00.000Z',
              created_by: 'u-requester',
              approved_by: null,
              approved_at: null,
              declined_at: '2026-12-20T05:00:00.000Z',
              declined_by: 'u-approver',
              decline_reason: 'The estimate needs supporting evidence.',
            }],
            error: null,
          }
        } else if (table === 'damage_findings_v') {
          result = {
            data: [
              {
                id: 'd-pending',
                description: 'Tripod foot damage',
                estimated_cost: '800.00',
                approval_state: 'Pending Approval',
                created_at: '2026-12-20T04:00:00.000Z',
                created_by: 'u-requester',
                approved_by: null,
                approved_at: null,
              },
              {
                id: 'd-approved',
                description: 'Monitor scratch',
                estimated_cost: '500.00',
                approval_state: 'Approved',
                created_at: '2026-12-20T03:00:00.000Z',
                created_by: 'u-requester',
                approved_by: 'u-approver',
                approved_at: '2026-12-20T03:30:00.000Z',
              },
            ],
            error: null,
          }
        } else if (table === 'users') {
          result = {
            data: [
              { id: 'u-requester', full_name: 'Requesting staff', primary_role: 'Warehouse' },
              { id: 'u-approver', full_name: 'Approver', primary_role: 'Manager' },
            ],
            error: null,
          }
        } else {
          result = { data: [], error: null }
        }
        return Promise.resolve(result).then(resolve, reject)
      }
      return query
    },
  },
}))

describe('fetchApprovals damage view schema compatibility', () => {
  beforeEach(() => {
    state.damageSelections = []
    state.missingDecisionColumns = true
    state.declinedRows = false
    vi.stubEnv('VITE_DATA_SOURCE', 'live')
  })

  afterEach(() => vi.unstubAllEnvs())

  it('retries without decline fields when damage_findings_v predates migration 0303', async () => {
    const { fetchApprovals } = await import('../approvals')
    const items = await fetchApprovals({ type: 'damage_charge' })

    expect(state.damageSelections).toHaveLength(2)
    expect(state.damageSelections[0]).toContain('declined_at')
    expect(state.damageSelections[1]).not.toContain('declined_at')
    expect(items.map((item) => item.status)).toEqual(['Pending', 'Approved'])
  })

  it('keeps declined status and reason when the newer view columns are available', async () => {
    state.missingDecisionColumns = false
    state.declinedRows = true
    const { fetchApprovals } = await import('../approvals')
    const [item] = await fetchApprovals({ type: 'damage_charge' })

    expect(state.damageSelections).toHaveLength(1)
    expect(item?.status).toBe('Declined')
    expect(item?.decisionReason).toBe('The estimate needs supporting evidence.')
    expect(item?.decidedBy?.name).toBe('Approver')
  })
})
