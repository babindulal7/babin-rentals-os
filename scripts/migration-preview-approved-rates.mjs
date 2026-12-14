#!/usr/bin/env node
/**
 * DS-02 — Read-only migration preview with owner-approved rates.
 *
 * Queries the PGlite database directly and applies the approved rate dispositions
 * from scripts/lib/booqable-report.mjs using the canonical approvedRateDisposition
 * validator (exact externalId + name + sourceRate + osRate + uniqueness).
 *
 * This is a SYNTHETIC preview — no live import, no hosted database write.
 * The real Booqable export directory is not in this checkout.
 */

import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { APPROVED_RATE_DECISIONS, approvedRateDisposition } from '../scripts/lib/booqable-report.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const MIGRATIONS = join(ROOT, 'supabase', 'migrations')

// ─────────────────────────────────────────────────────────────────────────────
// The 4 owner-approved rate decisions (exact integer-paisa values from §2.4)
// These must match exactly for the canonical validator to approve them.
// ─────────────────────────────────────────────────────────────────────────────

const APPROVED_PRODUCTS = [
  {
    externalId: 'a3ae6748-df8a-410d-8e88-68bba61a57e2',
    name: 'Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL)',
    booqableRateNpr: 5000,   // sourceRate in approved decisions
    osRateNpr: 10000,        // osRate in approved decisions
    trackingMode: 'Quantity',
  },
  {
    externalId: 'e5e6965a-62f4-4c25-b1c5-659d323a6315',
    name: 'BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL)',
    booqableRateNpr: 7000,
    osRateNpr: 14000,
    trackingMode: 'Quantity',
  },
  {
    externalId: '98d29739-5bfe-4f29-bc49-8e4171a27a13',
    name: 'Meike Full Frame lens set (PL Mount)',
    booqableRateNpr: 4000,
    osRateNpr: 7500,
    trackingMode: 'Quantity',
  },
  {
    externalId: '91c58088-cd67-49f8-998c-8625d9d0e2ee',
    name: 'NiSi ATHENA PRIME Cinema Lens Series',
    booqableRateNpr: 5000,
    osRateNpr: 9000,
    trackingMode: 'Quantity',
  },
]

// Additional synthetic products to show "new" status (no rate decision)
const SYNTHETIC_NEW_PRODUCTS = [
  {
    externalId: 'bq-prod-new-001',
    name: 'Sony FX6 Cinema Camera',
    booqableRateNpr: 15000,
    trackingMode: 'Quantity',
  },
  {
    externalId: 'bq-prod-new-002',
    name: 'RED V-Raptor 8K',
    booqableRateNpr: 25000,
    trackingMode: 'Quantity',
  },
]

const SYNTHETIC_SOURCE_CLIENTS = [
  {
    externalId: 'bq-client-001',
    name: 'Client One Productions',
    phone: '+9779800000001',
    email: 'client1@productions.test',
  },
  {
    externalId: 'bq-client-002',
    name: 'Client Two Films',
    phone: '+9779800000002',
    email: 'client2@films.test',
  },
]

const SYNTHETIC_SOURCE_BUNDLES = [
  {
    externalId: 'bq-bundle-001',
    name: 'Sony FX6 Kit',
  },
]

// ─────────────────────────────────────────────────────────────────────────────
// Build the full synthetic source product list (approved + new)
// ─────────────────────────────────────────────────────────────────────────────

const syntheticSourceProducts = [...APPROVED_PRODUCTS, ...SYNTHETIC_NEW_PRODUCTS]

// ─────────────────────────────────────────────────────────────────────────────
// Seed the OS database with the 4 approved products at their OS rates,
// plus external_refs mapping, so reconciliation finds them as "updated"
// ─────────────────────────────────────────────────────────────────────────────

