/**
 * RULING 2026-12-12 R-1212.10 (S-1b, Babin picked 10A): the branch directory closes to every
 * role the PERMISSIONS §3 grid marks ✕, and Warehouse management gets its own menu item so
 * those roles keep it. Pins the two halves: the route renders the page (no redirect back into
 * Settings, where these roles no longer have a Branches tab) and Inventory ▸ More links to it.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

describe('Warehouse management has its own menu item (R-1212.10)', () => {
  it('/inventory/warehouses renders the Warehouses page instead of redirecting into Settings', () => {
    const app = read('src/App.tsx')
    expect(app).not.toMatch(/path="\/inventory\/warehouses"\s+element=\{<Navigate/)
    const route = app.slice(app.indexOf('path="/inventory/warehouses"'), app.indexOf('path="/inventory/warehouses"') + 400)
    expect(route).toContain('<Warehouses />')
  })

  it('Inventory ▸ More carries a Warehouses item that opens /inventory/warehouses', () => {
    const inv = read('src/modules/inventory/Inventory.tsx')
    expect(inv).toMatch(/label: 'Warehouses',\s+icon: 'box' as const,\s+onClick: \(\) => navigate\('\/inventory\/warehouses'\)/)
  })
})
