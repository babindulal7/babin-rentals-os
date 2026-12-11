import { describe, expect, it, vi } from 'vitest'
import { runExternalHoldRefresh } from '../externalHoldRefresh'
import type { HoldSnapshot } from '../externalHoldSnapshot'

const now = Date.parse('2026-12-05T03:00:00Z')
const productId = '11111111-1111-4111-8111-111111111111'
const snapshot: HoldSnapshot = {complete:true, expectedCount:1, observedAt:'2026-12-05T02:59:00Z', rows:[{id:'allocation-1',booqableOrderId:'order-1',booqableOrderNumber:'1001',productId,startDateUtc:'2026-12-05T00:15:00Z',endDateUtc:'2026-12-06T00:15:00Z',status:'active',lastSyncTimestampUtc:'old'}]}
function deps() {
  return {fetchCompleteMappedSnapshot:vi.fn(async()=>snapshot),previousObservedAt:vi.fn(async()=>null),
    resolveAllocation:vi.fn(async(_id:string)=>({productId,assetId:null,qty:2})),
    publishAtomically:vi.fn(async()=>1)}
}
describe('scheduled hold refresh preparation',()=>{
  it('publishes only after all rows are mapped in one call',async()=>{
    const d=deps()
    expect(await runExternalHoldRefresh(d,now)).toEqual({ok:true,count:1})
    expect(d.publishAtomically).toHaveBeenCalledWith([expect.objectContaining({source_allocation_key:'allocation-1',qty:2,product_id:productId})],'2026-12-05T02:59:00.000Z',1)
  })
  it('does not publish partial snapshots or missing mappings',async()=>{
    const a={...deps(),fetchCompleteMappedSnapshot:async()=>({...snapshot,complete:false})}
    expect(await runExternalHoldRefresh(a,now)).toMatchObject({ok:false})
    expect(a.publishAtomically).not.toHaveBeenCalled()
    const b={...deps(),resolveAllocation:async()=>null}
    expect(await runExternalHoldRefresh(b,now)).toMatchObject({ok:false})
    expect(b.publishAtomically).not.toHaveBeenCalled()
  })
  it('fails closed on source or database failure',async()=>{
    const a={...deps(),fetchCompleteMappedSnapshot:async()=>{throw new Error('provider')}}
    expect(await runExternalHoldRefresh(a,now)).toMatchObject({ok:false})
    expect(a.publishAtomically).not.toHaveBeenCalled()
    const b={...deps(),publishAtomically:async()=>{throw new Error('database')}}
    expect(await runExternalHoldRefresh(b,now)).toMatchObject({ok:false})
  })
})
