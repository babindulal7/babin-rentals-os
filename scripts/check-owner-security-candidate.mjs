// Fresh in-memory PGlite only. Never contacts a provider or hosted database.
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
const db = await PGlite.create({extensions:{pgcrypto,btree_gist}})
const q = (sql,args=[]) => db.query(sql,args)
const count = async (table, where='', args=[]) => Number((await q('select count(*)::int n from public.'+table+' '+where,args)).rows[0].n)
let phase='prelude', passed=0
async function check(name, fn){phase=name;await fn();passed++;console.log('OWNER SECURITY PASS: '+name)}
async function seat(id,role='authenticated'){
  await db.exec('reset role')
  await q("select set_config('app.current_user_id',$1,false),set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claims',$3,false)",[id,role,JSON.stringify({sub:id,role})])
  await db.exec(role==='anon'?'set role anon':'set role authenticated')
}
try {
  await db.exec(readFileSync('supabase/pglite-prelude.sql','utf8'))
  const files = readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()
  assert(files.length>0)
  for (const f of files){phase='migration '+f;await db.exec(readFileSync('supabase/migrations/'+f,'utf8'))}
  await check('draft SQL compiles after full chain',async()=>{
    await db.exec(readFileSync('supabase/candidates/owner_security_staff_scope.sql','utf8'))
    await db.exec(readFileSync('supabase/candidates/owner_security_branch_settings.sql','utf8'))
  })
  phase='synthetic actors'
  const branches=(await q('select id from public.branches where is_active order by id limit 2')).rows
  assert.equal(branches.length,2)
  const actors={}
  const roles=['Owner','Admin','Manager','Coordinator','Accounts','Warehouse','Technician','Driver']
  for (const [i,role] of roles.entries()){
    const id=randomUUID()
    await q("insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by) values($1,gen_random_uuid(),$2,$3,$4,$5,$6,$7,true,$1)",[id,'EMP-SEC-'+i,'owner-security-'+i+'@example.test','Synthetic security '+i,'+977-98000002'+String(i+10),role,branches[0].id])
    actors[role]=id
  }
  const foreign=randomUUID()
  await q("insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by) values($1,gen_random_uuid(),'EMP-SEC-FOREIGN','owner-security-foreign@example.test','Synthetic foreign','+977-9800000290','Warehouse',$2,true,$1)",[foreign,branches[1].id])
  await q("insert into public.settings(key,value,scope,is_money) values('ownerWhatsappNumber','\"\"'::jsonb,'org',false) on conflict do nothing")
  await check('anonymous cannot read either new projection or full directory',async()=>{
    await seat('','anon')
    for(const table of ['operational_staff_v','operational_branches_v','staff_directory_v']) await assert.rejects(()=>count(table),e=>e?.code==='42501')
  })
  await check('unknown signed-in identity has zero operational or administrative rows',async()=>{
    await seat(randomUUID())
    for(const table of ['operational_staff_v','operational_branches_v','staff_directory_v'])assert.equal(await count(table),0)
  })
  await check('directory limited to management and Manager is branch scoped',async()=>{
    for(const role of roles){await seat(actors[role]);assert.equal(await count('staff_directory_v','where id=$1',[actors.Warehouse]),['Owner','Admin','Manager'].includes(role)?1:0)}
    await seat(actors.Manager);assert.equal(await count('staff_directory_v','where id=$1',[foreign]),0)
    await seat(actors.Owner);assert.equal(await count('staff_directory_v','where id=$1',[foreign]),1)
  })
  await check('operational identity projection retains same-branch staff without private columns',async()=>{
    for(const role of roles){await seat(actors[role]);assert.equal(await count('operational_staff_v','where id=$1',[actors.Warehouse]),1);if(!['Owner','Admin'].includes(role))assert.equal(await count('operational_staff_v','where id=$1',[foreign]),0)}
    await seat(actors.Warehouse);await assert.rejects(()=>q('select email from public.operational_staff_v'),e=>e?.code==='42703')
  })
  await check('Warehouse branch directory blocked while own operational branch remains',async()=>{
    await seat(actors.Warehouse);assert.equal(await count('branches'),0);assert.equal(await count('operational_branches_v','where id=$1',[branches[0].id]),1);assert.equal(await count('operational_branches_v','where id=$1',[branches[1].id]),0);await assert.rejects(()=>q('select phone from public.operational_branches_v'),e=>e?.code==='42703')
  })
  await check('money-blind roles cannot read owner digest contact',async()=>{
    for(const role of ['Warehouse','Technician','Driver']){await seat(actors[role]);assert.equal(await count('settings',"where key='ownerWhatsappNumber'"),0)}
    await seat(actors.Owner);assert.equal(await count('settings',"where key='ownerWhatsappNumber' and scope='org'"),1)
  })
  await check('existing audit restrictions remain for non-management roles',async()=>{
    for(const role of ['Coordinator','Accounts','Warehouse','Technician','Driver']){await seat(actors[role]);assert.equal(await count('audit_logs'),0);assert.equal(await count('audit_events'),0)}
  })
  console.log('OWNER SECURITY '+passed+'/8 PASS; disposable PGlite only')
}catch(e){console.error('OWNER SECURITY FAIL at '+phase+': '+String(e.message).split('\n')[0]);process.exitCode=1}
finally{await db.close()}
