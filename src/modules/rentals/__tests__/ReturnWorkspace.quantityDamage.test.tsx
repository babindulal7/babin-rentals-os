// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import ReturnWorkspace from '../ReturnWorkspace'
import { ToastProvider } from '../../../components/ui/Toast'
import { loadMockClient } from '../../../lib/supabase'
import { fetchReturnQuantityFacts } from '../../../lib/queries/returnQuantityFacts'
import { saveFloorScan } from '../../../lib/floorScanStorage'
import { completeReturn } from '../../../actions/rentals'
import { uploadEvidencePhoto } from '../../../lib/evidenceStorage'
import type { CompleteReturnInput } from '../../../actions/rentals/returnRental'

/* RULING 2026-12-22 (R-1222.13, R-1222.16): damage on a quantity line is recorded with the
   product and how many (0345); the damaged units count as returned. */
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
const bookingId = '11111111-1111-4111-8111-111111111111'
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'operator', name: 'Operator', role: 'Warehouse' }, loading: false, isLocked: false }) }))
vi.mock('../../../lib/queries/returnQuantityFacts', () => ({ fetchReturnQuantityFacts: vi.fn() }))
vi.mock('../../../lib/queries/operationEvidence', () => ({ fetchOperationEvidence: async () => ({ files: 0, filesByUnit: {} }) }))
vi.mock('../../../lib/floorPresence', () => ({ useFloorPresence: () => ({ presenceBanner: null }) }))
vi.mock('../../../lib/acousticFeedback', () => ({ playScanSuccess: vi.fn(), playScanError: vi.fn(), playCaseComplete: vi.fn(), playDamageAlert: vi.fn(), unlockAudioContext: vi.fn() }))
vi.mock('../../../actions/rentals', () => ({ completeReturn: vi.fn() }))
vi.mock('../../../lib/imageCompression', () => ({
  DAMAGE_PHOTO_MAX_BYTES: 10, STANDARD_PHOTO_MAX_BYTES: 10,
  compressEvidencePhoto: async (file: Blob) => ({ blob: file }),
}))
vi.mock('../../../lib/evidenceStorage', () => ({ uploadEvidencePhoto: vi.fn() }))
vi.mock('../../../lib/queries/bookings', () => ({ fetchFloorBooking: async () => ({
  id: bookingId, bookingNo: 'BK-Q', stage: 'On Rent', clientName: 'Film Crew', project: null,
  pickupAtAd: '2026-10-24T00:15:00Z', returnAtAd: '2026-10-26T00:15:00Z', actualReturnAtAd: null,
  deliveryType: 'Client Pickup', isCancelled: false, isClosed: false, linesPresence: 'present',
  lines: [{ id: 'quantity-line', qty: 5, lineType: 'Equipment', description: 'Sandbags', productId: 'product-sandbag', productName: 'Sandbags',
    trackingMode: 'Quantity', parentLineId: null, sortOrder: 1, unitsPresence: 'present', units: [] }],
}) }))

let host: HTMLDivElement
let root: Root
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>('button')]
const button = (label: string) => {
  const found = buttons().find(item => item.textContent?.trim() === label)
  if (!found) throw new Error(`No ${label} button`)
  return found
}
const confirm = () => buttons().find(item => /^Complete (Session|Return)$/.test(item.textContent?.trim() ?? ''))!
const field = <T extends Element>(label: string) => host.querySelector<T>(`[aria-label="${label}"]`)
async function flush() { for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); await vi.dynamicImportSettled() }) }
async function click(item: HTMLElement) { await act(async () => item.click()); await flush() }
async function type(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value)
  await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })))
  await flush()
}
async function attachPhoto() {
  const input = field<HTMLInputElement>('Take or select Damage evidence photo for Sandbags')!
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'tear.jpg', { type: 'image/jpeg' })], configurable: true })
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  await flush()
}
async function mount() {
  saveFloorScan('return', bookingId, { marks: {}, scanLog: [], sessionNotes: '', returningName: 'Courier',
    sigReturning: { name: 'Courier', atIso: '2026-10-25T00:15:00Z' }, sigWarehouse: { name: 'Operator', atIso: '2026-10-25T00:16:00Z' } })
  await act(async () => root.render(<MemoryRouter><ToastProvider><ReturnWorkspace bookingNo="BK-Q" onConfirmSuccess={vi.fn()} /></ToastProvider></MemoryRouter>))
  await flush()
}
async function markDamaged(received: string) {
  await click(button('Mark Returned'))
  await type(field<HTMLInputElement>('Received quantity for Sandbags')!, received)
  const damaged = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Condition of Sandbags"] [role="radio"]')].find(item => item.textContent === 'Damaged')!
  await click(damaged)
  await type(field<HTMLTextAreaElement>('Damage description for Sandbags')!, 'Torn seams')
}

