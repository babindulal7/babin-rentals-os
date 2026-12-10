import { describe, expect, it } from 'vitest'
import { auditMigration, SOURCE_TABS, migrationDatasetLabel, migrationSourceFileHint } from '../booqableMigration'

const now = Date.parse('2026-12-11T08:00:00Z')
const source = () => ({
  Equipment_Catalog: 'Product ID,Name,SKU,Product Type,Tracking Type,Archived,Base Price NPR (provisional)\np1,Test Camera,CAM,rental,bulk,false,1000',
  Customers_Secure: 'Customer ID,Name,Archived\nc1,Test Client,false',
  Stock_Items: 'Stock Item ID,Product ID,Identifier,Status,Archived\nu1,p1,TEST-1,in_stock,false',
  Orders: 'Order ID,Order #,Status,Starts at (ISO),Stops at (ISO),Customer ID\no1,99,reserved,2026-12-12T00:00:00Z,2026-12-13T00:00:00Z,c1',
  Rental_Plannings: 'Planning ID,Order ID,Item ID,Planning Type,Quantity,Status,Reserved From (ISO),Reserved Till (ISO)\nplan1,o1,p1,order,1,reserved,2026-12-12T00:00:00Z,2026-12-13T00:00:00Z',
  Sync_Status: 'Dataset,Last success (NPT),Rows,Status\nEquipment_Catalog,2026-12-11 12:00:00,1,OK\nCustomers_Secure,2026-12-11 12:00:00,1,OK\nStock_Items,2026-12-11 12:00:00,1,OK\nOrders,2026-12-11 12:00:00,1,OK\nRental_Plannings,2026-12-11 12:00:00,1,OK',
})
const target = () => ({
  asOf: '2026-12-11T07:00:00Z', environment: 'disposable',
  products: [{id:'os-p', name:'Test Camera', asset_code:'CAM', daily_rate:'1000.00', tracking_mode:'Quantity'}],
  clients: [{id:'os-c', name:'Test Client'}], bundles: [],
  units: [{id:'os-u', product_id:'os-p', serial_no:'TEST-1', asset_tag:'', barcode:''}],
  bookings: [{id:'os-b', booking_no:'99'}],
  refs: [{provider:'booqable', entity:'product', external_id:'p1', local_id:'os-p'}],
  holds: [{id:'hold1', booqable_order_id:'o1', product_id:'os-p', asset_id:'', qty:'1', start:'2026-12-12T00:00:00Z', end:'2026-12-13T00:00:00Z', status:'active'}],
})
describe('read-only Booqable migration preview', () => {
  it('keeps the original provider file contract but displays client terminology', () => {
    expect(SOURCE_TABS).toEqual(['Equipment_Catalog', 'Customers_Secure', 'Stock_Items', 'Orders', 'Rental_Plannings', 'Sync_Status'])
    expect(migrationDatasetLabel('Customers_Secure')).toBe('Clients')
    expect(migrationSourceFileHint('Customers_Secure')).toBe('Clients (secure export; keep original filename)')
    expect(SOURCE_TABS.map(migrationSourceFileHint).join(' ')).not.toMatch(/customer/i)
    expect(migrationSourceFileHint('Equipment_Catalog')).toBe('Equipment_Catalog.csv')
    expect(migrationDatasetLabel('Rental_Plannings')).toBe('Rental Plannings')
    expect(auditMigration(source(), JSON.stringify(target()), now).counts.Customers_Secure).toBe(1)
  })
  it('distinguishes verified mapping from candidates and an exact hold', () => {
    const report = auditMigration(source(), JSON.stringify(target()), now)
    expect(report.matching.Equipment_Catalog?.mapped).toBe(1)
    expect(report.matching.Customers_Secure?.candidate).toBe(1)
    expect(report.activeOrders).toBe(1)
    expect(report.exactHoldMatches).toBe(1)
    expect(report.exceptions.some(e => e.severity === 'blocker')).toBe(false)
  })
  it('never treats name candidates as verified product holds', () => {
    const t = target(); t.refs = []
    const r = auditMigration(source(), JSON.stringify(t), now)
    expect(r.exactHoldMatches).toBe(0)
    expect(r.exceptions.some(e => e.code === 'ACTIVE_PLAN_INVALID')).toBe(true)
  })
  it('flags stale or mismatched source counts and missing plans', () => {
    const s = source()
    s.Rental_Plannings = s.Rental_Plannings.split('\n')[0]!
    s.Sync_Status = s.Sync_Status.replaceAll('2026-12-11', '2026-10-13')
    const r = auditMigration(s, JSON.stringify(target()), now)
    expect(r.exceptions.filter(e => e.code === 'SOURCE_FRESHNESS')).toHaveLength(5)
    expect(r.exceptions.some(e => e.code === 'MISSING_ACTIVE_PLANNING')).toBe(true)
  })
  it('refuses to certify physical serial assignment', () => {
    const t = target(); t.products[0]!.tracking_mode = 'Serialised'
    const r = auditMigration(source(), JSON.stringify(t), now)
    expect(r.exactHoldMatches).toBe(0)
    expect(r.exceptions.some(e => e.code === 'SERIAL_ASSIGNMENT_UNVERIFIED')).toBe(true)
  })
  it('flags conflicting identity and missing hold', () => {
    const t = target(); t.refs = []; t.holds = []
    t.products.push({id:'os-p2',name:'Test Camera',asset_code:'OTHER',daily_rate:'1000',tracking_mode:'Quantity'})
    const r = auditMigration(source(), JSON.stringify(t), now)
    expect(r.matching.Equipment_Catalog?.ambiguous).toBe(1)
    expect(r.exactHoldMatches).toBe(0)
  })
  it('rejects invalid CSV and target shape', () => {
    const s = source(); s.Orders = 'Order ID\nx'
    expect(() => auditMigration(s, JSON.stringify(target()), now)).toThrow('Invalid or incomplete CSV')
    expect(() => auditMigration(source(), '{}', now)).toThrow('Invalid OS snapshot')
  })
  it('does not accept a mismatched quantity or reuse the same hold', () => {
    const t = target(); t.holds[0]!.qty = '2'
    expect(auditMigration(source(), JSON.stringify(t), now).exactHoldMatches).toBe(0)
    const s = source(); s.Rental_Plannings += '\nplan2,o1,p1,order,1,reserved,2026-12-12T00:00:00Z,2026-12-13T00:00:00Z'
    const r = auditMigration(s, JSON.stringify(target()), now)
    expect(r.exactHoldMatches).toBe(1)
    expect(r.exceptions.some(e => e.code === 'HOLD_NOT_VERIFIED')).toBe(true)
  })
  it('flags price differences without changing source or target', () => {
    const s = source(), t = target(); t.products[0]!.daily_rate = '1500.00'
    const before = JSON.stringify(t)
    const r = auditMigration(s, before, now)
    expect(r.exceptions.some(e => e.code === 'PRICE_DIFFERENCE')).toBe(true)
    expect(JSON.stringify(t)).toBe(before)
  })
})
