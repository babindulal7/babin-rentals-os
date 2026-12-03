import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { from, getCurrentClientUser } = vi.hoisted(() => ({
  from: vi.fn(),
  getCurrentClientUser: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({ supabase: { from } }))
vi.mock('../../lib/clientAuthApi', () => ({ getCurrentClientUser }))

import { fetchMyBookings } from '../accountApi'

const request = {
  id: 'request-a',
  request_number: 'REQ-A',
  project_name: 'Synthetic booking',
  start_date: '2027-01-07',
  end_date: '2027-01-07',
  status: 'confirmed',
  total_paisa: 10_000,
  booking_id: null,
  created_at: '2026-12-01T12:00:00Z',
}

function mockRequests(response: object) {
  const order = vi.fn().mockResolvedValue(response)
  const eq = vi.fn().mockReturnValue({ order })
  const select = vi.fn().mockReturnValue({ eq })
  from.mockImplementation((table: string) => {
    if (table === 'booking_requests') return { select }
    if (table === 'booking_request_lines') {
      return {
        select: (columns: string) => ({
          eq: () => Promise.resolve(columns.includes('daily_rate_paisa')
            ? { data: [{ id: 'line-a', quantity: 1, bundle_id: null, daily_rate_paisa: 10_000 }], error: null }
            : { data: null, error: { message: 'Unknown column' } }),
        }),
      }
    }
    if (table === 'payment_intents') {
      return {
        select: () => ({
          eq: () => Promise.resolve({ data: [{ amount_paisa: 1000, status: 'paid' }], error: null }),
        }),
      }
    }
    throw new Error(`Unexpected query for ${table}`)
  })
  return eq
}

describe('My Bookings with hosted-shaped responses', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_DATA_SOURCE', 'supabase')
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('MODE', 'production')
    getCurrentClientUser.mockResolvedValue({ id: 'synthetic-client-a', email: 'client-a@example.invalid' })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetAllMocks()
  })

  it('keeps an empty response empty and scopes the query to the current identity', async () => {
    const eq = mockRequests({ data: [], error: null })

    await expect(fetchMyBookings()).resolves.toEqual([])
    expect(eq).toHaveBeenCalledWith('requester_auth_uid', 'synthetic-client-a')
  })

  it('reports a sanitized load error when the request read fails', async () => {
    mockRequests({ data: null, error: { message: 'private transport detail' } })

    await expect(fetchMyBookings()).rejects.toThrow('Booking records are temporarily unavailable.')
  })

  it('uses persisted request status and line fields without inventing document records', async () => {
    mockRequests({ data: [request], error: null })

    await expect(fetchMyBookings()).resolves.toEqual([
      expect.objectContaining({
        booking_no: 'REQ-A',
        stage: 'Booked',
        timeline_progress: 2,
        lines: [{ id: 'line-a', product_name: 'Rental equipment', qty: 1, rate_paisa: 10_000 }],
        documents: [],
      }),
    ])
  })
})

