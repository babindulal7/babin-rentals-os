// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import HandoverWorkspace from '../HandoverWorkspace'
import { SignOnGlassModal } from '../modals/SignOnGlassModal'

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const CLIENT_A = 'client-uuid-001'

let mockIdDocA: any = null
let mockCollectorsA: any[] = []
let mockCollateralHeld = false
// The signed-in role for useAuth. Warehouse by default (a floor role that may not record a client ID, O-72).
let mockAuthRole = 'Warehouse'
const reportActions = vi.fn()
vi.mock('../../../lib/queries/handoverPickupTotals', () => ({
  fetchHandoverPickupTotals: async () => new Map(),
  fetchResumableHandoverSession: async () => null,
}))

vi.mock('../../../lib/queries/clients', () => ({
  fetchClientIdDocument: vi.fn().mockImplementation(async (clientId: string) => {
    if (clientId === CLIENT_A) return mockIdDocA
    return null
  }),
  fetchClientCollectors: vi.fn().mockImplementation(async (clientId: string) => {
    if (clientId === CLIENT_A) return mockCollectorsA
    return []
  }),
  hasClientIdOnFile: vi.fn().mockImplementation(async (clientId: string) => {
    if (clientId === CLIENT_A) return Boolean(mockIdDocA)
    return false
  }),
}))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', name: 'Babin Staff', role: mockAuthRole, isSharedDevice: false },
    loading: false,
    isLocked: false,
  }),
}))

vi.mock('../../../lib/queries/operationEvidence', () => ({
  fetchOperationEvidence: async () => ({ files: 1, filesByUnit: {} }),
}))

vi.mock('../../../lib/queries/collateral', () => ({
  hasHeldCollateral: async () => mockCollateralHeld,
}))

vi.mock('../../../lib/queries/bookings', () => ({
  fetchFloorBooking: async (ref: string) => ({
    id: 'booking-uuid-999',
    bookingNo: ref,
    clientId: CLIENT_A,
    clientName: 'Sagarmatha Pictures',
    stage: 'Packed',
    project: 'Commercial',
    pickupAtAd: '2026-07-16T00:15:00.000Z',
    returnAtAd: '2026-07-19T00:15:00.000Z',
    actualReturnAtAd: null,
    deliveryType: 'Client Pickup',
    isCancelled: false,
    isClosed: false,
    linesPresence: 'present',
    lines: [
      {
        id: 'line-1',
        qty: 1,
        lineType: 'Equipment',
        description: 'Sony FX3',
        productId: 'prod-1',
        productName: 'Sony FX3',
        trackingMode: 'Serialised',
        parentLineId: null,
        sortOrder: 1,
        unitsPresence: 'present',
        units: [{ id: 'unit-1', assetId: 'asset-1', serial: 'FX3-001', location: null, damaged: false, packed: true }],
      },
    ],
  }),
}))

