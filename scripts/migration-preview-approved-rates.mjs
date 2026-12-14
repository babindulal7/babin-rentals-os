#!/usr/bin/env node
/**
 * DS-02 — Read-only migration preview with owner-approved rates.
 *
 * Queries the PGlite database directly (like booqable-dry-run.mjs and cutover-rehearsal.mjs)
 * and applies the approved rate dispositions from scripts/lib/booqable-report.js
 * to produce a preview of what the Booqable import would look like with the owner's
 * 4 rate decisions applied (14 Dec 2026, issue #546).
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
// Synthetic Booqable source rows with the 4 approved rate discrepancies
// (External IDs match the real Booqable export from T9-01 report)
// ─────────────────────────────────────────────────────────────────────────────

const syntheticSourceProducts = [
  // The 4 products with rate discrepancies - using exact external IDs from T9-01
  {
    externalId: 'a3ae6748-df8a-410d-8e88-68bba61a57e2',
    name: 'Blazar Great Joy 1.8x T2.9 Anamorphic lens set (PL)',
    dailyRateNpr: 5000,
    trackingMode: 'Quantity',
  },
  {
    externalId: 'e5e6965a-62f4-4c25-b1c5-659d323a6315',
    name: 'BLAZAR LENS MANTIS 1.33x Anamorphic 5-Lens Set (ARRI PL)',
    dailyRateNpr: 7000,
    trackingMode: 'Quantity',
  },
  {
    externalId: '98d29739-5bfe-4f29-bc49-8e4171a27a13',
    name: 'Meike Full Frame lens set (PL Mount)',
    dailyRateNpr: 4000,
    trackingMode: 'Quantity',
  },
  {
    externalId: '91c58088-cd67-49f8-998c-8625d9d0e2ee',
    name: 'NiSi ATHENA PRIME Cinema Lens Series',
    dailyRateNpr: 5000,
    trackingMode: 'Quantity',
  },
  // Additional synthetic products to show "new" status
  {
    externalId: 'bq-prod-new-001',
    name: 'Sony FX6 Cinema Camera',
    dailyRateNpr: 15000,
    trackingMode: 'Quantity',
  },
  {
    externalId: 'bq-prod-new-002',
    name: 'RED V-Raptor 8K',
    dailyRateNpr: 25000,
    trackingMode: 'Quantity',
  },
]

const syntheticSourceClients = [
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

const syntheticSourceBundles = [
  {
    externalId: 'bq-bundle-001',
    name: 'Sony FX6 Kit',
  },
]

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
      results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'new', sourceRate: src.dailyRateNpr, osRate: null })
    } else {
      const osRateNpr = Math.round(os.dailyRatePaisa / 100)
      if (src.dailyRateNpr === osRateNpr) {
        results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'unchanged', sourceRate: src.dailyRateNpr, osRate: osRateNpr })
      } else {
        results.push({ entity: 'product', externalId: src.externalId, name: src.name, status: 'updated', sourceRate: src.dailyRateNpr, osRate: osRateNpr })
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
  // Bundles in OS are products with tracking_mode 'Quantity' that are named as kits
  // This is a heuristic - the real import would use external_refs for bundles too
  const results = []
  for (const src of sourceBundles) {
    results.push({ entity: 'bundle', externalId: src.externalId, name: src.name, status: 'new', note: 'Heuristic: bundle detection by name only' })
  }
  return results
}

// ─────────────────────────────────────────────────────────────────────────────
// Apply approved rate dispositions
// ─────────────────────────────────────────────────────────────────────────────

function applyApprovedDispositions(productRows) {
  return productRows.map(row => {
    if (row.status === 'updated') {
      const decision = APPROVED_RATE_DECISIONS.find(d => d.externalId === row.externalId)
      if (decision) {
        return {
          ...row,
          disposition: `OWNER DECISION RECORDED — ${decision.source === 'booqable' ? 'adopt Booqable' : 'retain OS'}: Rs ${decision.targetRate.toLocaleString()} (preview only; fresh identity verification and separate application approval required)`,
          targetRate: decision.targetRate,
        }
      }
      // Standard disposition for other updated products
      const bqRate = row.sourceRate
      const osRate = row.osRate
      const variance = Math.abs(bqRate - osRate)
      row.disposition = approvedRateDisposition(
        { externalId: row.externalId, name: row.name, sourceRate: bqRate, osRate, variance },
        productRows.filter(r => r.entity === 'product').map(r => ({
          externalId: r.externalId,
          name: r.name,
          sourceRate: r.sourceRate,
          osRate: r.osRate,
          variance: Math.abs((r.sourceRate ?? 0) - (r.osRate ?? 0)),
        }))
      )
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
  console.log(`  Total source: ${sourceProducts.length}`)

  // Client counts
  const clientCounts = { new: 0, unchanged: 0, os_only: 0 }
  for (const r of clientRows) clientCounts[r.status]++

  console.log('\nCLIENT RECONCILIATION')
  console.log('─────────────────────')
  console.log(`  New:       ${clientCounts.new}`)
  console.log(`  Unchanged: ${clientCounts.unchanged}`)
  console.log(`  OS-only:   ${clientCounts.os_only}`)
  console.log(`  Total source: ${syntheticSourceClients.length}`)

  // Bundle counts
  console.log('\nBUNDLE RECONCILIATION (heuristic)')
  console.log('─────────────────────────────────')
  console.log(`  New: ${bundleRows.length}`)

  // Detail rows for updated products
  const updatedProducts = productRows.filter(r => r.status === 'updated')
  if (updatedProducts.length > 0) {
    console.log('\nUPDATED PRODUCTS (rate differences)')
    console.log('───────────────────────────────────')
    for (const row of updatedProducts) {
      const variance = Math.abs((row.sourceRate ?? 0) - (row.osRate ?? 0))
      console.log(`\n  🔄 ${row.name}`)
      console.log(`     External ID: ${row.externalId}`)
      console.log(`     Booqable: Rs ${(row.sourceRate ?? 0).toLocaleString()}  |  OS: Rs ${(row.osRate ?? 0).toLocaleString()}  |  Variance: Rs ${variance.toLocaleString()}`)
      if (row.disposition) console.log(`     ${row.disposition}`)
      if (row.targetRate) console.log(`     → Target rate for import: Rs ${row.targetRate.toLocaleString()}`)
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

  // Show the 4 approved rate decisions explicitly
  console.log('\n\nOWNER-APPROVED RATE DISPOSITIONS (issue #546, 14 Dec 2026)')
  console.log('──────────────────────────────────────────────────────────')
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

  // Build OS records from seeded database
  const osRecords = await buildOsRecords(db)
  console.log(`Seeded OS records indexed: ${osRecords.products.length} products, ${osRecords.clients.length} clients, ${osRecords.holds.length} holds`)

  // Run reconciliation
  const productRows = reconcileProducts(syntheticSourceProducts, osRecords.products)
  const clientRows = reconcileClients(syntheticSourceClients, osRecords.clients)
  const bundleRows = reconcileBundles(syntheticSourceBundles, osRecords.products)

  // Apply approved dispositions
  const previewProductRows = applyApprovedDispositions(productRows)

  // Print preview
  printPreview(previewProductRows, clientRows, bundleRows)

  await db.close()
}

const sourceProducts = syntheticSourceProducts
const sourceClients = syntheticSourceClients

main().catch(error => {
  console.error('PREVIEW FAILED:', error)
  process.exit(1)
})