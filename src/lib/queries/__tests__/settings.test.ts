import { describe, it, expect, vi, beforeEach } from 'vitest'
import { getSettingsSummary, TABS, isTabKey, DEFAULT_TAB } from '../settings'
import { supabase } from '../../supabase'

vi.mock('../../supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}))

describe('settings queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads empty settings summary when database is empty or errors', async () => {
    ;(supabase.rpc as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [],
      error: null,
    })

    const summary = await getSettingsSummary()
    expect(supabase.rpc).toHaveBeenCalledWith('get_branch_directory')
    expect(supabase.from).not.toHaveBeenCalledWith('branches')
    expect(summary).toBeDefined()
    expect(summary.branches).toEqual([])
    expect(summary.totals.branches).toBe(0)
  })

  it('loads live settings summary when branch data is present', async () => {
    ;(supabase.rpc as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: [
        {
          id: 'br-1',
          branch_code: 'BR-KTM-01',
          name: 'Kathmandu Main HQ',
          address: 'Anamnagar',
          phone: '+977-1-4770000',
          is_active: true,
        },
      ],
      error: null,
    })

    const summary = await getSettingsSummary()
    expect(summary.branches.length).toBe(1)
    expect(summary.branches[0]?.address).toBe('Anamnagar')
    expect(summary.branches[0]?.code).toBe('BR-KTM-01')
    expect(summary.totals.branches).toBe(1)
  })

  it('shows an empty directory when the directory RPC refuses the role (R-1212.11)', async () => {
    ;(supabase.rpc as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'GATE:gate.branches.role|Only Owner, Admin and Manager can open the branch directory.' },
    })
    const summary = await getSettingsSummary()
    expect(summary.branches).toEqual([])
  })

  it('validates tab configurations and keys', () => {
    expect(TABS.length).toBe(4)
    expect(isTabKey('business')).toBe(true)
    expect(isTabKey('people')).toBe(true)
    expect(isTabKey('branches')).toBe(true)
    expect(isTabKey('system')).toBe(true)
    expect(isTabKey('invalid_tab')).toBe(false)
    expect(DEFAULT_TAB).toBe('business')
  })
})
