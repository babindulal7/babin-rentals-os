import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const migrationDir = 'supabase/migrations'
const scopeRpc = 'select public.build_email_payload_for_sender($1,$2,$3,$4) as payload'
const fixture = {
  actor: {} as Record<string, string>,
  booking: {} as Record<string, { id: string; booking_no: string }>,
}
let db: PGlite

async function one<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, args)
  expect(rows).toHaveLength(1)
  return rows[0]!
}

async function asRole<T>(role: 'anon' | 'authenticated' | 'service_role', run: () => Promise<T>) {
  await db.exec('set role ' + role)
  try { return await run() }
  finally { await db.exec('reset role') }
}

describe('transactional email requester scope through the canonical migration chain', () => {
  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
    await db.exec(readFileSync('supabase/pglite-prelude.sql', 'utf8'))
    for (const migration of readdirSync(migrationDir).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(join(migrationDir, migration), 'utf8'))
    }
    const { id: owner } = await one<{ id: string }>("select id from public.users where primary_role = 'Owner' and is_active and deactivated_at is null limit 1")
    fixture.actor.Owner = owner
    const { id: east } = await one<{ id: string }>('select id from public.branches order by created_at limit 1')
    const { id: west } = await one<{ id: string }>(
      "insert into public.branches(client_uuid, branch_code, name, address, phone, created_by) values (gen_random_uuid(), 'BR-MAIL-TEST', 'Mail Branch West', 'Synthetic fixture', '9800000075', $1) returning id", [owner],
    )
    const related = [
      ['Admin', 'Admin', east], ['Manager', 'Manager', east], ['Coordinator', 'Coordinator', east],
      ['Accounts', 'Accounts', east], ['Warehouse', 'Warehouse', east],
      ['TargetEast', 'Warehouse', east], ['TargetWest', 'Warehouse', west],
      ['Deactivated', 'Coordinator', east],
      ['Inactive', 'Coordinator', east],
    ] as const
    for (const [label, role, branch] of related) {
      const { id } = await one<{ id: string }>(
        "insert into public.users (client_uuid, employee_code, email, full_name, mobile, primary_role, branch_id, is_active, deactivated_at, created_by) values (gen_random_uuid(), $1, $2, $1, '9800000054', $3, $4, $1 <> 'Inactive', case when $1 = 'Deactivated' then now() end, $5) returning id",
        [label, label.toLowerCase() + '@example.invalid', role, branch, owner],
      )
      fixture.actor[label] = id
    }

    for (const [side, branch] of [['east', east], ['west', west]] as const) {
      const { id: client } = await one<{ id: string }>(
        "insert into public.clients(client_uuid,client_code,name,phone,email,created_by) values (gen_random_uuid(),public.next_document_number('client'),$1,$2,$3,$4) returning id",
        ['Mail Client ' + side, side === 'east' ? '+9779700000455' : '+9779700000456', 'client-' + side + '@example.invalid', owner],
      )
      fixture.booking[side] = await one<{ id: string; booking_no: string }>(
        "insert into public.bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by) values (gen_random_uuid(),public.next_document_number('booking'),$1,$2,'2099-12-20T04:00:00Z','2099-12-26T04:00:00Z','Babin Delivery','Quote',$3,$3) returning id,booking_no",
        [client, branch, owner],
      )
    }
  }, 120_000)
  afterAll(async () => { await db?.close() })

  const serviceLookup = async (label: string, template: string, recipient: string | null, booking: string | null) =>
    (await asRole('service_role', () => one<{ payload: unknown }>(scopeRpc, [fixture.actor[label], template, recipient, booking]))).payload

  it.each(['Manager', 'Coordinator', 'Accounts'])('authorizes %s only within their own branch using the booking reference or ID', async label => {
    const east = fixture.booking.east!
    expect(await serviceLookup(label, 'pickup_reminder', null, east.booking_no)).toMatchObject({
      recipient_email: 'client-east@example.invalid',
      scope_booking_id: east.id,
      scope_recipient_user_id: null,
      data: { booking_no: east.booking_no },
    })
    expect(await serviceLookup(label, 'pickup_reminder', null, east.id)).toMatchObject({ scope_booking_id: east.id })
    await expect(serviceLookup(label, 'pickup_reminder', null, fixture.booking.west!.id)).rejects.toMatchObject({ code: '42501' })
  })

  it.each(['Owner', 'Admin'])('retains global access for %s', async label => {
    expect(await serviceLookup(label, 'pickup_reminder', null, fixture.booking.west!.id)).toMatchObject({ scope_booking_id: fixture.booking.west!.id })
    expect(await serviceLookup(label, 'test_template', fixture.actor.TargetWest!, null)).toMatchObject({ scope_recipient_user_id: fixture.actor.TargetWest })
  })

  it('applies the same branch boundary to an explicit recipient', async () => {
    expect(await serviceLookup('Coordinator', 'test_template', fixture.actor.TargetEast!, null)).toMatchObject({
      recipient_email: 'targeteast@example.invalid',
      scope_booking_id: null,
      scope_recipient_user_id: fixture.actor.TargetEast,
    })
    await expect(serviceLookup('Coordinator', 'test_template', fixture.actor.TargetWest!, null)).rejects.toMatchObject({ code: '42501' })
  })

  it('refuses an inactive staff recipient for both global and branch-scoped senders', async () => {
    await expect(serviceLookup('Owner', 'test_template', fixture.actor.Deactivated!, null)).rejects.toMatchObject({ code: '42501' })
    await expect(serviceLookup('Coordinator', 'test_template', fixture.actor.Deactivated!, null)).rejects.toMatchObject({ code: '42501' })
    await db.query('update public.users set is_active = false where id = $1', [fixture.actor.TargetEast])
    await expect(serviceLookup('Owner', 'test_template', fixture.actor.TargetEast!, null)).rejects.toMatchObject({ code: '42501' })
  })

  it.each(['Owner', 'Admin', 'Coordinator'])('refuses inactive and deactivated explicit recipients even for %s', async label => {
    for (const recipient of ['Inactive', 'Deactivated']) {
      await expect(serviceLookup(label, 'test_template', fixture.actor[recipient]!, null)).rejects.toMatchObject({ code: '42501' })
    }
  })

  it.each(['Warehouse', 'Deactivated'])('refuses %s even for a same-branch booking', async label => {
    await expect(serviceLookup(label, 'pickup_reminder', null, fixture.booking.east!.id)).rejects.toMatchObject({ code: '42501' })
  })

  it.each(['anon', 'authenticated'] as const)('denies direct %s calls to both payload functions', async role => {
    await asRole(role, async () => {
      await expect(db.query(scopeRpc, [fixture.actor.Owner, 'pickup_reminder', null, fixture.booking.east!.id])).rejects.toMatchObject({ code: '42501' })
      await expect(db.query('select public.build_email_payload($1,$2,$3)', ['pickup_reminder', null, fixture.booking.east!.id])).rejects.toMatchObject({ code: '42501' })
    })
  })
})
