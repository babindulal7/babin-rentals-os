// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll,beforeAll,describe,expect,it } from 'vitest'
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
    create table public.users(id uuid primary key,is_active boolean not null,primary_role text not null,branch_id uuid,employee_code text not null);
    create table public.product_units(id uuid primary key,asset_tag text not null,status text not null,retired_at timestamptz,warehouse_id uuid references public.warehouses(id));
    grant select on public.users to authenticated;
    insert into public.branches values ('${ids.branch}'),('${ids.otherBranch}');
    insert into public.warehouses values ('${ids.warehouse}','${ids.branch}');
    insert into public.users values ('${ids.a}',true,'Manager','${ids.branch}','M1'),('${ids.b}',true,'Warehouse','${ids.branch}','W1'),('${ids.client}',true,'Client','${ids.branch}','C1'),('${ids.inactive}',false,'Warehouse','${ids.branch}','W2'),('${ids.other}',true,'Warehouse','${ids.otherBranch}','W3');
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
},30000)
