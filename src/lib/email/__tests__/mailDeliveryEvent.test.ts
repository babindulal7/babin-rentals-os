import { describe, expect, it } from 'vitest'
import { normalizeDeliveryEvent, requiresSuppression } from '../../../../supabase/functions/_shared/mailDeliveryEvent'

const fixture = {
  type: 'email.delivered',
  created_at: '2026-12-09T00:00:00Z',
  data: {
    email_id: '56761188-7520-42d8-8898-ff6fc54ce618',
    to: ['sample@example.invalid'],
    subject: 'Do not retain',
  },
}

describe('Resend delivery event normalization after signature verification', () => {
  it('records provider metadata only', () => {
    expect(normalizeDeliveryEvent('msg_1', fixture)).toEqual({
      eventId: 'msg_1', providerEmailId: fixture.data.email_id,
      recipient: 'sample@example.invalid', occurredAt: '2026-12-09T00:00:00.000Z',
      status: 'delivered',
    })
  })
  it('does not equate provider acceptance with delivery', () => {
    expect(normalizeDeliveryEvent('msg_2', {...fixture, type: 'email.sent'})?.status)
      .toBe('provider_accepted')
  })
  it('rejects non-delivery, malformed or ambiguous events', () => {
    for (const raw of [null, {...fixture, type:'email.received'}, {...fixture, type:'toString'},
      {...fixture, created_at:'invalid'}, {...fixture, data:{...fixture.data,to:[]}},
      {...fixture, data:{...fixture.data,to:['a@example.invalid','b@example.invalid']}},
      {...fixture, data:{...fixture.data,email_id:'not-an-id'}}]) {
      expect(normalizeDeliveryEvent('msg_3', raw)).toBeNull()
    }
    expect(normalizeDeliveryEvent('', fixture)).toBeNull()
  })
  it('flags bounce, complaint and suppression but not delay or delivery', () => {
    for (const status of ['bounced','complained','suppressed'] as const) {
      expect(requiresSuppression(status)).toBe(true)
    }
    for (const status of ['delivered','delayed','failed','provider_accepted'] as const) {
      expect(requiresSuppression(status)).toBe(false)
    }
  })
})
