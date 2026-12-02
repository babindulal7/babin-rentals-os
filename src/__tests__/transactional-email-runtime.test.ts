import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
const {createClient}=vi.hoisted(()=>({createClient:vi.fn()}))
vi.mock('@supabase/supabase-js',()=>({createClient}))
import {handleSendEmail} from '@edge-test/send-email'
const actor='00000000-0000-4000-8000-000000000001'
const recipient='staff@example.invalid'
const provider='00000000-0000-4000-8000-0000000000ab'
const body={templateId:'pickup_reminder',entityId:'BK-SYNTHETIC'}
const rpc=vi.fn()
const from=vi.fn()
const auth=vi.fn()
const transport=vi.fn()
const env=new Map<string,string>()
const req=(value:unknown=body,method='POST')=>new Request('https://edge.example.invalid/',{method,headers:{Authorization:'Bearer synthetic-user','Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(value)}:{})})
const payload={template_id:body.templateId,recipient_email:recipient,recipient_name:'<Synthetic>',subject:'Test',data:{booking_no:'BK-SYNTHETIC'}}
function staff(role='Owner',active=true,deactivatedAt: string | null = null){from.mockReturnValue({select:()=>({eq:()=>({single:async()=>({data:{id:actor,primary_role:role,is_active:active,deactivated_at:deactivatedAt}})})})})}
beforeEach(()=>{
  vi.resetAllMocks()
  env.clear()
  env.set('SUPABASE_URL','https://database.example.invalid')
  env.set('SUPABASE_SERVICE_ROLE_KEY','synthetic-service-key')
  env.set('SUPABASE_ANON_KEY','synthetic-anon-key')
  env.set('RESEND_API_KEY','synthetic-provider-key')
  vi.stubGlobal('Deno',{env:{get:(name:string)=>env.get(name)}})
  vi.stubGlobal('fetch',transport)
  auth.mockResolvedValue({data:{user:{id:actor}},error:null})
  staff()
  createClient.mockReturnValue({auth:{getUser:auth},from,rpc})
  rpc.mockImplementation(async(name:string)=>({data:name==='build_email_payload'?payload:'audit-receipt',error:null}))
  transport.mockResolvedValue(new Response(JSON.stringify({id:provider})))
})
afterEach(()=>vi.unstubAllGlobals())
describe('transactional email Edge runtime — synthetic transport only',()=>{
  it('accepts provider receipt and writes an audit without message body',async()=>{
    const res=await handleSendEmail(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({success:true,status:'sent',emailLogId:'audit-receipt'})
    expect(transport).toHaveBeenCalledTimes(1)
    expect(transport.mock.calls[0]![1]).toMatchObject({redirect:'error'})
    expect(rpc).toHaveBeenCalledWith('record_email_send',expect.objectContaining({p_status:'sent',p_metadata:{provider:'resend',provider_email_id:provider}}))
  })
  it.each(['Warehouse','Technician','Driver','Client'])('denies unauthorized %s before privileged payload lookup',async role=>{
    staff(role)
    expect((await handleSendEmail(req())).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
  it('denies inactive Owner',async()=>{
    staff('Owner',false)
    expect((await handleSendEmail(req())).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
  it('denies an Owner with a deactivation marker even if the activity flag is true',async()=>{
    staff('Owner',true,'2026-11-30T00:00:00Z')
    expect((await handleSendEmail(req())).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
  it.each([null,[], 'bad'])('rejects invalid body %j',async input=>{
    expect((await handleSendEmail(req(input))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects GET dispatch',async()=>{
    expect((await handleSendEmail(req(body,'GET'))).status).toBe(405)
    expect(rpc).not.toHaveBeenCalled()
  })
  it('rejects a mismatched recipient',async()=>{
    expect((await handleSendEmail(req({...body,recipientEmail:'different@example.invalid'}))).status).toBe(403)
    expect(transport).not.toHaveBeenCalled()
  })
  it('fails closed when provider key is missing',async()=>{
    env.delete('RESEND_API_KEY')
    expect((await handleSendEmail(req())).status).toBe(503)
    expect(transport).not.toHaveBeenCalled()
  })
  it('does not mark missing provider ID as sent',async()=>{
    transport.mockResolvedValue(new Response('{}'))
    const res=await handleSendEmail(req())
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({success:false,status:'pending'})
    expect(rpc).toHaveBeenCalledWith('record_email_send',expect.objectContaining({p_status:'pending'}))
    expect(transport).toHaveBeenCalledTimes(1)
  })
  it('sanitizes provider refusal',async()=>{
    transport.mockResolvedValue(new Response('private detail',{status:429}))
    const res=await handleSendEmail(req())
    expect(await res.json()).toMatchObject({success:false,status:'failed',error:'Email provider returned HTTP 429'})
  })
  it('reports missing audit receipt without retrying accepted send',async()=>{
    rpc.mockResolvedValueOnce({data:payload,error:null}).mockResolvedValueOnce({data:null,error:{message:'private detail'}})
    const res=await handleSendEmail(req())
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({success:false,status:'sent',error:'Email audit receipt unavailable; do not retry automatically'})
    expect(transport).toHaveBeenCalledTimes(1)
  })
})
