import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: null }))
vi.mock('@/lib/awayMode', () => ({
  fetchOnlineBookingAwayStatus: vi.fn(async () => ({ is_away: false })),
}))

import { submitBookingRequest } from '../lib/catalogueApi'

describe('hosted booking cannot fabricate success without a backend', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('refuses submission when a non-mock build has no backend', async () => {
    vi.stubEnv('MODE', 'production')
    vi.stubEnv('VITE_DATA_SOURCE', 'supabase')
    await expect(submitBookingRequest({
      client_name: 'Synthetic', client_email: 'test@example.invalid', client_phone: '9800000000',
      start_date: '2099-01-01', end_date: '2099-01-02', fulfillment_type: 'pickup',
      lines: [{ product_id: '11111111-1111-4111-8111-111111111111', quantity: 1 }],
    })).rejects.toThrow('Booking service temporarily unavailable')
  })
})
