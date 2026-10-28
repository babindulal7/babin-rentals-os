// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../components/ui/Toast'
import ShiftHandoverPanel from '../ShiftHandoverPanel'
import * as shiftQueries from '../../../lib/queries/shiftHandover'

const mockAuthUser = vi.hoisted(() => ({ id: 'usr-1', name: 'Raju Thapa', role: 'Warehouse' }))
const mockCanViewMoney = vi.hoisted(() => ({ value: false }))

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: true,
  supabase: {},
}))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: mockAuthUser, logout: vi.fn() }),
}))

vi.mock('../../../lib/moneyVisibility', () => ({
  useCanViewMoney: () => mockCanViewMoney.value,
}))

vi.mock('../../../lib/device', () => ({
  useViewport: () => 'desktop',
}))

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const sampleHandovers: shiftQueries.ShiftHandoverEntity[] = [
  {
    id: 'sh-1',
    client_uuid: '11111111-1111-4111-8111-111111111111',
    shift_code: 'A',
    shift_date: '2026-10-28',
    from_user_id: 'usr-hari',
    from_user_name: 'Hari KC',
    from_user_role: 'Warehouse',
    to_user_id: 'usr-1',
    to_user_name: 'Raju Thapa',
    cash_counted_paisa: 1840000,
    cash_status: 'matched',
    cash_variance_paisa: 0,
    notes: 'Morning shift smooth, all pickups verified',
    open_items: [],
    checklist: [
      { key: 'gear', label: 'Out-gear walked through', done: true },
      { key: 'cash', label: 'Cash drawer counted & till reconciled', done: true },
    ],
    status: 'pending',
    acknowledged_at: null,
    acknowledged_by: null,
    acknowledged_by_name: null,
    acknowledgement_note: null,
    archived_at: null,
    created_at: '2026-10-28T09:00:00Z',
    updated_at: '2026-10-28T09:00:00Z',
  },
  {
    id: 'sh-0',
    client_uuid: '00000000-0000-4000-8000-000000000000',
    shift_code: 'C',
    shift_date: '2026-10-27',
    from_user_id: 'usr-bikash',
    from_user_name: 'Bikash Shrestha',
    from_user_role: 'Technician',
    to_user_id: 'usr-hari',
    to_user_name: 'Hari KC',
    cash_counted_paisa: 1500000,
    cash_status: 'short',
    cash_variance_paisa: -20000,
    notes: 'Night shift closed clean',
    open_items: [],
    checklist: [
      { key: 'gear', label: 'Out-gear walked through', done: true },
    ],
    status: 'acknowledged',
    acknowledged_at: '2026-10-28T00:15:00Z',
    acknowledged_by: 'usr-hari',
    acknowledged_by_name: 'Hari KC',
    acknowledgement_note: 'Verified with morning crew',
    archived_at: null,
    created_at: '2026-10-27T23:00:00Z',
    updated_at: '2026-10-28T00:15:00Z',
  },
]

describe('ShiftHandoverPanel (T4-05)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockCanViewMoney.value = false
    mockAuthUser.role = 'Warehouse'

    vi.spyOn(shiftQueries, 'fetchShiftHandovers').mockResolvedValue(sampleHandovers)
    vi.spyOn(shiftQueries, 'acknowledgeShiftHandover').mockResolvedValue({
      ...sampleHandovers[0]!,
      status: 'acknowledged',
      acknowledged_at: '2026-10-28T09:30:00Z',
      acknowledged_by_name: 'Raju Thapa',
    })
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('renders shift handover header with active shift code and pending handover banner', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <ShiftHandoverPanel />
        </ToastProvider>
      )
    })

    expect(container.textContent).toContain('Shift Handover')
    expect(container.textContent).toMatch(/Pending handover|Shift [ABC]/)

    // Expand panel
    const toggle = container.querySelector('.dashboard-shift-handover__toggle') as HTMLElement
    expect(toggle).not.toBeNull()
    await act(async () => {
      toggle.click()
    })

    // Shows pending handover banner
    expect(container.textContent).toContain('Incoming Handover from Hari KC (Shift A)')
    expect(container.textContent).toContain('Acknowledge Handover')
  })

  it('omits cash amount and cash variance KPI for money-blind roles (Law 6)', async () => {
    mockCanViewMoney.value = false
    mockAuthUser.role = 'Warehouse'

    await act(async () => {
      root.render(
        <ToastProvider>
          <ShiftHandoverPanel />
        </ToastProvider>
      )
    })

    // Expand panel
    const toggle = container.querySelector('.dashboard-shift-handover__toggle') as HTMLElement
    await act(async () => {
      toggle.click()
    })

    // Expand handover log
    const logToggle = container.querySelector('[aria-label="Shift Handover"]')
    expect(logToggle).not.toBeNull()
    const logClickable = Array.from(container.querySelectorAll('div[role="button"]')).find(
      (el) => el.textContent?.includes('Handover Log')
    ) as HTMLElement | undefined
    if (logClickable) {
      await act(async () => {
        logClickable.click()
      })
    }

    // Money-blind role must NOT see rupees in text content
    expect(container.textContent).not.toContain('Rs 18,400')
    expect(container.textContent).not.toContain('Rs 15,000')
    expect(container.textContent).not.toContain('Cash Variance Flags')
    expect(container.textContent).not.toContain('Recount Cash')
  })

  it('displays cash amount and cash variance KPI for authorized money roles (Law 6)', async () => {
    mockCanViewMoney.value = true
    mockAuthUser.role = 'Owner'

    await act(async () => {
      root.render(
        <ToastProvider>
          <ShiftHandoverPanel />
        </ToastProvider>
      )
    })

    // Expand panel
    const toggle = container.querySelector('.dashboard-shift-handover__toggle') as HTMLElement
    await act(async () => {
      toggle.click()
    })

    // Expand log
    const logClickable = Array.from(container.querySelectorAll('div[role="button"]')).find(
      (el) => el.textContent?.includes('Handover Log')
    ) as HTMLElement | undefined
    if (logClickable) {
      await act(async () => {
        logClickable.click()
      })
    }

    // Money role sees cash figures and recount button
    expect(container.textContent).toContain('Rs 18,400')
    expect(container.textContent).toContain('Cash Variance Flags')
    expect(container.textContent).toContain('Recount Cash')
  })

  it('calls acknowledgeShiftHandover when acknowledge button is clicked', async () => {
    await act(async () => {
      root.render(
        <ToastProvider>
          <ShiftHandoverPanel />
        </ToastProvider>
      )
    })

    // Expand panel
    const toggle = container.querySelector('.dashboard-shift-handover__toggle') as HTMLElement
    await act(async () => {
      toggle.click()
    })

    const ackButton = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Acknowledge Handover')
    )
    expect(ackButton).toBeDefined()

    await act(async () => {
      ackButton?.click()
    })

    expect(shiftQueries.acknowledgeShiftHandover).toHaveBeenCalledWith(
      'sh-1',
      'Acknowledged during shift overlap',
      'Raju Thapa'
    )
  })
})