describe('HandoverWorkspace: T2-12 Client Collectors & ID on File', () => {
  let container: HTMLDivElement | null = null
  let root: Root | null = null

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    if (root && container) {
      act(() => {
        root!.unmount()
      })
      container.remove()
    }
    container = null
    root = null
    mockIdDocA = null
    mockCollectorsA = []
    mockCollateralHeld = false
    vi.clearAllMocks()
  })

  async function mount() {
    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/rentals/B-999/handover']}>
          <ToastProvider>
            <Routes>
              <Route path="/rentals/:bookingNo/handover" element={<HandoverWorkspace onRegisterActions={reportActions} />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>,
      )
    })
    // Give async promises a tick to resolve
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })
  }

  it('keeps the W50 warning and hides Add ID on File from a floor role that may not record a client ID (O-72)', async () => {
    mockIdDocA = null
    mockCollectorsA = []
    await mount()

    const text = container?.textContent ?? ''
    expect(text).toContain('First-time client — one government ID must be recorded on file before handover (Ruling W50)')
    expect(text).not.toContain('+ Add ID on File')
    expect(reportActions).toHaveBeenCalled()
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(false)
  })

  it('offers Add ID on File to a role that may record a client ID (O-72)', async () => {
    mockAuthRole = 'Manager'
    try {
      mockIdDocA = null
      mockCollectorsA = []
      await mount()
      expect(container?.textContent ?? '').toContain('+ Add ID on File')
    } finally {
      mockAuthRole = 'Warehouse'
    }
  })

  it('does not report persisted collateral as an unsaved edit', async () => {
    mockCollateralHeld = true
    await mount()
    expect(reportActions).toHaveBeenCalled()
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(false)
  })

  it('shows the floor "ID on file ✓" without the document, its type or its number, and marks Government ID verified (W50, W51, O-75)', async () => {
    mockIdDocA = {
      id: 'doc-1',
      clientUuid: 'cu-1',
      clientId: CLIENT_A,
      idType: 'citizenship_card',
      idNumber: '••••-••••-1234',
      evidenceFileId: null,
      expiryDate: null,
      verifiedAt: '2026-07-01T00:00:00.000Z',
      verifiedBy: 'u-1',
      notes: null,
      createdAt: '2026-07-01T00:00:00.000Z',
    }
    mockCollectorsA = []
    await mount()

    const text = container?.textContent ?? ''
    expect(text).toContain('ID on file ✓')
    // RULING 2026-12-19 (R-1219.16, O-75): Warehouse reads no document, so no type, number or expiry appears.
    expect(text).toContain('Details are held by the booking desk and managers.')
    expect(text).not.toContain('Citizenship Card')
    expect(text).not.toContain('••••-••••-1234')
    expect(text).not.toContain('No expiry (Nepali citizenship)')

    // Government ID Verified line is checked
    const idCheck = container?.querySelector('input[type="checkbox"][aria-label="Government ID Verified"]') as HTMLInputElement
    expect(idCheck?.checked).toBe(true)
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(false)
    // Unchecking a prefilled gate is an explicit edit and must be protected.
    await act(async () => { idCheck.click() })
    expect(idCheck.checked).toBe(false)
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(true)
  })

  it('renders known collectors for 1-tap selection and verifies booking authorization upon selection (W28, W34)', async () => {
    mockIdDocA = {
      id: 'doc-1',
      clientUuid: 'cu-1',
      clientId: CLIENT_A,
      idType: 'citizenship_card',
      idNumber: '••••-••••-1234',
      evidenceFileId: null,
      expiryDate: null,
      verifiedAt: '2026-07-01T00:00:00.000Z',
      verifiedBy: 'u-1',
      notes: null,
      createdAt: '2026-07-01T00:00:00.000Z',
    }
    mockCollectorsA = [
      {
        id: 'col-1',
        clientUuid: 'cu-c1',
        clientId: CLIENT_A,
        name: 'Sita Gurung',
        phone: '+9779811223344',
        roleTitle: '1st AC',
        idType: 'driving_licence',
        idNumber: '••••-••••-7654',
        evidenceFileId: null,
        isActive: true,
        createdAt: '2026-07-01T00:00:00.000Z',
      },
    ]
    await mount()

    const text = container?.textContent ?? ''
    expect(text).toContain('Sita Gurung (1st AC)')
    expect(text).toContain('+ Add Collector')

    // Since collectors were loaded, first collector was selected, so bookingAuthVerified is true
    const authCheck = container?.querySelector('input[type="checkbox"][aria-label="Booking Authorization Verified"]') as HTMLInputElement
    expect(authCheck?.checked).toBe(true)
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(false)
    const accountHolder = Array.from(container?.querySelectorAll('button') ?? []).find(b => b.textContent?.includes('(Account Holder)'))
    expect(accountHolder).toBeDefined()
    await act(async () => { accountHolder!.click() })
    expect(reportActions.mock.calls.at(-1)?.[0].isDirty).toBe(true)
  })

  it('renders quick collector selection chips in SignOnGlassModal', async () => {
    const onSignComplete = vi.fn()
    const collectors = [
      { id: 'col-1', name: 'Sita Gurung', roleTitle: '1st AC', phone: '+9779811223344' },
      { id: 'col-2', name: 'Ram Thapa', roleTitle: 'Driver', phone: '+9779800000000' },
    ]

    await act(async () => {
      root!.render(
        <ToastProvider>
          <SignOnGlassModal
            isOpen={true}
            onClose={() => {}}
            role="receiver"
            defaultName="Sagarmatha Pictures"
            bookingNo="B-999"
            clientName="Sagarmatha Pictures"
            collectors={collectors}
            onSignComplete={onSignComplete}
          />
        </ToastProvider>,
      )
    })

    // The modal renders through createPortal into document.body (Modal.tsx),
    // so the assertions must read the portal root, not the mount container.
    // Every assertion below is unchanged — same strings, same interaction.
    const text = document.body.textContent ?? ''
    expect(text).toContain('Authorized Collector (1 Tap):')
    expect(text).toContain('Sagarmatha Pictures (Client)')
    expect(text).toContain('Sita Gurung (1st AC)')
    expect(text).toContain('Ram Thapa (Driver)')

    // Click Sita Gurung chip
    const sitaButton = Array.from(document.body.querySelectorAll('button')).find(
      (b) => b.textContent?.includes('Sita Gurung'),
    )
    expect(sitaButton).toBeDefined()

    await act(async () => {
      sitaButton!.click()
    })

    const nameInput = document.body.querySelector('input#signer-name') as HTMLInputElement
    expect(nameInput?.value).toBe('Sita Gurung')
  })
})
