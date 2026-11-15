// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { AddConsumableModal } from '../booking/AddConsumableModal'
import * as addConsumableLineModule from '../../../actions/rentals/addConsumableLine'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

// Mock toast
vi.mock('../../../components/ui/Toast', () => ({
  useToast: () => ({
    showSuccessToast: vi.fn(),
    showErrorToast: vi.fn(),
  }),
}))

const mockProducts = [
  {
    id: 'prod-gaffer-tape',
    name: 'Pro Gaffer Tape 2" Black',
    asset_code: 'CNS-001',
    unit_sale_price: 850,
    total_quantity: 15,
  },
  {
    id: 'prod-aa-batteries',
    name: 'Eneloop Pro AA Batteries (4-pack)',
    asset_code: 'CNS-002',
    unit_sale_price: 2400,
    total_quantity: 20,
  },
]

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
  setter?.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function makeQueryBuilder() {
  const builder: any = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    order: vi.fn(() => Promise.resolve({ data: mockProducts, error: null })),
  }
  return builder
}

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'products_v' || table === 'products') {
        return makeQueryBuilder()
      }
      return {
        select: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: [], error: null }),
        }),
      }
    }),
  },
  newClientUuid: () => 'mock-client-uuid-1234',
}))

describe('T2-20 Floor Consumables (Pack & Handover)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('Warehouse role at Pack stage has prices hidden and auto-formats line note with staff name', async () => {
    const addConsumableLineSpy = vi
      .spyOn(addConsumableLineModule, 'addConsumableLine')
      .mockResolvedValue({
        success: true,
        lineId: 'line-c-001',
        bookingId: 'bk-sample-01',
        productId: 'prod-gaffer-tape',
        productName: 'Pro Gaffer Tape 2" Black',
        qty: 2,
        unitPrice: 85000,
        lineTotal: 170000,
      })

    const onAdded = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <AddConsumableModal
          isOpen={true}
          onClose={onClose}
          bookingId="bk-sample-01"
          userId="user-wh-01"
          userRole="Warehouse"
          staffName="Prem Gurung"
          stage="Pack"
          onAdded={onAdded}
        />
      )
    })

    // Allow promise tick to load products
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    // Law 6 Money Blindness: Warehouse role must NOT see price/rates in DOM
    const textContent = container.textContent || ''
    expect(textContent).not.toContain('Pricing (1-time unit sale)')
    expect(textContent).not.toContain('Line Total')
    expect(textContent).not.toContain('Rs 850')

    // Find select and change to gaffer tape
    const select = container.querySelector('#consumable-product-select') as HTMLSelectElement
    expect(select).toBeDefined()
    await act(async () => {
      select.value = 'prod-gaffer-tape'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    // Click "+" button to increase quantity to 2
    const plusBtn = container.querySelector('button[aria-label="Increase quantity"]') as HTMLButtonElement
    expect(plusBtn).toBeDefined()
    await act(async () => {
      plusBtn.click()
    })

    // Click submit
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add Consumable')
    )!
    expect(submitBtn).toBeDefined()

    await act(async () => {
      submitBtn.click()
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    expect(addConsumableLineSpy).toHaveBeenCalledTimes(1)
    expect(addConsumableLineSpy).toHaveBeenCalledWith(
      {
        bookingId: 'bk-sample-01',
        productId: 'prod-gaffer-tape',
        qty: 2,
        lineNote: 'Added by Prem Gurung at Pack',
        clientUuid: 'mock-client-uuid-1234',
      },
      {
        userId: 'user-wh-01',
        role: 'Warehouse',
      }
    )

    expect(onAdded).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('Floor role at Handover stage combines custom note with stage attribution', async () => {
    const addConsumableLineSpy = vi
      .spyOn(addConsumableLineModule, 'addConsumableLine')
      .mockResolvedValue({
        success: true,
        lineId: 'line-c-002',
        bookingId: 'bk-sample-02',
        productId: 'prod-gaffer-tape',
        productName: 'Pro Gaffer Tape 2" Black',
        qty: 1,
        unitPrice: 85000,
        lineTotal: 85000,
      })

    const onAdded = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <AddConsumableModal
          isOpen={true}
          onClose={onClose}
          bookingId="bk-sample-02"
          userId="user-tech-01"
          userRole="Technician"
          staffName="Bikash"
          stage="Handover"
          onAdded={onAdded}
        />
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    // Law 6: Technician must not see prices
    const textContent = container.textContent || ''
    expect(textContent).not.toContain('Pricing (1-time unit sale)')
    expect(textContent).not.toContain('Line Total')

    // Select product
    const select = container.querySelector('#consumable-product-select') as HTMLSelectElement
    await act(async () => {
      select.value = 'prod-gaffer-tape'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })

    // Enter custom note
    const noteInput = container.querySelector('#consumable-note-input') as HTMLInputElement
    expect(noteInput).toBeDefined()
    await act(async () => {
      setInputValue(noteInput, 'Requested by DP at checkout')
    })

    // Submit
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add Consumable')
    )!
    await act(async () => {
      submitBtn.click()
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    expect(addConsumableLineSpy).toHaveBeenCalledTimes(1)
    expect(addConsumableLineSpy).toHaveBeenCalledWith(
      {
        bookingId: 'bk-sample-02',
        productId: 'prod-gaffer-tape',
        qty: 1,
        lineNote: 'Added by Bikash at Handover: Requested by DP at checkout',
        clientUuid: 'mock-client-uuid-1234',
      },
      {
        userId: 'user-tech-01',
        role: 'Technician',
      }
    )

    expect(onAdded).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('Desk / Manager role at Desk stage sees unit price and subtotal figures', async () => {
    const addConsumableLineSpy = vi
      .spyOn(addConsumableLineModule, 'addConsumableLine')
      .mockResolvedValue({
        success: true,
        lineId: 'line-c-003',
        bookingId: 'bk-sample-03',
        productId: 'prod-gaffer-tape',
        productName: 'Pro Gaffer Tape 2" Black',
        qty: 2,
        unitPrice: 85000,
        lineTotal: 170000,
      })

    const onAdded = vi.fn()
    const onClose = vi.fn()

    await act(async () => {
      root.render(
        <AddConsumableModal
          isOpen={true}
          onClose={onClose}
          bookingId="bk-sample-03"
          userId="user-mgr-01"
          userRole="Manager"
          stage="Desk"
          onAdded={onAdded}
        />
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    // Manager role CAN view money: labels and calculated amounts appear
    let textContent = container.textContent || ''
    expect(textContent).toContain('Pricing (1-time unit sale)')
    expect(textContent).toContain('Line Total')
    expect(textContent).toContain('Rs 850')

    // Click "+" button to increase quantity to 2
    const plusBtn = container.querySelector('button[aria-label="Increase quantity"]') as HTMLButtonElement
    await act(async () => {
      plusBtn.click()
    })

    // Total recalculates: 2 * 850 = 1,700
    textContent = container.textContent || ''
    expect(textContent).toContain('Rs 1,700')

    // Submit
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add Consumable')
    )!
    await act(async () => {
      submitBtn.click()
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 10))
    })

    expect(addConsumableLineSpy).toHaveBeenCalledTimes(1)
    expect(addConsumableLineSpy).toHaveBeenCalledWith(
      {
        bookingId: 'bk-sample-03',
        productId: 'prod-gaffer-tape',
        qty: 2,
        lineNote: null,
        clientUuid: 'mock-client-uuid-1234',
      },
      {
        userId: 'user-mgr-01',
        role: 'Manager',
      }
    )
  })
})
