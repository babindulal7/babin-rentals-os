// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BookingDepositPanel } from '../BookingDepositPanel'
import { depositStillDue, type BookingDeposit } from '../../../lib/queries/deposits'
import { depositReceiptData } from '../../../lib/pdf/depositReceipt'
import { rupees, type Paisa } from '../../../lib/money'

const mocks = vi.hoisted(() => ({ record: vi.fn(), pdf: vi.fn(), toast: vi.fn() }))
vi.mock('../../../actions/finance/recordDeposit', () => ({ recordDeposit: mocks.record }))
vi.mock('../../../lib/pdf/exportPdf', () => ({ exportDocumentPdf: mocks.pdf }))
vi.mock('../../../lib/queries/invoiceCompany', () => ({ fetchInvoiceCompany: async () => ({ name: 'Babin Rentals' }) }))
vi.mock('../../../lib/queries/bankAccounts', () => ({ listBankAccounts: async () => [] }))
vi.mock('../../../lib/queries/finance', () => ({ PAYMENT_METHOD_LABELS: ['Cash', 'Fonepay'], lastPaymentMethodForClient: async () => 'Cash' }))
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'Coordinator' } }) }))
vi.mock('../../../components/ui/Toast', () => ({ useToast: () => ({ showSuccessToast: mocks.toast }) }))

const none: BookingDeposit = { received: 0 as Paisa, refunded: 0 as Paisa, applied: 0 as Paisa, held: 0 as Paisa, movements: [] }
const part: BookingDeposit = {
  ...none, received: rupees(2000), held: rupees(2000),
  movements: [{ id: 'm1', movementNo: 'DEP-1-M1', type: 'Received', amount: rupees(2000), method: 'Cash', reference: null, createdAt: '2026-12-23T05:00:00Z' }],
}
const booking = { id: 'b1', bookingNo: 'B-9', clientId: 'c1', clientName: 'Asha Films', depositRequired: rupees(5000), stage: 'Booked', isCancelled: false }

let box: HTMLDivElement
let root: Root
const refresh = vi.fn()
const show = async (over: Partial<Parameters<typeof BookingDepositPanel>[0]> = {}) => {
  await act(async () => root.render(<BookingDepositPanel booking={booking} deposit={none} canRecord onRefresh={refresh} {...over} />))
}
const button = (name: string, last = false) => {
  const found = [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === name)
  return last ? found[found.length - 1] : found[0]
}
const press = (el: Element | undefined) => act(async () => { el!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  mocks.pdf.mockResolvedValue({})
  mocks.record.mockResolvedValue({ movementId: 'm9', movementNo: 'DEP-1-M2', bookingNo: 'B-9', amountPaisa: rupees(3000), heldPaisa: rupees(5000), createdAt: '2026-12-23T06:00:00Z' })
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => { await act(async () => root.unmount()); box.remove() })

describe('Record Deposit on the booking page (R-1223.2)', () => {
  it('records the amount still due in two taps, then makes the receipt and reads the deposit again', async () => {
    await show({ deposit: part })
    expect(box.textContent).toContain('Deposit Still Due')
    await press(button('Record Deposit'))
    await press(button('Record Deposit', true))
    expect(mocks.record).toHaveBeenCalledTimes(1)
    expect(mocks.record.mock.calls[0]![0]).toMatchObject({ bookingId: 'b1', amountPaisa: rupees(3000), method: 'Cash' })
    expect(mocks.pdf.mock.calls[0]![0]).toMatchObject({ documentNo: 'DEP-1-M2', docType: 'Receipt' })
    expect(mocks.toast).toHaveBeenCalled()
    expect(refresh).toHaveBeenCalled()
  })

  it('keeps the same key when a failed try is pressed again, and says why it failed', async () => {
    mocks.record.mockRejectedValueOnce(new Error('No answer came back'))
    await show()
    await press(button('Record Deposit'))
    await press(button('Record Deposit', true))
    expect(document.body.textContent).toContain('No answer came back')
    expect(mocks.toast).not.toHaveBeenCalled()
    await press(button('Record Deposit', true))
    expect(mocks.record.mock.calls[1]![0].clientUuid).toBe(mocks.record.mock.calls[0]![0].clientUuid)
  })

  it('keeps the open form and its key when the page reads the deposit again, even if that read fails or already counts it', async () => {
    mocks.record.mockRejectedValueOnce(new Error('No answer came back'))
    await show()
    await press(button('Record Deposit'))
    await press(button('Record Deposit', true))
    await show({ deposit: null })
    await show({ deposit: { ...none, received: rupees(5000), held: rupees(5000) } })
    expect(document.body.textContent).toContain('No answer came back')
    await press(button('Record Deposit', true))
    expect(mocks.record).toHaveBeenCalledTimes(2)
    expect(mocks.record.mock.calls[1]![0]).toEqual(mocks.record.mock.calls[0]![0])
  })

  it.each([
    ['a role that cannot record money', { canRecord: false }],
    ['a quote', { booking: { ...booking, stage: 'Quote' } }],
    ['a closed rental', { booking: { ...booking, stage: 'Closed' } }],
    ['a cancelled rental', { booking: { ...booking, isCancelled: true } }],
    ['a rental that needs no deposit', { booking: { ...booking, depositRequired: null } }],
    ['a deposit already taken in full', { deposit: { ...none, received: rupees(5000), held: rupees(5000) } }],
  ])('offers no button for %s', async (_name, over) => {
    await show(over)
    expect(button('Record Deposit')).toBeUndefined()
  })

  it('says a failed read, never zero', async () => {
    await show({ deposit: null })
    expect(box.textContent).toContain('Could not load the deposit')
    expect(box.textContent).not.toContain('Deposit Held')
  })

  it('a receipt that cannot be made leaves the saved deposit alone and says so', async () => {
    mocks.pdf.mockRejectedValueOnce(new Error('no'))
    await show({ deposit: part })
    await press(button('Receipt'))
    expect(box.textContent).toContain('The deposit itself is saved')
  })

  it('the receipt calls it refundable and never a rental payment', () => {
    const text = depositReceiptData(booking, part.movements[0]!).contentParagraphs!.join(' ')
    expect(text).toMatch(/refundable security deposit/)
    expect(text).toMatch(/not a rental payment/)
    expect(depositReceiptData(booking, { ...part.movements[0]!, type: 'Released' }).title).toBe('Security deposit returned')
  })

  it('money returned before the return is due again; after the return it is not', () => {
    const back = { ...none, received: rupees(5000), refunded: rupees(5000) }
    expect(depositStillDue(rupees(5000), back, 'Booked')).toBe(rupees(5000))
    expect(depositStillDue(rupees(5000), back, 'Returned')).toBe(0)
  })
})
