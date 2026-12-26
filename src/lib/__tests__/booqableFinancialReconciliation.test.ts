import { describe, expect, it } from 'vitest'
import {
  booqableLedgerOrder,
  parseExportedRupees,
  reconcileBooqableFinancials,
  type LedgerLine,
  type LedgerOrder,
  type OrderField,
} from '../booqableFinancialReconciliation'

const line = (over: Partial<LedgerLine> = {}): LedgerLine => ({ itemId: 'item-1', qty: 2, unitPrice: 50_000, lineTotal: 100_000, ...over })
const amounts = { subtotal: 100_000, discount: 10_000, taxable: 90_000, tax: 11_700, grandTotal: 101_700, paid: 50_000, due: 51_700, deposit: 500_000 }
const order = (over: Partial<LedgerOrder> = {}, money: Partial<LedgerOrder['amounts']> = {}): LedgerOrder => ({
  booqableId: 'bq-1', number: '101', cancelled: false, currency: 'NPR', lines: [line()], ...over, amounts: { ...amounts, ...money },
})
const run = (a: LedgerOrder[], b: LedgerOrder[]) => reconcileBooqableFinancials(a, b)

describe('Booqable and OS order money (O-109)', () => {
  it('is VERIFIED only when every order, line and field is equal', () => {
    const r = run([order()], [order()])
    expect(r.verdict).toBe('VERIFIED')
    expect(r.orders[0]).toMatchObject({ result: 'same', differences: [], notCompared: [] })
  })

  it.each([
    ['subtotal', 'subtotal'], ['discount', 'discount'], ['taxable', 'taxable amount'], ['tax', 'tax'],
    ['grandTotal', 'grand total'], ['paid', 'paid'], ['due', 'due'], ['deposit', 'deposit'],
  ] as Array<[OrderField, string]>)('accepts a one-paisa difference in %s within BRG-05 tolerance while recording toleranceDifferences', (field, label) => {
    const r = run([order()], [order({}, { [field]: amounts[field] + 1 })])
    expect(r.verdict).toBe('VERIFIED')
    expect(r.orders[0]!.differences).toEqual([])
    expect(r.orders[0]!.toleranceDifferences).toEqual([{ field: label, booqable: amounts[field], os: amounts[field] + 1, deltaPaisa: 1 }])
  })

  it.each(Object.keys(amounts) as OrderField[])('never verifies when %s is missing or unreadable on either side', (field) => {
    for (const bad of [null, 'unreadable'] as const) {
      for (const r of [run([order({}, { [field]: bad })], [order()]), run([order()], [order({}, { [field]: bad })]), run([order({}, { [field]: bad })], [order({}, { [field]: bad })])]) {
        expect(r.verdict).toBe('NOT VERIFIED')
        expect(r.orders[0]!.result).toBe('incomplete')
        expect(r.orders[0]!.notCompared).toHaveLength(1)
        expect(r.notCompared[0]!.orders).toBe(1)
      }
    }
  })

  it.each([
    [{ unitPrice: 50_002 }, 'item item-1 unit price'],
    [{ lineTotal: 100_002 }, 'item item-1 line total'],
    [{ qty: 3 }, 'item item-1 quantity'],
  ])('reports a line that differs by %j (> 1 paisa BRG-05 limit)', (change, label) => {
    const r = run([order()], [order({ lines: [line(change)] })])
    expect(r.verdict).toBe('NOT VERIFIED')
    expect(r.orders[0]!.differences.map((d) => d.field)).toEqual([label])
  })

  it('reports another item, an extra line, and a repeated item in any order', () => {
    expect(run([order()], [order({ lines: [line({ itemId: 'item-2' })] })]).orders[0]!.differences).toHaveLength(2)
    expect(run([order()], [order({ lines: [line(), line()] })]).orders[0]!.differences).toEqual([{ field: 'item item-1 lines', booqable: '1 lines', os: '2 lines' }])
    const one = line({ qty: 1, lineTotal: 50_000 })
    expect(run([order({ lines: [line(), one] })], [order({ lines: [one, line()] })]).verdict).toBe('VERIFIED')
  })

  it('does not verify lines it cannot see or identify', () => {
    expect(run([order({ lines: null })], [order()]).orders[0]!.notCompared).toEqual(['item lines'])
    expect(run([order({ lines: [line({ itemId: null })] })], [order()]).orders[0]!.notCompared).toContain('line identity')
  })

  it('keeps the deposit out of every other total', () => {
    const r = run([order()], [order({}, { deposit: 0 })])
    expect(r.totals.find((t) => t.field === 'deposit')).toMatchObject({ booqable: 500_000, os: 0 })
    expect(r.totals.find((t) => t.field === 'grandTotal')).toMatchObject({ booqable: 101_700, os: 101_700 })
  })

  it('does not let two differences cancel out in the set totals', () => {
    const second = { booqableId: 'bq-2', number: '102' }
    const r = run([order(), order(second)], [order({}, { grandTotal: 101_800 }), order(second, { grandTotal: 101_600 })])
    expect(r.totals.find((t) => t.field === 'grandTotal')).toMatchObject({ booqable: 203_400, os: 203_400 })
    expect(r.verdict).toBe('NOT VERIFIED')
  })

  it('has no set total for a field one order lacks', () => {
    const r = run([order(), order({ booqableId: 'bq-2', number: '102' }, { tax: null })], [order(), order({ booqableId: 'bq-2', number: '102' })])
    expect(r.totals.find((t) => t.field === 'tax')).toMatchObject({ booqable: null, os: 23_400 })
  })

  it('lists orders held by one system only, and an empty set is not verified', () => {
    expect(run([order()], []).orders[0]!.result).toBe('only-booqable')
    expect(run([], [order()]).orders[0]!.result).toBe('only-os')
    expect(run([order({ number: '' })], [order({ number: '', booqableId: null })]).orders.map((o) => o.result)).toEqual(['only-booqable', 'only-os'])
    expect(run([], []).verdict).toBe('NOT VERIFIED')
  })

  it('does not compare a duplicate order number or ID on either side', () => {
    for (const r of [
      run([order(), order({ booqableId: 'bq-9' })], [order()]),
      run([order()], [order(), order({ booqableId: null, number: '#101' })]),
    ]) {
      expect(r.orders.map((o) => o.result)).toEqual(['duplicate'])
      expect(r.verdict).toBe('NOT VERIFIED')
    }
    expect(run([order(), order({ number: '102' })], [order()]).orders.every((o) => o.result === 'duplicate')).toBe(true)
  })

  it('pairs by Booqable ID, and never trusts an equal number alone', () => {
    expect(run([order()], [order({ number: '900' })]).verdict).toBe('VERIFIED')
    expect(run([order()], [order({ booqableId: null })]).orders[0]!.notCompared).toEqual(['order identity'])
    expect(run([order()], [order({ booqableId: 'bq-other' })]).orders.map((o) => o.result)).toEqual(['only-booqable', 'only-os'])
  })

  it('handles cancelled orders: a one-sided cancellation differs, a shared one compares only the money held', () => {
    expect(run([order({ cancelled: true })], [order()]).orders[0]!.differences).toContainEqual({ field: 'cancelled', booqable: 'cancelled', os: 'not cancelled' })
    // Booqable writes due = -paid on a cancelled order.
    const both = run([order({ cancelled: true }, { due: -50_000 })], [order({ cancelled: true }, { due: null })])
    expect(both.verdict).toBe('VERIFIED')
    expect(both.totals.find((t) => t.field === 'grandTotal')).toMatchObject({ booqable: 0, os: 0 })
    expect(run([order({ cancelled: true })], [order({ cancelled: true }, { paid: 0 })]).orders[0]!.differences.map((d) => d.field)).toEqual(['paid'])
    expect(run([order({ cancelled: null })], [order()]).orders[0]!.notCompared).toEqual(['cancelled or not'])
  })

  it('compares no amount of an order in another currency', () => {
    const r = run([order({ currency: 'USD' })], [order()])
    expect(r.orders[0]!.notCompared).toContain('grand total')
    expect(r.totals[0]!.booqable).toBeNull()
    expect(r.verdict).toBe('NOT VERIFIED')
  })
})

