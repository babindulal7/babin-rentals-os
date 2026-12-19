// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll,beforeAll,describe,expect,it } from 'vitest'
import fixture from './fixtures/stickerRoundTrip.v1.json'
import { parseStickerReceipts } from '../stickerPrintHistory'
const ids={a:'00000000-0000-4000-8000-000000000001',b:'00000000-0000-4000-8000-000000000002',client:'00000000-0000-4000-8000-000000000003',inactive:'00000000-0000-4000-8000-000000000004',other:'00000000-0000-4000-8000-000000000005',branch:'00000000-0000-4000-8000-000000000010',otherBranch:'00000000-0000-4000-8000-000000000011',warehouse:'00000000-0000-4000-8000-000000000012',unit:'00000000-0000-4000-8000-000000000013',job:'00000000-0000-4000-8000-000000000020'}
let db:PGlite
let n=100
const key=()=>('00000000-0000-4000-8000-'+String(n++).padStart(12,'0'))
const payload=(actor:string,action:string,rev:number,extra:Record<string,unknown>={})=>({client_uuid:key(),job_id:ids.job,unit_id:ids.unit,asset_tag:'EQ999999-09',expected_actor:actor,expected_revision:rev,action,reason:null,source:null,...extra})
async function seat(actor:string){await db.exec('reset role; set role authenticated');await db.query("select set_config('test.uid',$1,false)",[actor])}
async function record(p:Record<string,unknown>){return db.query('select public.sticker_print_record($1::jsonb) as result',[JSON.stringify(p)])}
beforeAll(async()=>{
  db=await PGlite.create()
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated,anon;
    create table public.branches(id uuid primary key);
    create table public.warehouses(id uuid primary key, branch_id uuid references public.branches(id));
    create table public.users(id uuid primary key,is_active boolean not null,primary_role text not null,branch_id uuid,employee_code text not null,deactivated_at timestamptz);
    create table public.product_units(id uuid primary key,asset_tag text not null,status text not null,retired_at timestamptz,warehouse_id uuid references public.warehouses(id));
    grant select on public.users to authenticated;
    insert into public.branches values ('${ids.branch}'),('${ids.otherBranch}');
    insert into public.warehouses values ('${ids.warehouse}','${ids.branch}');
    insert into public.users(id,is_active,primary_role,branch_id,employee_code) values ('${ids.a}',true,'Manager','${ids.branch}','M1'),('${ids.b}',true,'Warehouse','${ids.branch}','W1'),('${ids.client}',true,'Client','${ids.branch}','C1'),('${ids.inactive}',false,'Warehouse','${ids.branch}','W2'),('${ids.other}',true,'Warehouse','${ids.otherBranch}','W3');
    insert into public.product_units values ('${ids.unit}','EQ999999-09','In Stock',null,'${ids.warehouse}');`)
  await db.exec(readFileSync(new URL('../../../supabase/candidates/sticker_print_history.sql',import.meta.url),'utf8'))
},30000)
afterAll(async()=>{await db?.close()})
describe('Central sticker history SQL, disposable synthetic fixture',()=>{
  it('refuses anonymous, client, inactive, other branch, and mismatched session',async()=>{
    await db.exec('set role anon');await expect(record(payload(ids.a,'requested',0,{client_uuid:ids.job}))).rejects.toThrow()
    for(const actor of [ids.client,ids.inactive,ids.other]){await seat(actor);await expect(record(payload(actor,'requested',0,{client_uuid:ids.job}))).rejects.toThrow()}
    await seat(ids.b);await expect(record(payload(ids.a,'requested',0,{client_uuid:ids.job}))).rejects.toThrow()
  })
  it('records request once, blocks duplicate open job and direct writes',async()=>{
    await seat(ids.a);const p=payload(ids.a,'requested',0,{client_uuid:ids.job});await record(p);await record(p)
    const secondJob=key()
    await expect(record(payload(ids.a,'requested',0,{client_uuid:secondJob,job_id:secondJob}))).rejects.toThrow('An active print job already exists')
    await expect(db.exec("update public.sticker_print_jobs set state='applied'")).rejects.toThrow()
    expect((await db.query('select count(*)::int n from public.sticker_print_events')).rows).toEqual([{n:1}])
  })
  it('denies marked-deactivated staff even when is_active is still true',async()=>{
    await db.exec('reset role')
    await db.query("update public.users set deactivated_at=clock_timestamp() where id=$1",[ids.b])
    try {
      await seat(ids.b)
      expect((await db.query('select * from public.sticker_print_jobs')).rows).toEqual([])
      expect((await db.query('select * from public.sticker_print_events')).rows).toEqual([])
      await expect(record(payload(ids.b,'claimed',1))).rejects.toThrow('Sticker access denied')
      const req=payload(ids.b,'requested',0,{client_uuid:ids.job})
      await expect(db.query('select public.sticker_print_request_batch($1::jsonb)',[JSON.stringify([req])])).rejects.toThrow('Sticker access denied')
    } finally {
      await db.exec('reset role')
      await db.query('update public.users set deactivated_at=null where id=$1',[ids.b])
    }
    await seat(ids.a)
    expect((await db.query('select state,revision from public.sticker_print_jobs')).rows).toEqual([{state:'requested',revision:1}])
    expect((await db.query('select count(*)::int n from public.sticker_print_events')).rows).toEqual([{n:1}])
  })
  it('claims, checks claimant and revision, links reports, requires real step confirmation and refuses replay',async()=>{
    await seat(ids.b);await record(payload(ids.b,'claimed',1))
    await seat(ids.a);await expect(record(payload(ids.a,'submitted',2))).rejects.toThrow()
    await seat(ids.b);await expect(record(payload(ids.b,'applied',2))).rejects.toThrow()
    const source=(action:string,event:string)=>({source_event_id:event,source_job_id:'local-job-1',unit_id:ids.unit,asset_tag:'EQ999999-09',action,reported_at:'2026-12-09T01:00:00.000Z'})
    await record(payload(ids.b,'submitted',2,{source:source('submitted','ev-submit')}))
    const p=payload(ids.b,'printed',3,{source:source('printed','ev-print')})
    await record(p);await record({...p,client_uuid:key()})
    await expect(record({...p,client_uuid:key(),reason:'Different receipt explanation'})).rejects.toThrow()
    await seat(ids.a);await expect(record({...p,client_uuid:key(),expected_actor:ids.a})).rejects.toThrow()
    await seat(ids.b);await expect(record(payload(ids.b,'applied',4))).rejects.toThrow()
    await record(payload(ids.b,'verified',4,{source:source('verified','ev-verify')}))
    await record(payload(ids.b,'applied',5,{source:source('applied','ev-apply')}))
    expect((await db.query('select state,revision from public.sticker_print_jobs')).rows).toEqual([{state:'applied',revision:6}])
    expect((await db.query('select count(*)::int n from public.sticker_print_events')).rows).toEqual([{n:6}])
    await seat(ids.other);expect((await db.query('select * from public.sticker_print_jobs')).rows).toEqual([])
    await seat(ids.inactive);expect((await db.query('select * from public.sticker_print_events')).rows).toEqual([])
    await db.exec('reset role');expect((await db.query('select status from public.product_units')).rows).toEqual([{status:'In Stock'}])
    await expect(db.exec('delete from public.sticker_print_events')).rejects.toThrow()
  })
  it('batches requests atomically, preserves replay, and rejects cross-branch and duplicate requests',async()=>{
    await db.exec('reset role')
    const unit2=key(), unit3=key(), unit4=key(), foreignWarehouse=key()
    await db.query('insert into public.warehouses values ($1,$2)',[foreignWarehouse,ids.otherBranch])
    for(const [id,tag,w] of [[unit2,'EQ999999-10',ids.warehouse],[unit3,'EQ999999-11',ids.warehouse],[unit4,'EQ999999-12',foreignWarehouse]]){
      await db.query("insert into public.product_units values ($1,$2,'In Stock',null,$3)",[id,tag,w])
    }
    await seat(ids.a)
    const req=(unit_id:string,asset_tag:string)=>{const id=key();return payload(ids.a,'requested',0,{unit_id,asset_tag,client_uuid:id,job_id:id})}
    const first=req(unit2,'EQ999999-10'), second=req(unit3,'EQ999999-11'), foreign=req(unit4,'EQ999999-12')
    const batch=(commands:unknown[])=>db.query('select public.sticker_print_request_batch($1::jsonb) as result',[JSON.stringify(commands)])
    await expect(batch([first,foreign])).rejects.toThrow()
    expect((await db.query('select count(*)::int n from public.sticker_print_jobs')).rows).toEqual([{n:1}])
    await expect(batch([first,{...first,client_uuid:key(),job_id:key()}])).rejects.toThrow('Duplicate unit')
    await expect(batch([{...first,action:'applied'}])).rejects.toThrow()
    await batch([second,first]);await batch([first,second])
    expect((await db.query('select count(*)::int n from public.sticker_print_jobs')).rows).toEqual([{n:3}])
    expect((await db.query('select count(*)::int n from public.sticker_print_events')).rows).toEqual([{n:8}])
    await seat(ids.other);await expect(batch([first,second])).rejects.toThrow()
  })
  it('records the shared Studio receipt across a failed attempt and a separate successful attempt',async()=>{
    await db.exec('reset role')
    const u=fixture.unit_export.units[0]!
    await db.query("insert into public.product_units values ($1,$2,'In Stock',null,$3)",[u.unit_id,u.asset_tag,ids.warehouse])
    const rows=parseStickerReceipts(JSON.stringify(fixture.history_receipt))
    await seat(ids.a)
    const firstId=key()
    const common={unit_id:u.unit_id,asset_tag:u.asset_tag}
    await record(payload(ids.a,'requested',0,{...common,job_id:firstId,client_uuid:firstId}))
    await seat(ids.b)
    await record(payload(ids.b,'claimed',1,{...common,job_id:firstId}))
    await record(payload(ids.b,'submitted',2,{...common,job_id:firstId,source:rows[0]}))
    await record(payload(ids.b,'failed',3,{...common,job_id:firstId,source:rows[1],reason:'Synthetic print failed'}))
    await seat(ids.a)
    const retryId=key()
    await record(payload(ids.a,'requested',0,{...common,job_id:retryId,client_uuid:retryId,reason:'Retry after print failure'}))
    await seat(ids.b)
    await record(payload(ids.b,'claimed',1,{...common,job_id:retryId}))
    await expect(record(payload(ids.b,'submitted',2,{...common,job_id:retryId,source:rows[0]}))).rejects.toThrow()
    let revision=2
    for(const source of rows.slice(2)){
      const p=payload(ids.b,source.action,revision++,{...common,job_id:retryId,source})
      await record(p)
      await record({...p,client_uuid:key()})
    }
    expect((await db.query('select attempt,state,local_job_id from public.sticker_print_jobs where unit_id=$1 order by attempt',[u.unit_id])).rows).toEqual([
      {attempt:1,state:'failed',local_job_id:'A-ev-roundtrip-2'},
      {attempt:2,state:'applied',local_job_id:'A-ev-roundtrip-4'}
    ])
    expect((await db.query('select count(*)::int n from public.sticker_print_events where unit_id=$1',[u.unit_id])).rows).toEqual([{n:10}])
    await seat(ids.other)
    expect((await db.query('select * from public.sticker_print_events where unit_id=$1',[u.unit_id])).rows).toEqual([])
  })
},30000)
