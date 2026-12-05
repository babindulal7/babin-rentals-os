import { beforeEach,describe,it,expect,vi } from 'vitest'
const {invoke, transport}=vi.hoisted(()=>({invoke:vi.fn(), transport:{reject:false}}))
vi.mock('../../supabase',()=>({IS_MOCK:false,supabase:{functions:{
  invoke: (...args: unknown[]) => {
    const result = invoke(...args)
    // Reject from an ordinary transport function, not an async Vitest spy.
    // The spy still records the dispatch and its count.
    return transport.reject ? Promise.reject(new Error('private network detail')) : result
  },
}}}))
import {sendEmail} from '../client'
const options={templateId:'pickup_reminder',entityId:'BK-TEST'}
beforeEach(()=>{ invoke.mockReset(); transport.reject=false })
describe('live email response truthfulness',()=>{
  it('accepts only explicit server success with an audit receipt',async()=>{
    invoke.mockResolvedValue({data:{success:true,status:'sent',emailLogId:'receipt-1'},error:null})
    expect(await sendEmail(options)).toMatchObject({success:true,status:'sent',emailLogId:'receipt-1'})
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it.each([null,{}, {success:true}, {status:'sent'}, {success:true,status:'sent'}, {success:true,status:'mock_sent',emailLogId:'fake'}, {success:false,status:'sent',emailLogId:'receipt'}, {success:true,status:'sent',emailLogId:''}])('never implies delivery from ambiguous or malformed response %j',async data=>{
    invoke.mockResolvedValue({data,error:null})
    expect(await sendEmail(options)).toMatchObject({success:false,status:'pending'})
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it('keeps definitive refusal separate from uncertain acceptance',async()=>{
    invoke.mockResolvedValue({data:{success:false,status:'failed',error:'private detail'},error:null})
    const result=await sendEmail(options)
    expect(result).toMatchObject({success:false,status:'failed'})
    expect(result.error).not.toContain('private detail')
  })
  it('does not retry or expose transport internals',async()=>{
    invoke.mockResolvedValue({data:null,error:{message:'private transport detail'}})
    const result=await sendEmail(options)
    expect(result).toMatchObject({success:false,status:'pending'})
    expect(result.error).not.toContain('private transport detail')
    expect(invoke).toHaveBeenCalledTimes(1)
  })
  it('treats thrown network failure as unconfirmed',async()=>{
    transport.reject=true
    expect(await sendEmail(options)).toMatchObject({success:false,status:'pending'})
    expect(invoke).toHaveBeenCalledTimes(1)
  })
})
