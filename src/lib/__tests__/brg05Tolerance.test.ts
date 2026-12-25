import { describe, expect, it } from 'vitest'
import {
  MAX_RECONCILIATION_TOLERANCE_PAISA,
  reconcileBooqableFinancials,
  type LedgerOrder,
} from '../booqableFinancialReconciliation'

function order(grandTotal: number, sideId = 'bq-1'): LedgerOrder {
  return {
    booqableId: sideId,
    number: '1001',
    cancelled: false,
    currency: 'NPR',
    amounts: {
      subtotal: 100000,
      discount: 0,
      taxable: 100000,
      tax: 13000,
      grandTotal,
      paid: 0,
      due: grandTotal,
      deposit: 0,
    },
    lines: [],
  }
}

describe('BRG-05 NPR 0.01 (1 paisa) reconciliation tolerance', () => {
  it('fixes approved max tolerance at 1 paisa', () => {
    expect(MAX_RECONCILIATION_TOLERANCE_PAISA).toBe(1)
  })

  it('marks 0 paisa difference as same with zero tolerance notes', () => {
    const res = reconcileBooqableFinancials([order(113000)], [order(113000)])
    expect(res.verdict).toBe('VERIFIED')
    expect(res.orders[0]!.differences).toEqual([])
    expect(res.orders[0]!.toleranceDifferences).toEqual([])
  })

  it('accepts +1 paisa and -1 paisa while preserving exact delta in toleranceDifferences', () => {
    const plus = reconcileBooqableFinancials([order(113000)], [order(113001)])
    expect(plus.verdict).toBe('VERIFIED')
    expect(plus.orders[0]!.differences).toEqual([])
    expect(plus.orders[0]!.toleranceDifferences[0]).toMatchObject({ field: 'grand total', deltaPaisa: 1 })

    const minus = reconcileBooqableFinancials([order(113000)], [order(112999)])
    expect(minus.verdict).toBe('VERIFIED')
    expect(minus.orders[0]!.differences).toEqual([])
    expect(minus.orders[0]!.toleranceDifferences[0]).toMatchObject({ field: 'grand total', deltaPaisa: -1 })
  })

  it('flags +2 paisa and -2 paisa as NOT VERIFIED discrepancies without altering records', () => {
    const plus2 = reconcileBooqableFinancials([order(113000)], [order(113002)])
    expect(plus2.verdict).toBe('NOT VERIFIED')
    expect(plus2.orders[0]!.result).toBe('different')
    expect(plus2.orders[0]!.differences[0]).toMatchObject({ field: 'grand total', deltaPaisa: 2 })

    const minus2 = reconcileBooqableFinancials([order(113000)], [order(112998)])
    expect(minus2.verdict).toBe('NOT VERIFIED')
    expect(minus2.orders[0]!.result).toBe('different')
    expect(minus2.orders[0]!.differences[0]).toMatchObject({ field: 'grand total', deltaPaisa: -2 })
  })
})
