import { describe, it, expect } from 'vitest'
import { isServiceBearer, parsePushRequest, parseDigestRequest, PUSH_EVENTS } from '../../supabase/functions/_shared/notificationGuards'

describe('notification dispatch request guards (no network/provider calls)', () => {
  const serviceKey = 'synthetic-service-key'
  it.each(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client'])('denies %s browser credentials for push dispatch', role => {
    expect(isServiceBearer('Bearer synthetic-user-' + role, serviceKey)).toBe(false)
  })
  it('requires a nonempty exact service bearer credential', () => {
    expect(isServiceBearer('Bearer ' + serviceKey, serviceKey)).toBe(true)
    for (const header of [null, '', serviceKey, 'Bearer wrong', 'Bearer ' + serviceKey + ' extra']) {
      expect(isServiceBearer(header, serviceKey)).toBe(false)
    }
    expect(isServiceBearer('Bearer ', '')).toBe(false)
  })
  it.each(PUSH_EVENTS)('accepts known service event %s with an object payload', eventType => {
    expect(parsePushRequest({ eventType, payload: { booking_id: 'synthetic' } })).toEqual({ eventType, payload: { booking_id: 'synthetic' } })
  })
  it.each([null, [], {}, { eventType: 'unknown', payload: {} }, { eventType: 'late_return', payload: [] }, { eventType: 'late_return', payload: null }])('rejects malformed push input %j', input => {
    expect(parsePushRequest(input)).toBeNull()
  })
  it('accepts valid explicit digest options', () => {
    expect(parseDigestRequest({})).toEqual({})
    expect(parseDigestRequest({ targetDate: '2028-02-29', dryRun: true })).toEqual({ targetDate: '2028-02-29', dryRun: true })
    expect(parseDigestRequest({ userId: '00000000-0000-4000-8000-000000000001' })).not.toBeNull()
  })
  it.each([null, [], 'invalid', { dryRun: 'false' }, { targetDate: '2026-02-30' }, { targetDate: 'yesterday' }, { userId: '' }, { userId: null }, { dryrun: true }])('rejects malformed digest input %j rather than broadening recipients', input => {
    expect(parseDigestRequest(input)).toBeNull()
  })
})
