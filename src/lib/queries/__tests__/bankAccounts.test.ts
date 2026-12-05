import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockOrder2 = vi.hoisted(() => vi.fn())
const mockSelect = vi.hoisted(() => vi.fn())

vi.mock('../../supabase', () => ({
  supabase: {
    from: () => ({
      select: (cols: string) => {
        mockSelect(cols)
        return {
          eq: () => ({
            order: () => ({
              order: mockOrder2,
            }),
          }),
        }
      },
    }),
  },
}))

import { listBankAccounts } from '../bankAccounts'

describe('listBankAccounts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('selects only non-credential label columns and maps active accounts', async () => {
    mockOrder2.mockResolvedValue({
      data: [
        {
          id: 'ba-1',
          account_name: 'Babin Rentals Operating',
          bank_name: 'Nabil Bank Ltd.',
          channel_group: 'Bank Transfer',
          is_primary: true,
        },
      ],
      error: null,
    })

    const rows = await listBankAccounts()
    expect(mockSelect).toHaveBeenCalledWith('id, account_name, bank_name, channel_group, is_primary')
    expect(mockSelect.mock.calls[0]?.[0]).not.toContain('account_number')
    expect(rows).toEqual([
      {
        id: 'ba-1',
        accountName: 'Babin Rentals Operating',
        bankName: 'Nabil Bank Ltd.',
        channelGroup: 'Bank Transfer',
        isPrimary: true,
      },
    ])
  })

  it('throws on query error', async () => {
    mockOrder2.mockResolvedValue({ data: null, error: { message: 'rls denied' } })
    await expect(listBankAccounts()).rejects.toThrow('listBankAccounts failed: rls denied')
  })
})