async function seedApprovedProducts(db) {
  const category = await db.query(`
    SELECT id FROM public.inventory_categories ORDER BY name LIMIT 1
  `)
  const categoryId = category.rows[0]?.id
  if (!categoryId) throw new Error('No inventory_categories found in seed')

  const branch = await db.query(`
    SELECT id FROM public.branches ORDER BY is_headquarters DESC, created_at LIMIT 1
  `)
  const branchId = branch.rows[0]?.id
  if (!branchId) throw new Error('No branches found in seed')

  const owner = await db.query(`
    SELECT id FROM public.users WHERE primary_role = 'Owner' LIMIT 1
  `)
  const ownerId = owner.rows[0]?.id
  if (!ownerId) throw new Error('No Owner user found in seed')

  for (const p of APPROVED_PRODUCTS) {
    // Insert product at the OS rate (the rate currently in the system)
    const productId = crypto.randomUUID()
    // asset_code must match ^EQ[0-9]{6}$ — use a deterministic 6-digit hash
    const assetCode = 'EQ' + p.externalId.replace(/[^0-9]/g, '').slice(0, 6).padEnd(6, '0')
    await db.query(`
      INSERT INTO public.products (id, client_uuid, asset_code, name, category_id, brand,
        tracking_mode, status, total_quantity, daily_rate, created_by, updated_by)
      VALUES ($1, gen_random_uuid(), $2, $3, $4, 'Approved Preview', $5, 'Active', 1, $6, $7, $7)
    `, [productId, assetCode, p.name, categoryId, p.trackingMode, p.osRateNpr, ownerId])

    // Insert external_refs mapping
    await db.query(`
      INSERT INTO public.external_refs (provider, entity, external_id, local_id)
      VALUES ('booqable', 'product', $1, $2)
      ON CONFLICT (provider, entity, external_id) DO NOTHING
    `, [p.externalId, productId])
  }

  console.log(`Seeded ${APPROVED_PRODUCTS.length} approved products with external_refs at OS rates.`)
}

// ─────────────────────────────────────────────────────────────────────────────
// Build synthetic OS records from the seeded PGlite database
// ─────────────────────────────────────────────────────────────────────────────

async function buildOsRecords(db) {
  const records = { products: [], clients: [], holds: [] }

  // Products with external_refs mapping
  const productsResult = await db.query(`
    SELECT p.id, p.asset_code, p.name, p.daily_rate, p.tracking_mode, p.status, p.is_active,
           er.external_id
    FROM public.products p
    LEFT JOIN public.external_refs er ON er.provider = 'booqable' AND er.entity = 'product' AND er.local_id = p.id
    ORDER BY p.name
  `)
  for (const row of productsResult.rows) {
    if (row.external_id) {
      records.products.push({
        externalId: row.external_id,
        localId: row.id,
        name: row.name,
        dailyRatePaisa: Math.round(Number(row.daily_rate) * 100),
        trackingMode: row.tracking_mode,
        status: row.status,
        isActive: row.is_active,
      })
    }
  }

  // Clients with external_refs mapping
  const clientsResult = await db.query(`
    SELECT c.id, c.client_code, c.name, c.phone, c.email, c.status,
           er.external_id
    FROM public.clients c
    LEFT JOIN public.external_refs er ON er.provider = 'booqable' AND er.entity = 'client' AND er.local_id = c.id
    ORDER BY c.name
  `)
  for (const row of clientsResult.rows) {
    if (row.external_id) {
      records.clients.push({
        externalId: row.external_id,
        localId: row.id,
        name: row.name,
        phone: row.phone,
        email: row.email,
        status: row.status,
      })
    }
  }

  // External holds (as proxy for active bookings)
  const holdsResult = await db.query(`
    SELECT eh.id, eh.booqable_order_id, eh.product_id, eh.qty, eh.period, eh.status,
           p.asset_code, p.name
    FROM public.external_holds eh
    JOIN public.products p ON p.id = eh.product_id
    WHERE eh.status = 'active'
  `)
  for (const row of holdsResult.rows) {
    records.holds.push({
      externalId: `hold-${row.booqable_order_id}-${row.asset_code}`,
      productId: row.product_id,
      assetCode: row.asset_code,
      name: row.name,
      qty: row.qty,
      period: row.period,
      status: row.status,
    })
  }

  return records
}

// ─────────────────────────────────────────────────────────────────────────────
// Reconcile products
// ─────────────────────────────────────────────────────────────────────────────

function reconcileProducts(sourceProducts, osProducts) {
  const osIndex = new Map()
  for (const os of osProducts) osIndex.set(os.externalId, os)

  const results = []
  for (const src of sourceProducts) {
    const os = osIndex.get(src.externalId)
    if (!os) {
      results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'new', sourceRate: src.booqableRateNpr, osRate: null })
    } else {
      const osRateNpr = Math.round(os.dailyRatePaisa / 100)
      if (src.booqableRateNpr === osRateNpr) {
        results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'unchanged', sourceRate: src.booqableRateNpr, osRate: osRateNpr })
      } else {
        results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'updated', sourceRate: src.booqableRateNpr, osRate: osRateNpr })
      }
    }
  }

  // OS-only products
  for (const os of osProducts) {
    const src = sourceProducts.find(s => s.externalId === os.externalId)
    if (!src) {
      const osRateNpr = Math.round(os.dailyRatePaisa / 100)
      results.push({ entity: 'product', externalId: os.externalId, name: os.name, status: 'os_only', sourceRate: null, osRate: osRateNpr })
    }
  }

  return results
}

