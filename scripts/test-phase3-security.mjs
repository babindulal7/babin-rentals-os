#!/usr/bin/env node
/**
 * SEC-F01 (0298), SEC-F03 (0300) & public QR lookup (0302) regression suite on disposable PGlite.
 * Hosted JWT/Storage verification is separately required before production.
 */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
const q = (sql, args = []) => db.query(sql, args)
const one = async (sql, args = []) => (await q(sql, args)).rows[0]

let passed = 0
const failures = []
const check = async (name, fn) => {
  try {
    await fn()
    console.log(`PASS ${name}`)
    passed++
  } catch (err) {
    failures.push(name)
    console.error(`FAIL ${name}: ${err.message}`)
  }
}

const asSession = async (roleName, authUid, jwtRole, fn) => {
  await q('begin')
  try {
    await q(`select set_config('role', $1, true)`, [roleName])
    await q(`select set_config('request.jwt.claim.sub', $1, true)`, [authUid ?? ''])
    await q(`select set_config('request.jwt.claim.role', $1, true)`, [jwtRole ?? ''])
    const res = await fn()
    await q('commit')
    return res
  } catch (err) {
    await q('rollback')
    throw err
  }
}

const expectDenied = async (roleName, authUid, jwtRole, sql, args = []) => {
  await q('begin')
  try {
    await q(`select set_config('role', $1, true)`, [roleName])
    await q(`select set_config('request.jwt.claim.sub', $1, true)`, [authUid ?? ''])
    await q(`select set_config('request.jwt.claim.role', $1, true)`, [jwtRole ?? ''])
    await assert.rejects(q(sql, args), (e) => e.code === '42501')
  } finally {
    await q('rollback')
  }
}

