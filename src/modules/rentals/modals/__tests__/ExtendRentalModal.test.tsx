// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ExtendRentalModal } from '../ExtendRentalModal'
import { applyRemoteSettings } from '../../../../lib/settingsStore'

const mockExtendRental = vi.fn()
const mockShowSuccessToast = vi.fn()
const mockCheckExtensionClash = vi.fn()

let mockUserRole = 'Coordinator'

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [], error: null }),
      }),
    }),
  },
  newClientUuid: () => 'test-client-uuid-123',
}))

vi.mock('../../../../actions/rentals/extendRental', () => ({
  extendRental: (...args: unknown[]) => mockExtendRental(...args),
}))

vi.mock('../../../../lib/queries/extensionClash', () => ({
  checkExtensionClash: (...args: unknown[]) => mockCheckExtensionClash(...args),
}))

vi.mock('../../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'user-coord-1', name: 'Desk Staff', role: mockUserRole },
  }),
}))

vi.mock('../../../../components/ui/Toast', () => ({
  useToast: () => ({
    showSuccessToast: (...args: unknown[]) => mockShowSuccessToast(...args),
    showErrorToast: vi.fn(),
  }),
}))

let container: HTMLDivElement
let root: Root

function setNativeChecked(element: HTMLInputElement, checked: boolean) {
  const checkedSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set
  checkedSetter?.call(element, checked)
  element.dispatchEvent(new Event('click', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

async function flush(rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

async function mountModal(props: Parameters<typeof ExtendRentalModal>[0]) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<ExtendRentalModal {...props} />)
  })
  await flush()
}

