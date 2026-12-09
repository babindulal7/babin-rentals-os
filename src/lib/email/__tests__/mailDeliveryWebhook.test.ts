import { describe, expect, it, vi } from 'vitest'
import { handleDeliveryWebhook } from '../../../../supabase/functions/_shared/mailDeliveryWebhook'

const payload = {type:'email.delivered',created_at:'2026-12-09T00:00:00Z',data:{
  email_id:'56761188-7520-42d8-8898-ff6fc54ce618',to:['sample@example.invalid']}}
const raw = JSON.stringify(payload, null, 2)
function request(body = raw, overrides: Record<string,string> = {}) {
  return new Request('https://example.invalid/webhook',{method:'POST',body,headers:{
    'svix-id':'msg_1','svix-timestamp':String(Math.floor(Date.now()/1000)),
    'svix-signature':'v1,synthetic',...overrides}})
}
function dependencies() {
  return {verify:vi.fn(async (_raw:string,_headers:unknown):Promise<unknown>=>payload),
    record:vi.fn(async ()=>'stored' as const)}
}
describe('delivery webhook orchestration (verifier and store injected)',()=>{
  it('passes the raw body to verification before persisting',async()=>{
    const d=dependencies()
    expect((await handleDeliveryWebhook(request(),d)).status).toBe(204)
    expect(d.verify.mock.calls[0]?.[0]).toBe(raw)
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({status:'delivered',eventId:'msg_1'}))
    expect(d.verify.mock.invocationCallOrder[0]).toBeLessThan(d.record.mock.invocationCallOrder[0]!)
  })
  it('rejects missing headers, stale and future timestamps and failed signatures',async()=>{
    const d=dependencies()
    expect((await handleDeliveryWebhook(request(raw,{'svix-id':''}),d)).status).toBe(400)
    for(const offset of [-600,600]) {
      expect((await handleDeliveryWebhook(request(raw,{'svix-timestamp':String(Math.floor(Date.now()/1000)+offset)}),d)).status).toBe(401)
    }
    d.verify.mockRejectedValueOnce(new Error('invalid signature'))
    expect((await handleDeliveryWebhook(request(),d)).status).toBe(401)
    expect(d.record).not.toHaveBeenCalled()
  })
  it('rejects oversized body and non-POST without verification',async()=>{
    const d=dependencies()
    expect((await handleDeliveryWebhook(request('x'.repeat(262145)),d)).status).toBe(413)
    expect((await handleDeliveryWebhook(new Request('https://example.invalid'),d)).status).toBe(405)
    expect(d.verify).not.toHaveBeenCalled()
  })
  it('does not write unsupported events',async()=>{
    const d=dependencies()
    d.verify.mockResolvedValueOnce({...payload,type:'email.received'})
    expect((await handleDeliveryWebhook(request(),d)).status).toBe(204)
    expect(d.record).not.toHaveBeenCalled()
  })
  it('requests retry on storage failure instead of acknowledging',async()=>{
    const d=dependencies()
    d.record.mockRejectedValueOnce(new Error('db unavailable'))
    expect((await handleDeliveryWebhook(request(),d)).status).toBe(503)
  })
})
