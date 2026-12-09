import {describe,expect,it,vi} from 'vitest'
import {normalizeInboundEvent} from '../../../../supabase/functions/_shared/mailInboundEvent'
import {handleDeliveryWebhook} from '../../../../supabase/functions/_shared/mailDeliveryWebhook'
const alias='info@mail.example.invalid'
const payload={type:'email.received',created_at:'2026-12-09T00:00:00Z',data:{
  email_id:'56761188-7520-42d8-8898-ff6fc54ce618',to:[alias],
  from:'Sample <sender@example.invalid>',subject:'Inquiry',html:'<script>bad</script>',text:'untrusted body'}}
describe('inbound metadata',()=>{
  it('retains only allowed fields',()=>{
    expect(normalizeInboundEvent('msg_1',payload,[alias])).toEqual({
      eventId:'msg_1',providerEmailId:payload.data.email_id,alias,senderLabel:payload.data.from,
      subject:'Inquiry',occurredAt:'2026-12-09T00:00:00.000Z'})
  })
  it('rejects unknown aliases, multi-recipient events and header controls',()=>{
    expect(normalizeInboundEvent('msg_1',payload,[])).toBeNull()
    for(const data of [{...payload.data,to:[alias,'other@example.invalid']},{...payload.data,from:'bad\nheader'},{...payload.data,subject:'x'.repeat(999)}])
      expect(normalizeInboundEvent('msg_1',{...payload,data},[alias])).toBeNull()
  })
  it('dispatches only verified allowed inbound events',async()=>{
    const record=vi.fn(async ()=>'stored' as const)
    const delivery=vi.fn(async ()=>'stored' as const)
    const request=()=>new Request('https://example.invalid/webhook',{method:'POST',body:JSON.stringify(payload),headers:{
      'svix-id':'msg_1','svix-timestamp':String(Math.floor(Date.now()/1000)),'svix-signature':'v1,synthetic'}})
    expect((await handleDeliveryWebhook(request(),{verify:async()=>payload,record:delivery,inbound:{aliases:[alias],record}})).status).toBe(204)
    expect(record).toHaveBeenCalledTimes(1)
    expect(delivery).not.toHaveBeenCalled()
    expect((await handleDeliveryWebhook(request(),{verify:async()=>{throw Error('invalid')},record:delivery,inbound:{aliases:[alias],record}})).status).toBe(401)
    expect(record).toHaveBeenCalledTimes(1)
  })
})
