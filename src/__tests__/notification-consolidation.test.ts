import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import * as fs from 'node:fs'
import * as path from 'node:path'
describe('consolidated notification SQL — isolated migration rehearsal', () => {
  let db: PGlite
  const roles = ['Owner','Admin','Manager','Coordinator','Warehouse','Technician','Accounts','Driver','Client','InactiveOwner','MarkedOwner'] as const
  const users = Object.fromEntries(roles.map((role,i) => [role, 'b0000000-0000-4000-8000-000000000a' + String(i+1).padStart(2,'0')]))
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    const root = process.cwd()
    await db.exec(fs.readFileSync(path.join(root,'supabase/pglite-prelude.sql'),'utf8'))
    const dir = path.join(root,'supabase/migrations')
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(path.join(dir,f),'utf8'))
    for (const f of ["push-rpc-least-privilege-draft.sql","push-subscription-ownership-draft.sql","notification-dispatch-claims-draft.sql","expired-push-device-draft.sql","morning-digest-access-draft.sql"]) await db.exec(fs.readFileSync(path.join(root,'docs/security',f),'utf8'))
    const branch = await db.query<{ id: string }>('select id from public.branches order by created_at limit 1')
    expect(branch.rows).toHaveLength(1)
    for (const [i,role] of roles.entries()) {
      const id = users[role]!
      const email = 'digest-fixture-' + i + '@example.invalid'
      await db.query('insert into auth.users(id,email) values ($1,$2)',[id,email])
      await db.query('insert into public.users(id,client_uuid,full_name,email,employee_code,mobile,branch_id,primary_role,is_active,deactivated_at) values ($1,gen_random_uuid(),$2,$3,$4,$5,$6,$7,$8,$9)',[id,'Digest fixture ' + i,email,'EMP-DIGEST-' + i,'+977-980000480' + i,branch.rows[0]!.id,role==='InactiveOwner'||role==='MarkedOwner'?'Owner':role,role!=='InactiveOwner',role==='MarkedOwner'?'2026-11-30T00:00:00Z':null])
    }
  },120_000)
  afterAll(async () => { await db?.close() })
  async function asUser(id: string) {
    await db.exec('reset role')
    await db.query("select set_config('app.current_user_id',$1,false),set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role','authenticated',false),set_config('request.jwt.claims',$2,false)",[id,JSON.stringify({sub:id,role:'authenticated',aal:'aal1'})])
    await db.exec('set role authenticated')
  }
  it.each(['Owner','Admin','Warehouse','Driver'] as const)('denies direct authenticated digest RPC even for own account: %s', async role => {
    try {
      await asUser(users[role]!)
      await expect(db.query("select public.get_morning_digest($1,'2026-12-01')",[users[role]])).rejects.toThrow(/permission denied/i)
    } finally { await db.exec('reset role') }
  })
  it('combined grants remain service-only for dispatch, claims and expiration', async () => {
    for (const signature of ['public.get_push_notifications_for_event(text,jsonb)','public.claim_notification_dispatch(text,text,uuid)','public.deactivate_expired_push_subscription(uuid,timestamptz,integer)','public.get_morning_digest(uuid,date)']) {
      const res = await db.query("select has_function_privilege('anon',$1,'EXECUTE') as anon,has_function_privilege('authenticated',$1,'EXECUTE') as staff,has_function_privilege('service_role',$1,'EXECUTE') as service",[signature])
      expect(res.rows[0]).toEqual({anon:false,staff:false,service:true})
    }
  })
  it.each(['Owner','Admin'] as const)('service preserves authorized global recipient %s', async role => {
    try {
      await db.exec('set role service_role')
      const r = await db.query<{ digest: {can_view_money:boolean} }>("select public.get_morning_digest($1,'2026-12-01') as digest",[users[role]])
      expect(r.rows[0]?.digest.can_view_money).toBe(true)
    } finally { await db.exec('reset role') }
  })
  it.each(['Manager','Coordinator','Warehouse','Technician','Accounts','Driver','Client','InactiveOwner','MarkedOwner'] as const)('service denies unverified or inactive recipient %s', async role => {
    try {
      await db.exec('set role service_role')
      await expect(db.query("select public.get_morning_digest($1,'2026-12-01')",[users[role]])).rejects.toThrow(/Digest access denied/i)
    } finally { await db.exec('reset role') }
  })
})
