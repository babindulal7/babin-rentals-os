// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  ReturnSettlementModal,
  type ReturnSettlementDamageItem,
  type ReturnSettlementSummary,
} from '../modals/ReturnSettlementModal'
import { rupees } from '../../../lib/money'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const auth = vi.hoisted(() => ({ role: 'Owner' }))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'USR-001', name: 'Babin Shrestha', role: auth.role },
  }),
}))

function setNativeValue(element: HTMLElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(element, 'value')?.set
  const prototype = Object.getPrototypeOf(element)
  const prototypeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set

  if (prototypeValueSetter && valueSetter !== prototypeValueSetter) {
    prototypeValueSetter.call(element, value)
  } else if (valueSetter) {
    valueSetter.call(element, value)
  } else {
    ;(element as HTMLInputElement).value = value
  }
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('ReturnSettlementModal (Deposit Reconciliation & Damage Invoicing)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  const baseProps = {
    isOpen: true,
    onClose: vi.fn(),
    bookingNo: 'BK-2026-0801',
    clientName: 'Sagarmatha Films',
    clientPhone: '9841234567',
    depositHeldPaisa: rupees(20000),
    scheduledReturnIso: '2026-08-05T06:00:00.000Z',
    actualReturnIso: '2026-08-05T06:00:00.000Z', // on time
    dayRatePaisa: rupees(5000),
    dayRateBasis: 'Equipment Day Rate',
    totalItemCount: 6,
    itemsWithIssues: [] as ReturnSettlementDamageItem[],
    defaultRefundMethod: 'Cash',
    onConfirmSettlement: vi.fn(),
  }
  const confirm = () => act(async () => {
    Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes('Record Settlement'))?.click()
  })

  it('renders deposit held tile and cleanly refunds full deposit when no issues', () => {
    act(() => {
      root.render(<ReturnSettlementModal {...baseProps} />)
    })

    const text = document.body.textContent || ''
    expect(text).toContain('Return Settlement & Deposit Reconciliation')
    expect(text).toContain('Security Deposit Held')
    expect(text).toContain('Rs 20,000')
    expect(text).toContain('Net Deposit Refund')
  })

  it('calculates late fee when return is overdue and allows charging it', () => {
    const overdueProps = {
      ...baseProps,
      actualReturnIso: '2026-08-05T09:15:00.000Z',
    }

    act(() => {
      root.render(<ReturnSettlementModal {...overdueProps} />)
    })

    const text = document.body.textContent || ''
    expect(text).toContain('Late Return Duration: 3h 15m')
    expect(text).toContain('Charge Late Fee')
    // Net refund should now be 20,000 - 5,000 = 15,000
    expect(text).toContain('Rs 15,000')
  })

  it('enforces waiver policy (min 10 chars) when waiving late fee', async () => {
    const overdueProps = {
      ...baseProps,
      actualReturnIso: '2026-08-05T09:15:00.000Z',
    }

    act(() => {
      root.render(<ReturnSettlementModal {...overdueProps} />)
    })

    // Select Waive Late Fee radio button
    const radios = [...document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    const waiveRadio = radios.find((r) => r.value === 'Waive' || r.nextSibling?.textContent?.includes('Waive'))
    expect(waiveRadio).toBeTruthy()

    act(() => {
      waiveRadio?.click()
    })

    expect(document.body.textContent).toContain('Waiver Authorization')

    // Try to record settlement without entering a valid reason
    const buttons = [...document.body.querySelectorAll<HTMLButtonElement>('button')]
    const submitBtn = buttons.find((b) => b.textContent?.includes('Record Settlement'))
    expect(submitBtn).toBeTruthy()

    act(() => {
      submitBtn?.click()
    })

    expect(document.body.textContent).toContain('Say why this fee is being waived — at least 10 characters')
    expect(overdueProps.onConfirmSettlement).not.toHaveBeenCalled()

    // Enter valid reason >= 10 chars
    const textarea = document.body.querySelector<HTMLTextAreaElement>('textarea')
    expect(textarea).toBeTruthy()

    act(() => {
      if (textarea) {
        setNativeValue(textarea, 'Traffic roadblock delayed crew return')
      }
    })

    act(() => {
      submitBtn?.click()
    })

    expect(overdueProps.onConfirmSettlement).toHaveBeenCalledTimes(1)
    const callArgs = overdueProps.onConfirmSettlement.mock.calls[0]
    expect(callArgs).toBeDefined()
    const summary = callArgs![0] as ReturnSettlementSummary
    expect(summary.lateFeeChargedPaisa).toBe(rupees(0))
    expect(summary.lateFeeWaiver?.reason).toBe('Traffic roadblock delayed crew return')
    expect(summary.lateFeeWaiver?.approverName).toBe('Babin Shrestha')
  })

  it('computes balance owed by client when damage charges exceed deposit held', () => {
    const damagedProps = {
      ...baseProps,
      depositHeldPaisa: rupees(10000),
      itemsWithIssues: [
        {
          key: 'item-1',
          name: 'RED Komodo-X Sensor Glass',
          serial: 'SN-KOM-01',
          condition: 'Scratched Optical Element',
          isMissing: false,
          notes: 'Deep scratch near centre of sensor filter',
        },
      ],
    }

    act(() => {
      root.render(<ReturnSettlementModal {...damagedProps} />)
    })

    expect(document.body.textContent).toContain('RED Komodo-X Sensor Glass')
    const estimateInput = document.body.querySelector<HTMLInputElement>('input[placeholder="0"]')
    expect(estimateInput).toBeTruthy()

    // Type 25,000 Rs repair estimate
    act(() => {
      if (estimateInput) {
        setNativeValue(estimateInput, '25000')
      }
    })

    // Total deductions = 25,000. Deposit held = 10,000. Balance Owed = 15,000.
    const text = document.body.textContent || ''
    expect(text).toContain('Balance Owed by Client')
    expect(text).toContain('Rs 15,000')
  })

  it('applies from the deposit only what is held, and sends the rest as owed (bug-review #7)', async () => {
    const onConfirmSettlement = vi.fn()
    act(() => {
      root.render(
        <ReturnSettlementModal
          {...baseProps}
          depositHeldPaisa={rupees(10000)}
          onConfirmSettlement={onConfirmSettlement}
          itemsWithIssues={[{ key: 'item-1', name: 'Lens', isMissing: false }]}
        />,
      )
    })
    const estimateInput = document.body.querySelector<HTMLInputElement>('input[placeholder="0"]')
    act(() => {
      if (estimateInput) setNativeValue(estimateInput, '25000')
    })
    const submitBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Record Settlement'),
    )
    await act(async () => {
      submitBtn?.click()
    })
    const summary = onConfirmSettlement.mock.calls[0]?.[0] as ReturnSettlementSummary
    expect(summary.depositAppliedPaisa).toBe(rupees(10000))
    expect(summary.depositRefundPaisa).toBe(rupees(0))
    expect(summary.balanceDuePaisa).toBe(rupees(15000))
  })

  it('shows a refused settlement inline instead of losing it', async () => {
    const onConfirmSettlement = vi.fn(async () => {
      throw new Error('Cannot settle Rs 20,000; only Rs 5,000 is currently held.')
    })
    act(() => {
      root.render(<ReturnSettlementModal {...baseProps} onConfirmSettlement={onConfirmSettlement} />)
    })
    const submitBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Record Settlement'),
    )
    await act(async () => {
      submitBtn?.click()
    })
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('only Rs 5,000 is currently held')
  })

  it('holds the refund while the rental owes money until the Owner writes a reason (R-1223.4, O-114)', async () => {
    const onConfirmSettlement = vi.fn()
    act(() => root.render(<ReturnSettlementModal {...baseProps} rentalOwedPaisa={rupees(3390)} onConfirmSettlement={onConfirmSettlement} />))
    await confirm()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('still owes Rs 3,390')
    expect(onConfirmSettlement).not.toHaveBeenCalled()
    const reason = Array.from(document.body.querySelectorAll('label')).find((l) => l.textContent?.includes('Reason to refund before payment'))
    act(() => setNativeValue(document.getElementById(reason!.htmlFor)!, 'Client pays the bill by transfer tomorrow'))
    await confirm()
    expect(onConfirmSettlement.mock.calls[0]?.[0]).toMatchObject({ refundMethod: 'Cash', owedReason: 'Client pays the bill by transfer tomorrow' })
  })

  it('offers no reason to anyone but the Owner', async () => {
    auth.role = 'Accounts'
    const onConfirmSettlement = vi.fn()
    act(() => root.render(<ReturnSettlementModal {...baseProps} rentalOwedPaisa={rupees(3390)} onConfirmSettlement={onConfirmSettlement} />))
    expect(document.body.textContent).not.toContain('Reason to refund before payment')
    await confirm()
    expect(onConfirmSettlement).not.toHaveBeenCalled()
    auth.role = 'Owner'
  })

  it('asks how the refund is given back when the deposit does not say how it was paid', async () => {
    const onConfirmSettlement = vi.fn()
    act(() => root.render(<ReturnSettlementModal {...baseProps} defaultRefundMethod={null} onConfirmSettlement={onConfirmSettlement} />))
    await confirm()
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('Choose how the deposit is given back')
    expect(onConfirmSettlement).not.toHaveBeenCalled()
  })

  it('renders WhatsApp return receipt share button', () => {
    act(() => {
      root.render(<ReturnSettlementModal {...baseProps} />)
    })

    const links = [...document.body.querySelectorAll<HTMLAnchorElement>('a')]
    const waLink = links.find((l) => l.textContent?.includes('Send Return Receipt'))
    expect(waLink).toBeTruthy()
    expect(waLink?.getAttribute('href')).toContain('https://wa.me/9779841234567')
  })
})
