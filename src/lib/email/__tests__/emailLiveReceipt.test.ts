import { beforeEach,describe,it,expect,vi } from 'vitest'
const {invoke}=vi.hoisted(()=>({invoke:vi.fn()}))
vi.mock('../../supabase',()=>({IS_MOCK:false,supabase:{functions:{invoke}}}))
import {sendEmail} from '../client'
const options={templateId:'pickup_reminder',entityId:'BK-TEST'}
beforeEach(()=>invoke.mockReset())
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
    invoke.mockImplementation(async () => { throw new Error('private network detail') })
    expect(await sendEmail(options)).toMatchObject({success:false,status:'pending'})
    expect(invoke).toHaveBeenCalledTimes(1)
  })
})