try {
  await db.exec(readFileSync(join(root, 'supabase/pglite-prelude.sql'), 'utf8'))
  for (const file of readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
  }

  const ownerId = (await one(`select id from public.users where primary_role = 'Owner' order by created_at limit 1`))?.id
  assert.ok(ownerId, 'seed must contain an Owner')
  const branchA = (await one(`select id from public.branches order by created_at limit 1`))?.id
  assert.ok(branchA, 'seed must contain branchA')
  const branchB = (await one(
    `insert into public.branches(client_uuid,branch_code,name,address,phone,created_by)
     values(gen_random_uuid(),'BR-PHASE3-SEC','Phase 3 security branch','Local fixture','9800000010',$1) returning id`,
    [ownerId],
  )).id

  const mkUser = async (tag, role, branch) => (await one(
    `insert into public.users(id,client_uuid,employee_code,email,full_name,mobile,primary_role,branch_id,is_active,created_by)
     values(gen_random_uuid(),gen_random_uuid(),$1,$2,$3,'9800000099',$4,$5,true,$6) returning id`,
    [`P3-${tag}`, `p3-${tag.toLowerCase()}@isolated.test`, `Phase3 ${tag}`, role, branch, ownerId],
  )).id

  const mgrAId = await mkUser('MgrA', 'Manager', branchA)
  const coordAId = await mkUser('CoordA', 'Coordinator', branchA)
  const coordBId = await mkUser('CoordB', 'Coordinator', branchB)
  const whAId = await mkUser('WhA', 'Warehouse', branchA)
  const drvAId = await mkUser('DrvA', 'Driver', branchA)
  const clientUserId = await mkUser('Client', 'Client', branchA)

  const clientCode = (await one(`select next_document_number('client') as code`)).code
  const clientId = (await one(
    `insert into public.clients(client_uuid,client_code,name,phone,created_by)
     values(gen_random_uuid(),$1,'Phase3 Sec Client','+9779700000430',$2) returning id`,
    [clientCode, ownerId],
  )).id
  const bookingNo = (await one(`select next_document_number('booking') as no`)).no
  const bookingAId = (await one(
    `insert into public.bookings(client_uuid,booking_no,client_id,branch_id,pickup_at,return_at,delivery_type,stage,created_by,updated_by)
     values(gen_random_uuid(),$1,$2,$3,'2099-12-20T04:00:00Z','2099-12-26T04:00:00Z','Babin Delivery','Booked',$4,$4) returning id`,
    [bookingNo, clientId, branchA, ownerId],
  )).id
  const colDocAId = (await one(
    `insert into public.collateral_documents(client_uuid,booking_id,collateral_type,document_number,held_by,created_by)
     values(gen_random_uuid(),$1,'citizenship_card','1234-5678-6789',$2,$2) returning id`,
    [bookingAId, ownerId],
  )).id

  // ── 0298: Payment security tests ───────────────────────────────────────────
  // The 0298 seed is Off (owner answer, 19 Dec 2026, R-1219.2). These checks are about the hold being on, so turn it On first.
  await q("update public.settings set value = 'true'::jsonb, last_client_uuid = gen_random_uuid() where key = 'paymentHoldEnabled' and scope = 'org'")
  await check('0298: payment_creation_allowed is internal to service_role', async () => {
    const privileges = await one(`
      select
        has_function_privilege('anon', 'public.payment_creation_allowed()', 'EXECUTE') as anon_exec,
        has_function_privilege('authenticated', 'public.payment_creation_allowed()', 'EXECUTE') as auth_exec,
        has_function_privilege('service_role', 'public.payment_creation_allowed()', 'EXECUTE') as service_exec
    `)
    assert.equal(privileges.anon_exec, false)
    assert.equal(privileges.auth_exec, false)
    assert.equal(privileges.service_exec, true)

    await expectDenied('anon', null, 'anon', 'select public.payment_creation_allowed()')
    await expectDenied('authenticated', ownerId, 'authenticated', 'select public.payment_creation_allowed()')

    const service = await asSession('service_role', null, 'service_role', () =>
      one(`select public.payment_creation_allowed() as allowed`),
    )
    assert.equal(service.allowed, true)
  })

  await check('0298: payment hold denies signed-in callers until explicitly false', async () => {
    await q('begin')
    try {
      await q(`update public.settings set value = '"not-a-bool"'::jsonb, last_client_uuid = gen_random_uuid() where key = 'paymentHoldEnabled' and scope = 'org'`)
      await q(`select set_config('request.jwt.claim.role', 'authenticated', true)`)
      assert.equal((await one(`select public.payment_creation_allowed() as allowed`)).allowed, false)
      await q(`update public.settings set value = 'true'::jsonb, last_client_uuid = gen_random_uuid() where key = 'paymentHoldEnabled' and scope = 'org'`)
      assert.equal((await one(`select public.payment_creation_allowed() as allowed`)).allowed, false)
      await q(`select set_config('request.jwt.claim.role', 'service_role', true)`)
      assert.equal((await one(`select public.payment_creation_allowed() as allowed`)).allowed, true)
      await q(`update public.settings set value = 'false'::jsonb, last_client_uuid = gen_random_uuid() where key = 'paymentHoldEnabled' and scope = 'org'`)
      await q(`select set_config('request.jwt.claim.role', 'authenticated', true)`)
      assert.equal((await one(`select public.payment_creation_allowed() as allowed`)).allowed, true)
    } finally {
      await q('rollback')
    }
  })

  await check('0298: payment write RPCs remain unavailable to API roles', async () => {
    const r = await one(`
      select
        has_function_privilege('authenticated', 'public.create_payment_intent(text, uuid, uuid, text)', 'EXECUTE') as auth_intent,
        has_function_privilege('anon', 'public.create_payment_intent(text, uuid, uuid, text)', 'EXECUTE') as anon_intent,
        has_function_privilege('service_role', 'public.create_payment_intent(text, uuid, uuid, text)', 'EXECUTE') as service_intent,
        has_function_privilege('authenticated', 'public.create_booking_payment_link(text, uuid)', 'EXECUTE') as auth_link,
        has_function_privilege('anon', 'public.create_booking_payment_link(text, uuid)', 'EXECUTE') as anon_link,
        has_function_privilege('service_role', 'public.create_booking_payment_link(text, uuid)', 'EXECUTE') as service_link
    `)
    assert.equal(r.auth_intent, false)
    assert.equal(r.anon_intent, false)
    assert.equal(r.service_intent, false)
    assert.equal(r.auth_link, false)
    assert.equal(r.anon_link, false)
    assert.equal(r.service_link, false)
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const userId = role === 'anon' ? null : ownerId
      await expectDenied(
        role,
        userId,
        role,
        'select public.create_payment_intent($1::text, null::uuid, null::uuid, $2::text)',
        [`phase3-denied-${role}`, 'fonepay'],
      )
      await expectDenied(
        role,
        userId,
        role,
        'select public.create_booking_payment_link($1::text, $2::uuid)',
        [`phase3-denied-${role}`, bookingAId],
      )
    }
  })

  await check('0298: a created payment link leaves one money-movement audit record, as 0259 did', async () => {
    await q('begin')
    try {
      await q(
        `insert into public.invoices (client_uuid, invoice_no, booking_id, client_id, branch_id, issue_date, due_date, total_amount, paid_amount, outstanding_amount, status)
         values (gen_random_uuid(), 'INV-P3-LINK', $1, $2, $3, current_date, current_date + 7, 5000, 0, 5000, 'Sent')`,
        [bookingAId, clientId, branchA],
      )
      await q(`select set_config('request.jwt.claim.sub', $1, true)`, [ownerId])
      await q(`select set_config('request.jwt.claim.role', 'service_role', true)`)
      const link = (await one(`select public.create_booking_payment_link($1, $2) as res`, [crypto.randomUUID(), bookingAId])).res
      assert.equal(link.success, true)
      const audits = (await q(
        `select event_class::text, action::text, actor_id, branch_id, new_values from public.audit_events where table_name = 'payment_intents' and record_id = $1`,
        [link.intent_id],
      )).rows
      assert.equal(audits.length, 1, `expected 1 audit record for the new link, found ${audits.length}`)
      assert.equal(audits[0].event_class, 'money movement')
      assert.equal(audits[0].action, 'Create')
      assert.equal(audits[0].actor_id, ownerId)
      assert.equal(audits[0].branch_id, branchA)
      assert.equal(audits[0].new_values.booking_id, bookingAId)
      assert.equal(Number(audits[0].new_values.amount_paisa), 500000)
      assert.ok(!JSON.stringify(audits[0].new_values).includes(link.token), 'the link secret must not reach the audit log')
    } finally {
      await q('rollback')
    }
  })

  // ── 0300: Identity document privacy tests ──────────────────────────────────
  await check('0300: authenticated cannot write document_access_tokens directly or read token_hash', async () => {
    await expectDenied('authenticated', ownerId, 'authenticated', `select token_hash from public.document_access_tokens`)
    await expectDenied(
      'authenticated',
      ownerId,
      'authenticated',
      `insert into public.document_access_tokens (client_uuid, document_type, document_id, token_hash, expires_at, created_by)
       values ('x', 'collateral', $1, 'h', now() + interval '1 hour', $2)`,
      [colDocAId, ownerId],
    )
  })

  await check('0300: Warehouse, Driver, Client, and cross-branch Coordinator denied token creation & verification', async () => {
    for (const uid of [whAId, drvAId, clientUserId, coordBId]) {
      await expectDenied('authenticated', uid, 'authenticated', `select public.create_document_access_token('collateral', $1, 24, 1)`, [colDocAId])
      await expectDenied('authenticated', uid, 'authenticated', `select public.log_collateral_document_access($1)`, [colDocAId])
    }
  })

  await check('0300: Coordinator A masks document_number and enforces single-use max_accesses; Manager A sees unmasked', async () => {
    const created = await asSession('authenticated', coordAId, 'authenticated', async () => {
      const r = await one(`select public.create_document_access_token('collateral', $1, 24, 1) as res`, [colDocAId])
      return r.res
    })
    assert.equal(created.success, true)

    await expectDenied('authenticated', coordBId, 'authenticated', `select public.verify_document_access_token($1)`, [created.token])
    await expectDenied('authenticated', whAId, 'authenticated', `select public.verify_document_access_token($1)`, [created.token])

    // Coordinator A redeems once (masked) then 2nd attempt fails max_accesses_exceeded
    const first = await asSession('authenticated', coordAId, 'authenticated', async () =>
      (await one(`select public.verify_document_access_token($1) as res`, [created.token])).res,
    )
    assert.equal(first.valid, true)
    assert.equal(first.document.document_number_masked, '••••-••••-6789')
    assert.equal(first.accesses_remaining, 0)

    const second = await asSession('authenticated', coordAId, 'authenticated', async () =>
      (await one(`select public.verify_document_access_token($1) as res`, [created.token])).res,
    )
    assert.equal(second.valid, false)
    assert.equal(second.reason, 'max_accesses_exceeded')

    // Manager A creates & redeems (unmasked) then revokes a token
    const mgrTok = await asSession('authenticated', mgrAId, 'authenticated', async () =>
      (await one(`select public.create_document_access_token('collateral', $1, 24, 2) as res`, [colDocAId])).res,
    )
    const mgrView = await asSession('authenticated', mgrAId, 'authenticated', async () =>
      (await one(`select public.verify_document_access_token($1) as res`, [mgrTok.token])).res,
    )
    assert.equal(mgrView.valid, true)
    assert.equal(mgrView.document.document_number_masked, '1234-5678-6789')

    await asSession('authenticated', mgrAId, 'authenticated', () =>
      q(`select public.revoke_document_access_token($1, 'Booking returned and verified')`, [mgrTok.token_id]),
    )
    const afterRevoke = await asSession('authenticated', mgrAId, 'authenticated', async () =>
      (await one(`select public.verify_document_access_token($1) as res`, [mgrTok.token])).res,
    )
    assert.equal(afterRevoke.valid, false)
    assert.equal(afterRevoke.reason, 'revoked')
  })

  await check('0300: direct UPDATE/DELETE on document_access_tokens and direct document_number SELECT denied; expired token rejected', async () => {
    await expectDenied('authenticated', ownerId, 'authenticated', `update public.document_access_tokens set max_accesses = 99`)
    await expectDenied('authenticated', ownerId, 'authenticated', `delete from public.document_access_tokens`)
    await expectDenied('authenticated', whAId, 'authenticated', `select document_number from public.collateral_documents`)

    const expTok = await asSession('authenticated', mgrAId, 'authenticated', async () =>
      (await one(`select public.create_document_access_token('collateral', $1, 1, 1) as res`, [colDocAId])).res,
    )
    await q(`update public.document_access_tokens set expires_at = now() - interval '1 minute' where id = $1`, [expTok.token_id])
    const expRes = await asSession('authenticated', mgrAId, 'authenticated', async () =>
      (await one(`select public.verify_document_access_token($1) as res`, [expTok.token])).res,
    )
    assert.equal(expRes.valid, false)
    assert.equal(expRes.reason, 'expired')
  })

  await check('0298: payment authorization precedes booking state disclosure on nonexistent booking', async () => {
    await expectDenied(
      'postgres',
      whAId,
      'authenticated',
      `select public.create_booking_payment_link($1, '00000000-0000-0000-0000-000000000999'::uuid)`,
      [crypto.randomUUID()],
    )
  })

  // ── 0325 (SEC-0322): collateral_documents row-scope (PERMISSIONS §10) ────────────────
  await check('0325: Floor (Warehouse), Driver, and Client read 0 collateral_documents rows; Coordinator A reads masked; Manager A reads unmasked', async () => {
    for (const uid of [whAId, drvAId, clientUserId, coordBId]) {
      // Review fix 2026-12-19: the base table is refused outright, not silently empty.
      const baseDenied = await asSession('authenticated', uid, 'authenticated', () =>
        one(`select count(*)::int as n from public.collateral_documents where id = $1`, [colDocAId]).then(
          () => null,
          (e) => String(e.message),
        ),
      )
      assert.match(String(baseDenied), /permission denied/i, `base table must be refused for uid ${uid}`)
      const view = await asSession('authenticated', uid, 'authenticated', () =>
        one(`select count(*)::int as n from public.collateral_documents_v where id = $1`, [colDocAId]),
      )
      assert.equal(view.n, 0, `expected 0 view rows for uid ${uid}`)
    }

    const coordRow = await asSession('authenticated', coordAId, 'authenticated', () =>
      one(`select document_number, evidence_file_id from public.collateral_documents_v where id = $1`, [colDocAId]),
    )
    assert.equal(coordRow.document_number, '••••-••••-6789')
    assert.equal(coordRow.evidence_file_id, null)

    const mgrRow = await asSession('authenticated', mgrAId, 'authenticated', () =>
      one(`select document_number from public.collateral_documents_v where id = $1`, [colDocAId]),
    )
    assert.equal(mgrRow.document_number, '1234-5678-6789')
  })

  // ── 0302: public QR lookup ─────────────────────────────────────────────────
  await check('0302 + 0327: a visitor can resolve a public equipment label and gets public facts only', async () => {
    await q('begin')
    try {
      const cat = await one(`select id, name::text as name from public.inventory_categories order by created_at, id limit 1`)
      const product = await one(
        `insert into public.products (client_uuid, asset_code, name, category_id, brand, tracking_mode, total_quantity, daily_rate, thumbnail_url, show_online, created_by)
         values (gen_random_uuid(), public.next_document_number('equipment'), 'Phase3 QR Camera', $1, 'Sony', 'Serialised', 1, 500, 'https://example.test/fx3.jpg', true, $2) returning id, asset_code`,
        [cat.id, ownerId],
      )
      const site = (await one(`select id from public.warehouses order by created_at, id limit 1`)).id
      const unit = await one(
        `insert into public.product_units (client_uuid, product_id, serial_no, asset_tag, branch_id, warehouse_id, created_by)
         values (gen_random_uuid(), $1, 'P3-SECRET-SERIAL', 'P3-QR-01', $2, $3, $4) returning id`,
        [product.id, branchA, site, ownerId],
      )
      await q(`insert into public.qr_tokens (token, entity_type, entity_id) values ('P3UNITTOKEN', 'equipment_unit', $1), ('P3PRODTOKEN', 'equipment_product', $2)`, [unit.id, product.id])
      await q(`select set_config('role', 'anon', true)`)
      // 0327: a unit label shows the product's public code, never the unit's own tag.
      for (const [token, sku] of [['P3UNITTOKEN', product.asset_code], ['P3PRODTOKEN', product.asset_code]]) {
        const r = await one(`select * from public.resolve_public_qr_token($1)`, [token])
        assert.deepEqual(r, {
          status: 'resolved',
          entity_type: token === 'P3UNITTOKEN' ? 'equipment_unit' : 'equipment_product',
          sku: product.asset_code,
          equipment_name: 'Phase3 QR Camera',
          brand: 'Sony',
          category: cat.name,
          public_image_url: 'https://example.test/fx3.jpg',
        })
      }
      // 0327: a product hidden from the online catalogue stays internal.
      await q(`select set_config('role', 'postgres', true)`)
      await q(`update public.products set show_online = false where id = $1`, [product.id])
      await q(`select set_config('role', 'anon', true)`)
      for (const token of ['P3UNITTOKEN', 'P3PRODTOKEN']) {
        const r = await one(`select status, sku, equipment_name from public.resolve_public_qr_token($1)`, [token])
        assert.deepEqual(r, { status: 'internal_only', sku: null, equipment_name: null })
      }
    } finally {
      await q('rollback')
    }
  })

  await check('0302: staff can read the QR register; client accounts and visitors cannot', async () => {
    const listAs = async (uid) => {
      await q(`select set_config('role', 'authenticated', true)`)
      await q(`select set_config('request.jwt.claim.sub', $1, true)`, [uid])
      await q(`select set_config('request.jwt.claim.role', 'authenticated', true)`)
      return (await one(`select count(*)::int as n from public.qr_tokens`)).n
    }
    await q('begin')
    try {
      await q(`insert into public.qr_tokens (token, entity_type, entity_id) values ('P3RACKTOKEN', 'rack', gen_random_uuid())`)
      assert.equal(await listAs(whAId), 1, 'Warehouse staff must be able to read it')
      assert.equal(await listAs(clientUserId), 0, 'a signed-in client must not be able to list QR codes')
    } finally {
      await q('rollback')
    }
    await expectDenied('anon', null, 'anon', `select token from public.qr_tokens`)
  })

  if (failures.length > 0) {
    console.error(`Phase 3 security tests failed: ${failures.join(', ')}`)
    process.exit(1)
  }
  console.log(`Phase 3 security: ${passed} PASS, 0 FAIL (disposable PGlite)`)
} finally {
  await db.close()
}
