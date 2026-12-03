import { describe,it,expect,vi } from 'vitest'
import { dispatchDigestEmail } from '../../supabase/functions/_shared/dispatchDigestEmail'
const recipient='00000000-0000-4000-8000-000000000001'
const providerId='00000000-0000-4000-8000-0000000000ab'
const send=(transport:typeof fetch)=>dispatchDigestEmail('synthetic',recipient,'2026-12-02','staff@example.invalid','Digest','<p>Synthetic</p>',transport)
describe('digest provider contract — fake network only',()=>{
  it('records only genuine shaped provider acceptance and a stable key',async()=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({id:providerId})))
    expect(await send(transport)).toEqual({auditStatus:'sent',status:'sent',error:null,providerId})
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0]![0]).toBe('https://api.resend.com/emails')
    expect(transport.mock.calls[0]![1]).toMatchObject({method:'POST',redirect:'error',headers:{'Idempotency-Key':'morning-digest/2026-12-02/'+recipient}})
    expect(transport.mock.calls[0]![1]?.signal).toBeDefined()
  })
  it.each([{}, {id:'invalid'}, {id:123}, null])('does not mark malformed receipt sent: %j',async data=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(data)))
    expect(await send(transport)).toMatchObject({auditStatus:'pending',status:'uncertain',providerId:null})
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it.each([408,409,500,503])('leaves HTTP %i for reconciliation',async status=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('private provider detail',{status}))
    expect(await send(transport)).toMatchObject({auditStatus:'pending',status:'uncertain',error:'Email provider returned HTTP '+status})
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it.each([400,401,429])('records definitive HTTP refusal %i without provider body',async status=>{
    const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('private provider detail',{status}))
    expect(await send(transport)).toMatchObject({auditStatus:'failed',status:'failed',error:'Email provider returned HTTP '+status})
  })
  it('sanitizes network failure and does not retry',async()=>{
    const transport=vi.fn<typeof fetch>().mockRejectedValue(new Error('private provider detail'))
    expect(await send(transport)).toMatchObject({auditStatus:'pending',status:'uncertain',error:'Email provider request outcome unknown'})
    expect(transport).toHaveBeenCalledTimes(1)
  })
})
