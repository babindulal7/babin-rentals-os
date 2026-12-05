import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  supabase: { rpc: mockRpc },
}))

import { pauseClientReminders, resumeClientReminders } from '../reminders'

describe('client payment reminders actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRpc.mockResolvedValue({ error: null })
  })

  it('requires a non-empty reason when pausing reminders', async () => {
    await expect(
      pauseClientReminders({ clientId: 'c-1', reason: '   ' }),
    ).rejects.toThrow(/reason is required/i)
    expect(mockRpc).not.toHaveBeenCalled()
  })

  it('calls pause_client_payment_reminders RPC with trimmed reason and client_uuid', async () => {
    await pauseClientReminders({
      clientId: 'c-1',
      reason: '  Disputed invoice  ',
      clientUuid: 'uuid-pause-1',
    })
    expect(mockRpc).toHaveBeenCalledWith('pause_client_payment_reminders', {
      p_client_uuid: 'uuid-pause-1',
      p_client_id: 'c-1',
      p_reason: 'Disputed invoice',
    })
  })

  it('calls resume_client_payment_reminders RPC and surfaces errors', async () => {
    await resumeClientReminders({ clientId: 'c-1', clientUuid: 'uuid-resume-1' })
    expect(mockRpc).toHaveBeenCalledWith('resume_client_payment_reminders', {
      p_client_uuid: 'uuid-resume-1',
      p_client_id: 'c-1',
    })

    mockRpc.mockResolvedValueOnce({ error: { message: 'Permission denied' } })
    await expect(resumeClientReminders({ clientId: 'c-1' })).rejects.toThrow('Permission denied')
  })
})
