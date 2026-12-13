import { describe, it, expect, vi } from 'vitest'
import { handlePushDispatchHold } from '../../supabase/functions/_shared/pushDispatchHold'

describe('push launch hold — no outbound effects', () => {
  const key = 'synthetic-service-only'
  const body = JSON.stringify({ eventType: 'late_return', payload: {} })
  function request(token?: string, method = 'POST', data = body) {
    return new Request('https://example.invalid/push-send', {
      method, headers: token ? { Authorization: 'Bearer ' + token } : {},
      ...(method === 'POST' ? { body: data } : {}),
    })
  }
  it('denies missing credentials, ordinary JWTs, wrong methods and malformed events', async () => {
    expect((await handlePushDispatchHold(request(), key)).status).toBe(401)
    expect((await handlePushDispatchHold(request('synthetic-staff'), key)).status).toBe(403)
    expect((await handlePushDispatchHold(request(key, 'GET'), key)).status).toBe(405)
    expect((await handlePushDispatchHold(request(key, 'POST', '{'), key)).status).toBe(400)
    expect((await handlePushDispatchHold(request(key), '')).status).toBe(503)
  })
  it('returns explicit unavailable without pretending to send or invoking fetch', async () => {
    const outbound = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network forbidden'))
    try {
      const response = await handlePushDispatchHold(request(key), key)
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ success: false, error: 'Push dispatch unavailable pending transport verification' })
      expect(outbound).not.toHaveBeenCalled()
    } finally { outbound.mockRestore() }
  })
})
