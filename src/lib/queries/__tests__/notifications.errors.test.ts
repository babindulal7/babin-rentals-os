import { afterEach, describe, expect, it, vi } from 'vitest'

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn() },
}))

vi.mock('../../supabase', () => ({
  IS_MOCK: false,
  supabase: supabaseMock,
}))

import { fetchNotifications } from '../notifications'

describe('notification query failures', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rejects a failed notification read so the drawer can show its retry state', async () => {
    const order = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'synthetic database unavailable' },
    })
    const select = vi.fn(() => ({ order }))
    supabaseMock.from.mockReturnValue({ select })

    await expect(fetchNotifications()).rejects.toThrow(
      'Failed to fetch notifications: synthetic database unavailable',
    )
  })
})
