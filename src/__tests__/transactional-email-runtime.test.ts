import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest'
const {createClient}=vi.hoisted(()=>({createClient:vi.fn()}))
vi.mock('@supabase/supabase-js',()=>({createClient}))
import {handleSendEmail} from '@edge-test/send-email'
const actor='00000000-0000-4000-8000-000000000001'
const recipient='staff@example.invalid'
const resolvedBookingId='00000000-0000-4000-8000-0000000000ef'
const provider='00000000-0000-4000-8000-0000000000ab'
const body={templateId:'pickup_reminder',entityId:'BK-SYNTHETIC'}
const rpc=vi.fn()
const from=vi.fn()
const auth=vi.fn()
const transport=vi.fn()
const env=new Map<string,string>()
const req=(value:unknown=body,method='POST')=>new Request('https://edge.example.invalid/',{method,headers:{Authorization:'Bearer synthetic-user','Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(value)}:{})})
const payload={template_id:body.templateId,recipient_email:recipient,recipient_name:'<Synthetic>',subject:'Test',scope_booking_id:resolvedBookingId,scope_recipient_user_id:null,data:{booking_no:'BK-SYNTHETIC'}}
function staff(role='Owner',active=true,deactivatedAt:string|null=null){from.mockReturnValue({select:()=>({eq:()=>({single:async()=>({data:{id:actor,primary_role:role,is_active:active,deactivated_at:deactivatedAt}})})})})}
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
  rpc.mockImplementation(async(name:string)=>({data:name==='build_email_payload_for_sender'?payload:'audit-receipt',error:null}))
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
    expect(rpc).toHaveBeenCalledWith('record_email_send',expect.objectContaining({p_entity_id:resolvedBookingId,p_entity_type:'booking',p_recipient_user_id:null,p_status:'sent',p_metadata:{provider:'resend',provider_email_id:provider}}))
  })
  it('passes only the verified Auth actor to scoped preparation',async()=>{
    expect((await handleSendEmail(req({...body,actorId:'client-supplied-actor'}))).status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('build_email_payload_for_sender',{
      p_actor_id:actor,p_template_id:body.templateId,p_recipient_user_id:null,p_entity_id:body.entityId,
    })
  })
  it('does not render or send when database scope is denied',async()=>{
    staff('Coordinator')
    rpc.mockResolvedValueOnce({data:null,error:{code:'42501',message:'private detail'}})
    const response=await handleSendEmail(req())
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({error:'Failed to build email payload'})
    expect(transport).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenCalledTimes(1)
  })
  it('rejects a non-booking entity type before privileged lookup',async()=>{
    expect((await handleSendEmail(req({...body,entityType:'approval'}))).status).toBe(400)
    expect(rpc).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
  })
  it('refuses payloads with no server-resolved scope',async()=>{
    rpc.mockResolvedValueOnce({data:{...payload,scope_booking_id:null},error:null})
    expect((await handleSendEmail(req())).status).toBe(400)
    expect(transport).not.toHaveBeenCalled()
  })
  it('refuses a deactivation marker even if the row still says active',async()=>{
    staff('Coordinator',true,'2026-12-02T00:00:00Z')
    expect((await handleSendEmail(req())).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
    expect(transport).not.toHaveBeenCalled()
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
  it('loads org branding from settings while keeping sender domain pinned',async()=>{
    from.mockImplementation((table:string)=>{
      if(table==='settings'){
        return {select:()=>({eq:()=>({in:async()=>({data:[{key:'organisationName',value:'Babin <Cinema>\r\nRentals'},{key:'businessPhone',value:'+977-9800000000'}],error:null})})})}
      }
      return {select:()=>({eq:()=>({single:async()=>({data:{id:actor,primary_role:'Owner',is_active:true,deactivated_at:null}})})})}
    })
    const res=await handleSendEmail(req())
    expect(res.status).toBe(200)
    const sentBody=JSON.parse(String(transport.mock.calls[0]![1].body))
    // The From line stays the fixed T1-09 sender; the business name shows in the body only.
    expect(sentBody.from).toBe('Babin Rentals <no-reply@babinrentals.com>')
    expect(sentBody.html).toContain('+977-9800000000')
    expect(sentBody.html).toContain('Babin &lt;Cinema&gt;')
  })
  it('reports missing audit receipt without retrying accepted send',async()=>{
    rpc.mockResolvedValueOnce({data:payload,error:null}).mockResolvedValueOnce({data:null,error:{message:'private detail'}})
    const res=await handleSendEmail(req())
    expect(res.status).toBe(502)
    expect(await res.json()).toMatchObject({success:false,status:'sent',error:'Email audit receipt unavailable; do not retry automatically'})
    expect(transport).toHaveBeenCalledTimes(1)
  })
})
