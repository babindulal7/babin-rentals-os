import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockRpc = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  supabase: { rpc: mockRpc },
}))

import {
  createCalendarFeedToken,
  getCalendarFeedTokenStatus,
  revokeCalendarFeedToken,
} from '../calendarFeed'

describe('calendarFeed actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('createCalendarFeedToken calls RPC and builds feedUrl', async () => {
    mockRpc.mockResolvedValue({ data: 'tok_abc', error: null })
    const out = await createCalendarFeedToken({}, { userId: 'u-1', role: 'Owner' })
    expect(mockRpc).toHaveBeenCalledWith('create_calendar_feed_token')
    expect(out.rawToken).toBe('tok_abc')
    expect(out.feedUrl).toContain('/calendar-feed?token=tok_abc')
  })

  it('revokeCalendarFeedToken passes p_user_id and returns revoked boolean', async () => {
    mockRpc.mockResolvedValue({ data: true, error: null })
    const out = await revokeCalendarFeedToken({ userId: 'u-2' }, { userId: 'u-1', role: 'Admin' })
    expect(mockRpc).toHaveBeenCalledWith('revoke_calendar_feed_token', { p_user_id: 'u-2' })
    expect(out).toEqual({ revoked: true })
  })

  it('enforces permissions on getCalendarFeedTokenStatus', async () => {
    await expect(
      getCalendarFeedTokenStatus({}, { userId: 'u-1', role: 'Client' }),
    ).rejects.toThrow(/cannot perform/i)
  })
})