function reconcileClients(sourceClients, osClients) {
  const osIndex = new Map()
  for (const os of osClients) osIndex.set(os.externalId, os)

  const results = []
  for (const src of sourceClients) {
    const os = osIndex.get(src.externalId)
    if (!os) {
      results.push({ entity: 'client', externalId: src.externalId, name: src.name, status: 'new' })
    } else {
      results.push({ entity: 'client', externalId: src.externalId, name: src.name, status: 'unchanged' })
    }
  }

  for (const os of osClients) {
    const src = sourceClients.find(s => s.externalId === os.externalId)
    if (!src) {
      results.push({ entity: 'client', externalId: os.externalId, name: os.name, status: 'os_only' })
    }
  }

  return results
}

function reconcileBundles(sourceBundles, osProducts) {
  const results = []
  for (const src of sourceBundles) {
    results.push({ entity: 'bundle', externalId: src.externalId, name: src.name, status: 'new', note: 'Heuristic: bundle detection by name only' })
  }
  return results
}

// ─────────────────────────────────────────────────────────────────────────────
// Apply approved rate dispositions using the CANONICAL validator
// ─────────────────────────────────────────────────────────────────────────────

function applyApprovedDispositions(productRows) {
  // Build the allRows array that approvedRateDisposition expects for uniqueness check
  const allRows = productRows
    .filter(r => r.entity === 'product')
    .map(r => ({
      externalId: r.externalId,
      name: r.name,
      sourceRate: r.sourceRate,
      osRate: r.osRate,
      variance: Math.abs((r.sourceRate ?? 0) - (r.osRate ?? 0)),
    }))

  return productRows.map(row => {
    if (row.status === 'updated') {
      const disposition = approvedRateDisposition(
        { externalId: row.externalId, name: row.name, sourceRate: row.sourceRate, osRate: row.osRate, variance: Math.abs(row.sourceRate - row.osRate) },
        allRows
      )
      return { ...row, disposition }
    }
    return row
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Print the preview report
// ─────────────────────────────────────────────────────────────────────────────

function printPreview(productRows, clientRows, bundleRows) {
  console.log('\n═══════════════════════════════════════════════════════════════')
  console.log('  READ-ONLY MIGRATION PREVIEW (DS-02)')
  console.log('  Owner-approved rates applied: 14 Dec 2026 (issue #546)')
  console.log('  Using canonical approvedRateDisposition validator')
  console.log('═══════════════════════════════════════════════════════════════\n')

  // Product counts
  const prodCounts = { new: 0, updated: 0, unchanged: 0, os_only: 0 }
  for (const r of productRows) prodCounts[r.status]++

  console.log('PRODUCT RECONCILIATION')
  console.log('──────────────────────')
  console.log(`  New:        ${prodCounts.new}`)
  console.log(`  Updated:    ${prodCounts.updated}`)
  console.log(`  Unchanged:  ${prodCounts.unchanged}`)
  console.log(`  OS-only:    ${prodCounts.os_only}`)
  console.log(`  Total source: ${syntheticSourceProducts.length}`)

  // Client counts
  const clientCounts = { new: 0, unchanged: 0, os_only: 0 }
  for (const r of clientRows) clientCounts[r.status]++

  console.log('\nCLIENT RECONCILIATION')
  console.log('─────────────────────')
  console.log(`  New:       ${clientCounts.new}`)
  console.log(`  Unchanged: ${clientCounts.unchanged}`)
  console.log(`  OS-only:   ${clientCounts.os_only}`)
  console.log(`  Total source: ${SYNTHETIC_SOURCE_CLIENTS.length}`)

  // Bundle counts
  console.log('\nBUNDLE RECONCILIATION (heuristic)')
  console.log('─────────────────────────────────')
  console.log(`  New: ${bundleRows.length}`)

  // Detail rows for updated products
  const updatedProducts = productRows.filter(r => r.status === 'updated')
  if (updatedProducts.length > 0) {
    console.log('\nUPDATED PRODUCTS (rate differences — measured by reconciliation)')
    console.log('───────────────────────────────────────────────────────────────')
    for (const row of updatedProducts) {
      const variance = Math.abs((row.sourceRate ?? 0) - (row.osRate ?? 0))
      console.log(`\n  🔄 ${row.name}`)
      console.log(`     External ID: ${row.externalId}`)
      console.log(`     Booqable: Rs ${(row.sourceRate ?? 0).toLocaleString()}  |  OS: Rs ${(row.osRate ?? 0).toLocaleString()}  |  Variance: Rs ${variance.toLocaleString()}`)
      if (row.disposition) console.log(`     ${row.disposition}`)
    }
  }

  // OS-only products
  const osOnlyProducts = productRows.filter(r => r.status === 'os_only')
  if (osOnlyProducts.length > 0) {
    console.log('\nOS-ONLY PRODUCTS (not in Booqable export)')
    console.log('────────────────────────────────────────')
    for (const row of osOnlyProducts) {
      console.log(`  📦 ${row.name} (External ID: ${row.externalId}) — Rs ${(row.osRate ?? 0).toLocaleString()}`)
    }
  }

  // Historical owner decisions (reference only, separate from measured rows)
  console.log('\n\nHISTORICAL OWNER DECISIONS (issue #546, 14 Dec 2026 — reference)')
  console.log('──────────────────────────────────────────────────────────────────')
  console.log('These are the recorded dispositions for the 4 flagged discrepancies.')
  console.log('They are displayed for reference; the reconciliation above uses the')
  console.log('canonical approvedRateDisposition validator which requires exact match.')
  console.log('')
  for (const d of APPROVED_RATE_DECISIONS) {
    const direction = d.source === 'booqable' ? 'ADOPT BOOQABLE' : 'RETAIN OS'
    console.log(`  ${d.name}`)
    console.log(`    External ID: ${d.externalId}`)
    console.log(`    Booqable: Rs ${d.sourceRate.toLocaleString()}  |  OS: Rs ${d.osRate.toLocaleString()}`)
    console.log(`    Decision: ${direction} → Rs ${d.targetRate.toLocaleString()}`)
    console.log(`    Status: OWNER DECISION RECORDED (preview only; separate application approval required)`)
    console.log('')
  }

  console.log('═══════════════════════════════════════════════════════════════')
  console.log('  END OF PREVIEW — NO WRITES PERFORMED')
  console.log('═══════════════════════════════════════════════════════════════\n')
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  console.log('--- DS-02 Read-Only Migration Preview with Approved Rates ---')

  // Build the OS database in PGlite
  const db = await PGlite.create({ extensions: { pgcrypto, btree_gist } })
  await db.exec(readFileSync(join(ROOT, 'supabase', 'pglite-prelude.sql'), 'utf8'))

  for (const file of readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
  console.log('Migration chain applied.')

  // Seed the 4 approved products at their OS rates with external_refs
  await seedApprovedProducts(db)

  // Build OS records from seeded database
  const osRecords = await buildOsRecords(db)
  console.log(`Seeded OS records indexed: ${osRecords.products.length} products, ${osRecords.clients.length} clients, ${osRecords.holds.length} holds`)

  // Run reconciliation
  const productRows = reconcileProducts(syntheticSourceProducts, osRecords.products)
  const clientRows = reconcileClients(SYNTHETIC_SOURCE_CLIENTS, osRecords.clients)
  const bundleRows = reconcileBundles(SYNTHETIC_SOURCE_BUNDLES, osRecords.products)

  // Verify the 4 approved products were matched as "updated"
  const matchedApproved = productRows.filter(r =>
    r.status === 'updated' &&
    APPROVED_PRODUCTS.some(p => p.externalId === r.externalId)
  )
  if (matchedApproved.length !== APPROVED_PRODUCTS.length) {
    throw new Error(`Expected ${APPROVED_PRODUCTS.length} approved products matched as updated, got ${matchedApproved.length}`)
  }
  console.log(`Verified: all ${APPROVED_PRODUCTS.length} approved products matched as 'updated' with correct rate variance.`)

  // Apply approved dispositions using canonical validator
  const previewProductRows = applyApprovedDispositions(productRows)

  // Verify all 4 got "OWNER DECISION RECORDED"
  const withDecision = previewProductRows.filter(r =>
    r.disposition && r.disposition.startsWith('OWNER DECISION RECORDED')
  )
  if (withDecision.length !== APPROVED_PRODUCTS.length) {
    throw new Error(`Expected ${APPROVED_PRODUCTS.length} OWNER DECISION RECORDED, got ${withDecision.length}`)
  }
  console.log(`Verified: all ${APPROVED_PRODUCTS.length} products received OWNER DECISION RECORDED from canonical validator.`)

  // Print preview
  printPreview(previewProductRows, clientRows, bundleRows)

  await db.close()
}

main().catch(error => {
  console.error('PREVIEW FAILED:', error)
  process.exit(1)
})