beforeAll(async () => { await loadMockClient() })
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks()
  vi.stubGlobal('navigator', { ...navigator, onLine: true })
  vi.mocked(fetchReturnQuantityFacts).mockImplementation(async () => new Map([['quantity-line', 0]]))
  vi.mocked(uploadEvidencePhoto).mockResolvedValue({ id: 'evidence-file-1', referenceId: 'ref', storagePath: 'p', signedUrl: null, filename: 'tear.jpg', fileSizeBytes: 1, contentHash: 'h' })
  vi.mocked(completeReturn).mockResolvedValue({ success: true, bookingId, sessionId: 'session', sessionClosed: true, lines: 1, movements: 1,
    unitsReset: 0, damageFindings: 1, queued: 0, stage: null, stageHeldBy: ['quantity-line'] })
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
  window.matchMedia = vi.fn((media: string) => ({ matches: false, media, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); localStorage.clear(); sessionStorage.clear(); vi.unstubAllGlobals() })

describe('Return records damage on quantity stock', () => {
  it('sends a finding with the product and the damaged quantity, counted inside the received quantity', async () => {
    await mount(); await markDamaged('3')
    expect(host.textContent).not.toContain('A per-unit damage photo cannot be attached')
    expect(field<HTMLInputElement>('Damaged quantity for Sandbags')).not.toBeNull()
    // No photo yet: Return stays blocked.
    expect(confirm().disabled).toBe(true)
    await attachPhoto()
    expect(uploadEvidencePhoto).toHaveBeenCalledWith(expect.objectContaining({ category: 'Damage', reference: expect.objectContaining({ bookingId, operationStage: 'Damage', itemId: undefined }) }))
    expect(host.textContent).toContain('Photo uploaded and linked to evidence.')
    await type(field<HTMLInputElement>('Damaged quantity for Sandbags')!, '2')
    expect(confirm().disabled).toBe(false)
    await click(confirm())
    const input = vi.mocked(completeReturn).mock.calls[0]?.[0] as CompleteReturnInput
    expect(input.lines?.[0]).toMatchObject({
      bookingLineId: 'quantity-line',
      qty: 3,
      condition: 'Damaged',
      damage: [{ productId: 'product-sandbag', qty: 2, condition: 'Damaged', description: 'Torn seams', evidenceFileIds: ['evidence-file-1'] }],
    })
  })

  it('defaults the damaged quantity to all received units', async () => {
    await mount(); await markDamaged('2'); await attachPhoto()
    expect(field<HTMLInputElement>('Damaged quantity for Sandbags')!.placeholder).toBe('2')
    await click(confirm())
    const input = vi.mocked(completeReturn).mock.calls[0]?.[0] as CompleteReturnInput
    expect(input.lines?.[0]?.damage).toEqual([expect.objectContaining({ qty: 2 })])
  })

  it.each(['0', '4', '1.5'])('blocks a damaged quantity of %s inline, with no dispatch', async (value) => {
    await mount(); await markDamaged('3'); await attachPhoto()
    await type(field<HTMLInputElement>('Damaged quantity for Sandbags')!, value)
    expect(field<HTMLInputElement>('Damaged quantity for Sandbags')!.getAttribute('aria-invalid')).toBe('true')
    expect(host.textContent).toContain('Enter a whole number from 1 to 3.')
    expect(confirm().disabled).toBe(true)
    expect(completeReturn).not.toHaveBeenCalled()
  })
})