describe('ExtendRentalModal (T3-17)', () => {
  const sampleLines = [
    {
      id: 'line-1',
      booking_id: 'bk-1',
      equipment_id: 'prod-1',
      item_name: 'Sony FX3 Cinema Camera',
      quantity: 1,
      unit_price_paisa: 150000,
      total_price_paisa: 150000,
      line_type: 'Rental' as const,
      discount_amount_paisa: 15000,
      pricing_tier: 'standard',
    },
  ]

  beforeEach(() => {
    // The Manager case below tests the standard ladder. Since CFG-01 A032 the modal
    // follows the database key (managerApprovalsToOwner, default on, R-22.8), so the
    // standard ladder is chosen explicitly here.
    applyRemoteSettings([{ key: 'managerApprovalsToOwner', value: false, scope: 'org', location_id: null }])
    mockUserRole = 'Coordinator'
    mockExtendRental.mockReset()
    mockShowSuccessToast.mockReset()
    mockCheckExtensionClash.mockReset()
    mockCheckExtensionClash.mockResolvedValue({ hasClash: false, clashes: [] })
    mockExtendRental.mockResolvedValue({
      ok: true,
      bookingId: 'bk-1',
      days: 1,
      oldReturnDate: '2026-11-10T18:00:00Z',
      newReturnDate: '2026-11-11T18:00:00Z',
      pricingOption: 'same_rate',
      surchargePaisa: 135000,
      totalRentalPaisa: 270000,
    })
  })

  afterEach(async () => {
    applyRemoteSettings([])
    if (root) {
      await act(async () => {
        root.unmount()
      })
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container)
    }
  })

  it('renders extension chips (+1 day, +2 days, custom) and W41 pricing choices', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
    })

    expect(container.textContent).toContain('Extend Rental')
    expect(container.textContent).toContain('BK-1001')
    expect(container.textContent).toContain('Avishek Shrestha')
    expect(container.textContent).toContain('+1 Day')
    expect(container.textContent).toContain('+2 Days')
    expect(container.textContent).toContain('Custom')
    expect(container.textContent).toContain('Same rate & discount')
    expect(container.textContent).toContain('Standard rate')
  })

  it('extends in two taps: click reason preset and submit with same_rate pricing', async () => {
    const handleSuccess = vi.fn()
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
      onSuccess: handleSuccess,
    })

    // Click client authorization checkbox
    const authCheckbox = container.querySelector('#extend-auth-check') as HTMLInputElement
    expect(authCheckbox).not.toBeNull()
    setNativeChecked(authCheckbox, true)
    await flush()

    // Click reason preset chip: "Shoot extension requested by client"
    const shootChip = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Shoot extension')
    )
    expect(shootChip).toBeDefined()
    shootChip?.click()
    await flush()

    // Find submit button
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Extension')
    )
    expect(submitBtn).toBeDefined()
    expect(submitBtn?.disabled).toBe(false)

    // Tap submit
    await act(async () => {
      submitBtn?.click()
    })
    await flush()

    expect(mockExtendRental).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'bk-1',
        days: 1,
        pricingOption: 'same_rate',
        reason: 'Shoot extension requested by client',
      }),
      expect.anything(),
    )
    expect(handleSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        days: 1,
        newReturnDate: '11/11/2026',
      })
    )
  })

  it('sends the same key when pressed again after a failure, so the days are never added twice (Law 8)', async () => {
    mockExtendRental.mockRejectedValueOnce(new Error('Failed to fetch'))
    await mountModal({
      isOpen: true, onClose: vi.fn(), bookingId: 'bk-1', bookingNo: 'BK-1001', client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z', lines: sampleLines,
    })
    const press = async () => {
      const button = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Confirm Extension'))
      await act(async () => { button?.click() })
      await flush()
    }
    const key = (call: number) => (mockExtendRental.mock.calls[call]![0] as { clientUuid?: string }).clientUuid
    await press()
    expect(container.textContent).toContain('Failed to fetch')
    await press()
    expect(key(0)).toMatch(/^[0-9a-f-]{36}$/)
    expect(key(1)).toBe(key(0))
    // That one was saved. Pressing again is a new extension.
    await press()
    expect(key(2)).not.toBe(key(0))
  })

  it('allows selecting Standard rate per W41', async () => {
    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
    })

    // Click client auth
    const authCheckbox = container.querySelector('#extend-auth-check') as HTMLInputElement
    setNativeChecked(authCheckbox, true)

    // Click standard rate button
    const standardRateBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Standard rate')
    )
    expect(standardRateBtn).toBeDefined()
    await act(async () => {
      standardRateBtn?.click()
    })
    await flush()

    // Select reason
    const shootChip = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Shoot extension')
    )
    shootChip?.click()
    await flush()

    // Confirm submit
    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Extension')
    )
    await act(async () => {
      submitBtn?.click()
    })
    await flush()

    expect(mockExtendRental).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'bk-1',
        days: 1,
        pricingOption: 'standard_rate',
      }),
      expect.anything(),
    )
  })

  it('detects upcoming reservation clashes and prevents double booking for non-managers', async () => {
    mockCheckExtensionClash.mockResolvedValueOnce({
      hasClash: true,
      clashes: [
        {
          reservationId: 'res-99',
          bookingId: 'bk-2',
          bookingNo: 'BK-2002',
          clientName: 'Other Studio',
          equipmentId: 'prod-1',
          itemName: 'Sony FX3 Cinema Camera',
          reservedFrom: '2026-11-11T09:00:00Z',
          reservedTo: '2026-11-12T18:00:00Z',
          detail: 'Sony FX3 Cinema Camera is reserved by BK-2002',
        },
      ],
    })

    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
    })

    // Wait for clash check effect
    await flush(6)

    expect(container.textContent).toContain('Reservation Clash Detected')
    expect(container.textContent).toContain('Sony FX3 Cinema Camera')
    expect(container.textContent).toContain('BK-2002')

    // There is no queue to send to, so the dialog must not claim it sent anything (AUD-007).
    expect(container.textContent).not.toContain('Send to Manager')
    expect(container.textContent).toContain('Nothing has been sent or saved')

    // Confirm button is not available
    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Extension')
    )
    expect(confirmBtn).toBeUndefined()
  })

  it('allows Manager to decide on clash with 3 one-tap choices and reason (T3-29)', async () => {
    mockUserRole = 'Manager'
    mockCheckExtensionClash.mockResolvedValueOnce({
      hasClash: true,
      clashes: [
        {
          reservationId: 'res-99',
          bookingId: 'bk-2',
          bookingNo: 'BK-2002',
          clientName: 'Other Studio',
          equipmentId: 'prod-1',
          itemName: 'Sony FX3 Cinema Camera',
          reservedFrom: '2026-11-11T09:00:00Z',
          reservedTo: '2026-11-12T18:00:00Z',
          detail: 'Sony FX3 Cinema Camera is reserved by BK-2002',
          conflictingBookingId: '22222222-2222-4222-8222-222222222222',
          conflictingBookingNo: 'BK-2002',
        },
      ],
    })

    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
    })

    await flush(6)

    expect(container.textContent).toContain('Manager Decision on Clash (B41):')
    expect(container.textContent).toContain('a) Extend, and move next booking to similar unit')
    expect(container.textContent).toContain('b) Extend, and mark next booking At risk')
    expect(container.textContent).toContain('c) Refuse extension')

    // Auth check
    const authCheckbox = container.querySelector('#extend-auth-check') as HTMLInputElement
    setNativeChecked(authCheckbox, true)

    // Reason preset
    const shootChip = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Shoot extension')
    )
    shootChip?.click()
    await flush()

    // Manager decision reason input
    const managerReasonInput = container.querySelector('#manager-clash-reason') as HTMLInputElement
    expect(managerReasonInput).not.toBeNull()
    const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    valueSetter?.call(managerReasonInput, 'Approved as we have alternate body available in warehouse')
    managerReasonInput.dispatchEvent(new Event('input', { bubbles: true }))
    managerReasonInput.dispatchEvent(new Event('change', { bubbles: true }))
    await flush()

    const submitBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirm Extension with Manager Decision')
    )
    expect(submitBtn).toBeDefined()
    expect(submitBtn?.disabled).toBe(false)

    await act(async () => {
      submitBtn?.click()
    })
    await flush()

    expect(mockExtendRental).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'bk-1',
        clashDecision: expect.objectContaining({
          decision: 'move_next_booking',
          reason: 'Approved as we have alternate body available in warehouse',
          // record_extension_clash_decision casts this to uuid: the booking number fails there.
          conflictingBookingId: '22222222-2222-4222-8222-222222222222',
        }),
      }),
      expect.anything(),
    )
  })

  it('enforces Law 6 money blindness for floor roles (Warehouse)', async () => {
    mockUserRole = 'Warehouse'

    await mountModal({
      isOpen: true,
      onClose: vi.fn(),
      bookingId: 'bk-1',
      bookingNo: 'BK-1001',
      client: 'Avishek Shrestha',
      currentReturnDate: '2026-11-10T18:00:00Z',
      lines: sampleLines,
    })

    // DOM must not leak Rs or paisa calculations
    expect(container.textContent).not.toContain('Rs')
    expect(container.textContent).not.toContain('1,350')
    expect(container.textContent).not.toContain('1,500')
    expect(container.textContent).not.toContain('Pricing for Extra Days')
  })
})
