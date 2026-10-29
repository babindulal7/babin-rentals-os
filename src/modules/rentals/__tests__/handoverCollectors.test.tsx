// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import HandoverWorkspace from '../HandoverWorkspace'
import { SignOnGlassModal } from '../modals/SignOnGlassModal'
import { fetchClientIdDocument } from '../../../lib/queries/clients'

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const CLIENT_A = 'client-uuid-001'

let mockIdDocA: any = null
let mockCollectorsA: any[] = []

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
    user: { id: 'u-1', name: 'Babin Staff', role: 'Warehouse', isSharedDevice: false },
    loading: false,
    isLocked: false,
  }),
}))

vi.mock('../../../lib/queries/operationEvidence', () => ({
  fetchOperationEvidence: async () => ({ files: 1, filesByUnit: {} }),
}))

vi.mock('../../../lib/queries/collateral', () => ({
  hasHeldCollateral: async () => false,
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
    vi.clearAllMocks()
  })

  async function mount(onRegisterActions?: (actions: import('../../operations/operationWorkspaceActions').OperationWorkspaceActions) => void) {
    await act(async () => {
      root!.render(
        <MemoryRouter initialEntries={['/rentals/B-999/handover']}>
          <ToastProvider>
            <Routes>
              <Route path="/rentals/:bookingNo/handover" element={<HandoverWorkspace {...(onRegisterActions ? { onRegisterActions } : {})} />} />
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

  it('renders inline warning and Add ID on File button for first-time client without ID (W50)', async () => {
    mockIdDocA = null
    mockCollectorsA = []
    await mount()

    const text = container?.textContent ?? ''
    expect(text).toContain('Add a valid government ID with a photo on file before handover.')
    expect(text).toContain('+ Add ID on File')
  })

  it('renders "ID on file ✓" with masked number and marks Government ID verified for repeat client (W50, W51)', async () => {
    mockIdDocA = {
      id: 'doc-1',
      clientUuid: 'cu-1',
      clientId: CLIENT_A,
      idType: 'citizenship_card',
      idNumber: '••••-••••-1234',
      evidenceFileId: null,
      hasPhoto: true,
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
    expect(text).toContain('Citizenship Card')
    expect(text).toContain('••••-••••-1234')
    expect(text).toContain('No expiry')

    // Government ID Verified line is checked
    const idCheck = container?.querySelector('input[type="checkbox"][aria-label="Government ID Verified"]') as HTMLInputElement
    expect(idCheck?.checked).toBe(false)
  })

  it('renders known collectors for 1-tap selection and verifies booking authorization upon selection (W28, W34)', async () => {
    mockIdDocA = {
      id: 'doc-1',
      clientUuid: 'cu-1',
      clientId: CLIENT_A,
      idType: 'citizenship_card',
      idNumber: '••••-••••-1234',
      evidenceFileId: null,
      hasPhoto: true,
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
      hasPhoto: true,
        isActive: true,
        createdAt: '2026-07-01T00:00:00.000Z',
      },
    ]
    await mount()

    const text = container?.textContent ?? ''
    expect(text).toContain('Sita Gurung (1st AC)')
    expect(text).toContain('+ Add Collector')

    // Loading saved people never asserts that one of them is the person at the counter.
    const authCheck = container?.querySelector('input[type="checkbox"][aria-label="Booking Authorization Verified"]') as HTMLInputElement
    expect(authCheck?.checked).toBe(false)
    const collector = Array.from(container?.querySelectorAll('button') ?? []).find((button) => button.textContent?.includes('Sita Gurung'))
    expect(collector?.getAttribute('aria-pressed')).toBe('false')
    act(() => collector?.click())
    expect(authCheck?.checked).toBe(true)
    expect(collector?.getAttribute('aria-pressed')).toBe('true')
  })

  it('locks a selected receiver in the signature modal instead of offering a conflicting picker', async () => {
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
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
            defaultName="Sita Gurung"
            lockSignerName
            bookingNo="B-999"
            clientName="Sagarmatha Pictures"
            collectors={collectors}
            onSignComplete={onSignComplete}
          />
        </ToastProvider>,
      )
    })

    const text = container?.textContent ?? ''
    expect(text).not.toContain('Authorized Collector (1 Tap):')
    const nameInput = container?.querySelector('input#signer-name') as HTMLInputElement
    expect(nameInput?.value).toBe('Sita Gurung')
    expect(nameInput?.readOnly).toBe(true)
    canvas.mockRestore()
  })

  it('keeps the permanent client ID gate blocked after manually verifying both receiver checks', async () => {
    const register = vi.fn()
    await mount(register)
    const verify = Array.from(container?.querySelectorAll('button') ?? []).find((button) => button.textContent?.includes('Verify Both'))
    act(() => verify?.click())
    const actions = register.mock.lastCall?.[0]
    expect(actions?.canComplete).toBe(false)
    expect(actions?.blockedReason).toContain('Receiver Verified')
    expect(container?.textContent).toContain('Add a valid government ID with a photo on file before handover.')
    expect((container?.querySelector('[aria-label="Government ID Verified"]') as HTMLInputElement)?.checked).toBe(true)
  })

  it('reports a failed identity read and retries it without showing an empty record as verified', async () => {
    vi.mocked(fetchClientIdDocument).mockRejectedValueOnce(new Error('Disconnected'))
    await mount()
    expect(container?.textContent).toContain('Client identity records could not be checked')
    const retry = Array.from(container?.querySelectorAll('button') ?? []).find((button) => button.textContent?.includes('Retry identity check'))
    await act(async () => { retry?.click() })
    expect(fetchClientIdDocument).toHaveBeenCalledTimes(2)
    expect(container?.textContent).not.toContain('Client identity records could not be checked')
  })
})
