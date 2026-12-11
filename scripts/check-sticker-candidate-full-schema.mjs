// Full active schema + unpromoted Sticker SQL in fresh in-memory PGlite.
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const db=await PGlite.create({extensions:{pgcrypto,btree_gist}})
const q=(sql,args=[])=>db.query(sql,args)
let phase='prelude',passed=0,applied=0
async function check(name,fn){phase=name;await fn();passed++;console.log('STICKER FULL SCHEMA PASS: '+name)}
async function seat(id,role='authenticated'){
  await db.exec('reset role')
  await q("select set_config('app.current_user_id',$1,false),set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claims',$3,false)",[id,role,JSON.stringify({sub:id,role})])
  await db.exec(role==='anon'?'set role anon':'set role authenticated')
}
const denied=fn=>assert.rejects(fn,e=>e?.code==='42501')
try{
  await db.exec(readFileSync('supabase/pglite-prelude.sql','utf8'))
  const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()
  assert(files.length>0,'empty chain')
  for(const f of files){phase='migration '+f;await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));applied++}
  console.log('STICKER FULL SCHEMA active migrations '+applied+'/'+files.length)
  await check('candidate compiles after active chain',async()=>db.exec(readFileSync('supabase/candidates/sticker_print_history.sql','utf8')))
  phase='synthetic fixtures'
  const unit=(await q("select u.id,u.asset_tag,w.branch_id from public.product_units u join public.warehouses w on w.id=u.warehouse_id where u.retired_at is null and u.status::text='In Stock' and char_length(u.asset_tag) between 1 and 118 order by u.id limit 1")).rows[0]
  assert(unit,'no eligible synthetic seeded unit')
  const foreign=(await q('select id from public.branches where id<>$1 and is_active order by id limit 1',[unit.branch_id])).rows[0]?.id
  assert(foreign,'no synthetic second branch')
  const actors={}
  for(const [name,role,branch,active] of [['owner','Owner',foreign,true],['manager','Manager',unit.branch_id,true],['warehouse','Warehouse',unit.branch_id,true],['foreign','Warehouse',foreign,true],['inactive','Warehouse',unit.branch_id,false]]){
    const id=randomUUID()
    await q("insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by) values($1,gen_random_uuid(),$2,$3,$4,$5,$6,$7,$8,$1)",[id,'EMP-STICKER-'+name.toUpperCase(),'sticker-'+name+'@example.test','Synthetic Sticker '+name,'+977-98000001'+String(Object.keys(actors).length+10),role,branch,active])
    actors[name]=id
  }
  const job=randomUUID()
  const command=(actor,action,revision,extra={})=>({client_uuid:randomUUID(),job_id:job,unit_id:unit.id,asset_tag:unit.asset_tag,expected_actor:actor,expected_revision:revision,action,reason:null,source:null,...extra})
  const record=p=>q('select public.sticker_print_record($1::jsonb) result',[JSON.stringify(p)])
  const count=async table=>Number((await q('select count(*)::int n from public.'+table)).rows[0].n)
  await check('anonymous table and RPC denial',async()=>{
    await seat('','anon')
    await denied(()=>q('select id from public.sticker_print_jobs'))
    await denied(()=>record(command(actors.manager,'requested',0,{client_uuid:job})))
  })
  await check('inactive and foreign staff cannot request',async()=>{
    for(const actor of [actors.inactive,actors.foreign]){await seat(actor);await denied(()=>record(command(actor,'requested',0,{client_uuid:job})))}
  })
  await check('same branch request and exact replay',async()=>{
    await seat(actors.manager)
    const p=command(actors.manager,'requested',0,{client_uuid:job})
    await record(p)
    assert.equal((await record(p)).rows[0].result.duplicate,true)
    assert.equal(await count('sticker_print_jobs'),1)
    assert.equal(await count('sticker_print_events'),1)
  })
  await check('direct writes and foreign reads denied; owner oversight',async()=>{
    await denied(()=>q("update public.sticker_print_jobs set state='applied'"))
    await denied(()=>q('delete from public.sticker_print_events'))
    await seat(actors.foreign)
    assert.equal(await count('sticker_print_jobs'),0)
    assert.equal(await count('sticker_print_events'),0)
    await seat(actors.owner)
    assert.equal(await count('sticker_print_jobs'),1)
    assert.equal(await count('sticker_print_events'),1)
  })
  await check('marked-deactivated same-branch staff cannot read or claim',async()=>{
    await db.exec('reset role')
    await q('update public.users set deactivated_at=clock_timestamp() where id=$1',[actors.warehouse])
    try{
      const row=(await q('select is_active,deactivated_at is not null as deactivated from public.users where id=$1',[actors.warehouse])).rows[0]
      // The canonical users trigger synchronizes deactivated_at and is_active.
      // The separate minimal-schema fixture tests the inconsistent active+deactivated case.
      assert.equal(row?.is_active,false)
      assert.equal(row?.deactivated,true)
      await seat(actors.warehouse)
      assert.equal(await count('sticker_print_jobs'),0)
      assert.equal(await count('sticker_print_events'),0)
      await denied(()=>record(command(actors.warehouse,'claimed',1)))
      await seat(actors.manager)
      assert.equal(await count('sticker_print_jobs'),1)
      assert.equal(await count('sticker_print_events'),1)
    }finally{
      await db.exec('reset role')
      await q('update public.users set deactivated_at=null where id=$1',[actors.warehouse])
      const restored=(await q('select is_active,deactivated_at from public.users where id=$1',[actors.warehouse])).rows[0]
      assert.equal(restored?.is_active,true)
      assert.equal(restored?.deactivated_at,null)
    }
  })
  await check('assigned staff and stage order',async()=>{
    await seat(actors.warehouse)
    await record(command(actors.warehouse,'claimed',1))
    await seat(actors.manager)
    await denied(()=>record(command(actors.manager,'submitted',2)))
    await seat(actors.warehouse)
    await assert.rejects(()=>record(command(actors.warehouse,'applied',2)),/Invalid print history transition/)
  })
  await check('manual steps and linked new print attempt',async()=>{
    await seat(actors.warehouse)
    for(const [i,action] of ['submitted','printed','verified','applied'].entries())await record(command(actors.warehouse,action,i+2))
    assert.equal((await q('select state from public.sticker_print_jobs where id=$1',[job])).rows[0]?.state,'applied')
    const retry=randomUUID()
    await seat(actors.manager)
    await record(command(actors.manager,'requested',0,{job_id:retry,client_uuid:retry,reason:'Synthetic reprint request'}))
    assert.deepEqual((await q('select attempt,parent_job_id,state from public.sticker_print_jobs order by attempt')).rows,[{attempt:1,parent_job_id:null,state:'applied'},{attempt:2,parent_job_id:job,state:'requested'}])
    assert.equal(await count('sticker_print_events'),7)
  })
  await check('inventory unchanged and history immutable',async()=>{
    await db.exec('reset role')
    assert.equal((await q('select status::text status from public.product_units where id=$1',[unit.id])).rows[0]?.status,'In Stock')
    await denied(()=>q('delete from public.sticker_print_events'))
    await denied(()=>q('truncate public.sticker_print_events'))
  })
  console.log('STICKER FULL SCHEMA '+passed+'/9 PASS; active migrations '+applied+'; disposable PGlite only')
}catch(e){console.error('STICKER FULL SCHEMA FAIL at '+phase+': '+String(e.message));process.exitCode=1}
finally{await db.close()}
