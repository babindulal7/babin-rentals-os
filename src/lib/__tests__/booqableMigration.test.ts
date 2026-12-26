import { describe, expect, it } from 'vitest'
import { auditMigration, ORDER_MONEY_NOT_COMPARED, SOURCE_TABS, migrationDatasetLabel, migrationSourceFileHint } from '../booqableMigration'
import systemSource from '../../modules/settings/sections/System.tsx?raw'
import sharedSource from '../../modules/settings/sections/shared.tsx?raw'
import workspaceSource from '../../modules/settings/sections/BooqableMigrationControl.tsx?raw'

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
  it('O-109: the screen always says that order money was not compared, field by field', () => {
    for (const field of ['item lines', 'discount', 'taxable amount', 'tax', 'grand total', 'paid', 'due', 'deposit']) expect(ORDER_MONEY_NOT_COMPARED).toContain(field)
    expect(workspaceSource).toContain('Order money: not verified.</strong> {ORDER_MONEY_NOT_COMPARED}')
  })
  it('BOOQABLE-7: reads the entity name the product import writes, so an imported product is mapped, not invalid', () => {
    const t = target(); t.refs[0]!.entity = 'products'
    const r = auditMigration(source(), JSON.stringify(t), now)
    expect(r.exceptions.some(e => e.code === 'INVALID_MAPPING')).toBe(false)
    expect(r.matching.Equipment_Catalog?.mapped).toBe(1)
    expect(r.exactHoldMatches).toBe(1)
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
  it('blocks missing or whitespace-only order status rather than silently certifying holds', () => {
    for (const status of ['', '   ']) {
      const s = source(), t = target()
      s.Orders = s.Orders.replace(',reserved,', ',' + status + ',')
      t.holds = []
      const r = auditMigration(s, JSON.stringify(t), now)
      expect(r.exactHoldMatches).toBe(0)
      expect(r.exceptions).toContainEqual(expect.objectContaining({ severity: 'blocker', code: 'ORDER_STATUS_MISSING', row: '2' }))
    }
  })
  it('fails closed for unrecognized or noncanonical order statuses', () => {
    for (const status of ['unknown', 'Reserved', ' reserved ']) {
      const s = source(), t = target()
      s.Orders = s.Orders.replace(',reserved,', ',' + status + ',')
      t.holds = []
      const r = auditMigration(s, JSON.stringify(t), now)
      expect(r.exactHoldMatches).toBe(0)
      expect(r.exceptions).toContainEqual(expect.objectContaining({ severity: 'blocker', code: 'ORDER_STATUS_UNRECOGNIZED' }))
    }
  })
  it('accepts Booqable draft names concept and new as orders that hold no stock', () => {
    for (const status of ['concept', 'new']) {
      const s = source(), t = target()
      s.Orders = s.Orders.replace(',reserved,', ',' + status + ',')
      s.Rental_Plannings = s.Rental_Plannings.replace(',reserved,', ',' + status + ',')
      t.holds = []
      const r = auditMigration(s, JSON.stringify(t), now)
      expect(r.activeOrders).toBe(0)
      expect(r.exceptions.filter(e => e.severity === 'blocker')).toHaveLength(0)
    }
  })
  it('counts past orders and archived rows instead of listing each one for review', () => {
    const s = source(), t = target()
    s.Orders += '\no2,B-715,stopped,2025-01-01T00:00:00Z,2025-01-02T00:00:00Z,c9\no3,B-716,canceled,2025-02-01T00:00:00Z,2025-02-02T00:00:00Z,c9'
    s.Customers_Secure += '\nc9,Old Client,true'
    s.Equipment_Catalog += '\np9,Old Lens,OLD,rental,bulk,true,500\np8,Gaffer Tape,TAPE,consumable,bulk,false,200'
    s.Sync_Status = s.Sync_Status.replace('Equipment_Catalog,2026-12-11 12:00:00,1', 'Equipment_Catalog,2026-12-11 12:00:00,3')
      .replace('Customers_Secure,2026-12-11 12:00:00,1', 'Customers_Secure,2026-12-11 12:00:00,2')
      .replace('Orders,2026-12-11 12:00:00,1', 'Orders,2026-12-11 12:00:00,3')
    const r = auditMigration(s, JSON.stringify(t), now)
    expect(r.counts['Past orders (not compared)']).toBe(2)
    expect(r.counts['Archived clients (not compared)']).toBe(1)
    expect(r.counts['Archived products (not compared)']).toBe(1)
    expect(r.counts['Consumable or service products (not compared)']).toBe(1)
    expect(r.matching.Orders).toEqual({ mapped: 0, candidate: 1, ambiguous: 0, unmatched: 0 })
    expect(r.matching.Customers_Secure?.unmatched).toBe(0)
    expect(r.exceptions.filter(e => e.dataset === 'Orders' && e.severity === 'review')).toHaveLength(1)
    expect(r.exceptions.filter(e => e.code === 'OTHER_PRODUCT_TYPES')).toHaveLength(1)
    expect(r.exceptions.filter(e => e.severity === 'blocker')).toHaveLength(0)
  })
  it('still blocks a duplicate source ID when one copy is archived or past', () => {
    const s = source()
    s.Orders += '\no1,B-1,stopped,2025-01-01T00:00:00Z,2025-01-02T00:00:00Z,c1'
    const r = auditMigration(s, JSON.stringify(target()), now)
    expect(r.exceptions).toContainEqual(expect.objectContaining({ severity: 'blocker', code: 'SOURCE_DUPLICATE_ID', dataset: 'Orders' }))
  })
  it('blocks active planning under a non-active order without flagging consistent closed orders', () => {
    const s = source(), t = target()
    s.Orders = s.Orders.replace(',reserved,', ',stopped,')
    t.holds = []
    expect(auditMigration(s, JSON.stringify(t), now).exceptions).toContainEqual(expect.objectContaining({ severity: 'blocker', code: 'ORDER_PLANNING_STATUS_CONFLICT' }))
    s.Rental_Plannings = s.Rental_Plannings.replace(',reserved,', ',stopped,')
    expect(auditMigration(s, JSON.stringify(t), now).exceptions.filter(e => e.severity === 'blocker')).toHaveLength(0)
  })
  it('requires both source bulk and target quantity tracking before counting holds', () => {
    for (const type of ['serialized', 'individual', 'unknown', '']) {
      const s = source()
      s.Equipment_Catalog = s.Equipment_Catalog.replace(',bulk,', ',' + type + ',')
      const r = auditMigration(s, JSON.stringify(target()), now)
      expect(r.exactHoldMatches).toBe(0)
      expect(r.exceptions).toContainEqual(expect.objectContaining({ severity: 'blocker', code: 'SERIAL_ASSIGNMENT_UNVERIFIED' }))
    }
  })
  it('reports source and local candidate identities without auto-approval', () => {
    const t = target()
    t.clients.push({id:'os-c2', name:'Test Client'})
    const r = auditMigration(source(), JSON.stringify(t), now)
    const ambiguous = r.exceptions.find(e => e.code === 'AMBIGUOUS_MATCH' && e.dataset === 'Customers_Secure')
    expect(ambiguous?.detail).toContain('"c1"')
    expect(ambiguous?.detail).toContain('"os-c"')
    expect(ambiguous?.detail).toContain('"os-c2"')
    const unit = r.exceptions.find(e => e.code === 'CANDIDATE_ONLY' && e.dataset === 'Stock_Items')
    expect(unit?.detail).toContain('"u1"')
    expect(unit?.detail).toContain('"os-u"')
  })
  it('bounds ambiguous diagnostic lists and deduplicates repeated unit aliases', () => {
    const t = target()
    t.units[0]!.asset_tag = ' test-1 '
    t.units[0]!.barcode = 'TEST-1'
    for (let i = 0; i < 30; i++) t.clients.push({id:'extra-' + i, name:'Test Client'})
    const r = auditMigration(source(), JSON.stringify(t), now)
    expect(r.matching.Stock_Items?.candidate).toBe(1)
    const e = r.exceptions.find(e => e.dataset === 'Customers_Secure' && e.code === 'AMBIGUOUS_MATCH')
    expect(e?.detail).toContain('additional candidates omitted')
    expect(e?.detail).not.toContain('"extra-29"')
  })
  it('matches indexed units, booking numbers and distinct quantity holds for a large synthetic export', () => {
    const s = source(), t = target(), count = 3000
    const units: string[] = [], orders: string[] = [], plans: string[] = []
    t.units = []; t.bookings = []; t.holds = []
    for (let i = 0; i < count; i++) {
      const id = String(i)
      units.push('u' + id + ',p1,T-' + id + ',in_stock,false')
      orders.push('o' + id + ',B-' + id + ',reserved,2026-12-12T00:00:00Z,2026-12-13T00:00:00Z,c1')
      plans.push('plan' + id + ',o' + id + ',p1,order,1,reserved,2026-12-12T00:00:00Z,2026-12-13T00:00:00Z')
      t.units.push({id:'unit-' + id,product_id:'os-p',serial_no:'T-' + id,asset_tag:'',barcode:''})
      t.bookings.push({id:'booking-' + id,booking_no:'B-' + id})
      t.holds.push({id:'hold-' + id,booqable_order_id:'o' + id,product_id:'os-p',asset_id:'',qty:'1',start:'2026-12-12T00:00:00Z',end:'2026-12-13T00:00:00Z',status:'active'})
    }
    s.Stock_Items = [s.Stock_Items.split('\n')[0], ...units].join('\n')
    s.Orders = [s.Orders.split('\n')[0], ...orders].join('\n')
    s.Rental_Plannings = [s.Rental_Plannings.split('\n')[0], ...plans].join('\n')
    s.Sync_Status = s.Sync_Status.replace(/(Stock_Items|Orders|Rental_Plannings),2026-12-11 12:00:00,1,OK/g, '$1,2026-12-11 12:00:00,' + count + ',OK')
    const r = auditMigration(s, JSON.stringify(t), now)
    expect(r.matching.Stock_Items?.candidate).toBe(count)
    expect(r.matching.Orders?.candidate).toBe(count)
    expect(r.activeOrders).toBe(count)
    expect(r.exactHoldMatches).toBe(count)
    expect(r.exceptions.filter(e => e.severity === 'blocker')).toHaveLength(0)
  })
  it('keeps the migration workspace stacked, shrinkable and cancellable', () => {
    expect(systemSource).toContain('custom: <BooqableMigrationControl />, customFullWidth: true')
    expect(sharedSource).toContain("f.customFullWidth ? <div style={{ flex: '1 1 100%', minWidth: 0, maxWidth: '100%' }}")
    expect(workspaceSource).toContain("gridTemplateColumns: 'minmax(0, 1fr)'")
    expect(workspaceSource).toContain('new Worker(new URL(')
    expect(workspaceSource).toContain('workerRef.current?.terminate()')
    expect(workspaceSource).toContain('if (request !== version.current) return')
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
