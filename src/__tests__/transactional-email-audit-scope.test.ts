import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

let db: PGlite

const migrationDir = 'supabase/migrations'
const identities: Record<string, string> = {}
const fixtures = [
  'east-uuid', 'east-legacy-number', 'west-uuid',
  'east-recipient', 'west-recipient', 'client-own', 'company-digest', 'former-staff-digest', 'inactive-staff-digest',
  'missing-booking', 'unbound', 'mixed-target',
].sort()

async function asRole<T>(role: 'anon' | 'authenticated' | 'service_role', run: () => Promise<T>, id = '') {
  await db.query("select set_config('app.current_user_id', '', false), set_config('request.jwt.claim.sub', $1, false)", [id])
  await db.exec('set role ' + role)
  try { return await run() }
  finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false)") }
}

async function queryOne<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, args)
  expect(rows).toHaveLength(1)
  return rows[0]!
}

async function makeIdentity(label: string, role?: string, branch?: string, isActive = true, deactivatedAt: string | null = null) {
  const email = 'audit-' + label.toLowerCase() + '@example.invalid'
  const { id } = await queryOne<{ id: string }>(
    'insert into auth.users(id,email) values (gen_random_uuid(),$1) returning id', [email],
  )
  if (role) {
    await db.query(
      `insert into public.users(client_uuid,id,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,deactivated_at)
       values (gen_random_uuid(),$1,$2,$3,$2,'9800000054',$4,$5,$6,$7)`,
      [id, 'Audit-' + label, email, role, branch, isActive, deactivatedAt],
    )
  }
  identities[label] = id
}

async function recordReceipt(label: string, recipient?: string, entityType?: string, entityId?: string) {
  return queryOne<{ id: string }>(
    "select public.record_email_send('audit-fixture', 'receipt@example.invalid', $1, $2, $3, 'sent', null, 'en', jsonb_build_object('fixture', $4::text)) as id",
    [recipient ?? null, entityType ?? null, entityId ?? null, label],
  )
}

async function visibleFixtures(label: string) {
  const result = await asRole('authenticated', () => db.query<{ label: string }>(
    "select metadata->>'fixture' as label from public.email_log_v where template_id = 'audit-fixture' order by label",
  ), identities[label]!)
  return result.rows.map(row => row.label)
}

describe('mail receipt access through canonical migration 0280', () => {
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
    for (const migration of readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(join(migrationDir, migration), 'utf8'))
    }
    const { id: owner } = await queryOne<{ id: string }>("select id from public.users where primary_role='Owner' and is_active and deactivated_at is null limit 1")
    identities.Owner = owner
    const { id: east } = await queryOne<{ id: string }>('select id from public.branches order by created_at limit 1')
    const { id: west } = await queryOne<{ id: string }>(
      "insert into public.branches(client_uuid,branch_code,name,address,phone,created_by) values(gen_random_uuid(),'BR-AUDIT-WEST','Audit West','Synthetic fixture','9800000077',$1) returning id", [owner],
    )

    await makeIdentity('Admin', 'Admin', east)
    await makeIdentity('Manager', 'Manager', east)
    await makeIdentity('Accounts', 'Accounts', east)
    await makeIdentity('WestAccounts', 'Accounts', west)
    await makeIdentity('Warehouse', 'Warehouse', east)
    await makeIdentity('WestWarehouse', 'Warehouse', west)
    await makeIdentity('Client')
    await makeIdentity('FormerStaff', 'Coordinator', east, true, '2026-11-30T00:00:00Z')
    await makeIdentity('InactiveStaff', 'Accounts', east, false)

    const { id: client } = await queryOne<{ id: string }>(
      "insert into public.clients(client_uuid,client_code,name,phone,email,created_by) values(gen_random_uuid(),next_document_number('client'),'Synthetic Audit Client','+9779700000477','booking@example.invalid',$1) returning id", [owner],
    )
    const booking = (branch: string) => queryOne<{ id: string; booking_no: string }>(
      `insert into public.bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by)
       values(gen_random_uuid(),next_document_number('booking'),$1,$2,'2099-12-20T04:00:00Z','2099-12-26T04:00:00Z','Babin Delivery','Quote',$3,$3) returning id,booking_no`,
      [client, branch, owner],
    )
    const eastBooking = await booking(east)
    const westBooking = await booking(west)

    await asRole('service_role', async () => {
      await recordReceipt('east-uuid', undefined, 'booking', eastBooking.id)
      await recordReceipt('east-legacy-number', undefined, 'booking', eastBooking.booking_no)
      await recordReceipt('west-uuid', undefined, 'booking', westBooking.id)
      await recordReceipt('east-recipient', identities.Warehouse)
      await recordReceipt('west-recipient', identities.WestWarehouse)
      await recordReceipt('client-own', identities.Client)
      await recordReceipt('company-digest', identities.Admin, 'digest', '2099-12-20')
      await recordReceipt('former-staff-digest', identities.FormerStaff, 'digest', '2099-12-20')
      await recordReceipt('inactive-staff-digest', identities.InactiveStaff, 'digest', '2099-12-20')
      await recordReceipt('missing-booking', undefined, 'booking', 'UNKNOWN-BOOKING')
      await recordReceipt('unbound')
      await recordReceipt('mixed-target', identities.WestWarehouse, 'booking', eastBooking.id)
    })
  }, 120_000)

  afterAll(async () => { await db?.close() })

  it.each(['Owner', 'Admin'])('keeps the existing global audit view for %s', async label => {
    expect(await visibleFixtures(label)).toEqual(fixtures)
  })

  it.each(['Manager', 'Accounts'])('shows %s only unambiguous own-branch receipts', async label => {
    expect(await visibleFixtures(label)).toEqual(['east-legacy-number', 'east-recipient', 'east-uuid'])
  })

  it('scopes West Accounts to their own branch', async () => {
    expect(await visibleFixtures('WestAccounts')).toEqual(['west-recipient', 'west-uuid'])
  })

  it.each([
    ['Warehouse', ['east-recipient']],
    ['WestWarehouse', ['mixed-target', 'west-recipient']],
    ['Client', ['client-own']],
  ] as const)('preserves only the explicit recipient receipts for %s', async (label, expected) => {
    expect(await visibleFixtures(label)).toEqual(expected)
  })

  it.each(['FormerStaff', 'InactiveStaff'])('denies old self receipts to %s with a retained Auth identity', async label => {
    expect(await visibleFixtures(label)).toEqual([])
  })

  it('keeps API roles off the audit table and writes service-owned', async () => {
    for (const role of ['anon', 'authenticated']) {
      for (const action of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'] as const) {
        expect(await queryOne("select has_table_privilege($1,'public.email_log',$2) as granted", [role, action])).toEqual({ granted: false })
      }
      expect(await queryOne(
        "select has_function_privilege($1,'public.record_email_send(text,text,uuid,text,text,text,text,text,jsonb)','EXECUTE') as granted", [role],
      )).toEqual({ granted: false })
    }
    expect(await queryOne("select has_table_privilege('anon','public.email_log_v','SELECT') as granted")).toEqual({ granted: false })
    expect(await queryOne(
      "select has_function_privilege('service_role','public.record_email_send(text,text,uuid,text,text,text,text,text,jsonb)','EXECUTE') as granted",
    )).toEqual({ granted: true })
  })
})