describe('exported amounts', () => {
  it.each([
    ['1,23,456.50', 12_345_650], ['123,456.50', 12_345_650], ['Rs 1,23,456', 12_345_600], ['NPR 10.5', 1_050], ['0.00', 0], ['-0.00', 0],
    ['-Rs 20.00', -2_000], ['Rs -20', -2_000], [1130, 113_000], [0.29, 29], ['1.10', 110], ['10.5000', 1_050],
  ])('reads %j', (raw, paisa) => expect(parseExportedRupees(raw)).toBe(paisa))
  it.each(['n/a', '1.234,50', '1,2345', '12,34', '10.005', 'USD 10', '10 USD', '--5', '1e5', '.', '99999999999999999', true, {}])(
    'refuses %j instead of guessing', (raw) => expect(parseExportedRupees(raw)).toBe('unreadable'))
  it.each([null, undefined, '', '  '])('treats %j as missing, not zero', (raw) => expect(parseExportedRupees(raw)).toBeNull())
})

describe('raw Booqable order', () => {
  it('reads the known fields and leaves the rest missing', () => {
    const o = booqableLedgerOrder({
      id: 'bq-1', number: 101, status: 'canceled', price_as_decimal: '1,000.00', discount_as_decimal: '0.00', tax_as_decimal: 'n/a',
      grand_total_with_tax_as_decimal: '', grand_total_with_tax_in_cents: 113_000, paid_in_cents: '5000', to_be_paid_in_cents: 1.5, deposit_in_cents: 0,
    })
    expect(o).toMatchObject({ booqableId: 'bq-1', number: '101', cancelled: true, currency: null, lines: null })
    expect(o.amounts).toEqual({ subtotal: 100_000, discount: 0, taxable: null, tax: 'unreadable', grandTotal: 113_000, paid: 5_000, due: 'unreadable', deposit: 0 })
    expect(booqableLedgerOrder({ number: '1' }).cancelled).toBeNull()
  })
})
