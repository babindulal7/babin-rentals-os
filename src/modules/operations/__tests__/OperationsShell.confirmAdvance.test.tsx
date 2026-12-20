// @vitest-environment jsdom
/**
 * OS-BUG-01 — "Confirm Packing & Next" must advance, or say exactly why not.
 *
 * Reported on the review site: synthetic booking, status Booked, Pack 1/1 ticked
 * by hand, Confirm Packing & Next enabled, Handover locked — and confirming did not
 * take the operator on. The existing shell tests drive a MOCK workspace, and the
 * Booking-842 test stops at "the button is enabled", so nothing exercised the click
 * through the REAL packing workspace into the shell's advance logic. This does.
 *
 * Only the network edge is replaced: `packRental` (the write) and `fetchFloorBooking`
 * (the read-back). Both share one piece of "database" state, so a stage only moves
 * when the write says it did — the persisted state, not the click, is the authority.
 *
 * Synthetic data only.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import OperationsShell from '../OperationsShell'
import { loadMockClient } from '../../../lib/supabase'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const BOOKING_ID = '99001000-0000-4000-8000-000000000001'

/** The synthetic "database": one booking row's persisted stage and its read-back behaviour. */
const db = {
  stage: 'Booked' as 'Booked' | 'Packed',
  readFails: false,
  /** When true the read-back keeps returning the OLD stage even after the write landed (stale replica / cache). */
  staleRead: false,
  writes: 0,
}
type Write = 'moves' | 'rejects' | 'held' | 'lands-then-errors' | 'never-lands-then-errors'
let write: Write = 'moves'
let release: (() => void) | null = null
let gateWrite = false

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'warehouse-1', name: 'Test Staff', role: 'Warehouse', isSharedDevice: false }, loading: false, isLocked: false }),
}))

vi.mock('../../../lib/queries/bookings', () => ({
  fetchFloorBooking: async (ref: string) => {
    if (db.readFails) throw new Error('Network request failed')
    return {
      id: '99001000-0000-4000-8000-000000000001',
      bookingNo: ref,
      stage: db.staleRead ? 'Booked' : db.stage,
      clientName: 'Test Client One',
      project: 'Synthetic project',
      pickupAtAd: '2027-01-10T00:15:00.000Z',
      returnAtAd: '2027-01-12T00:15:00.000Z',
      actualReturnAtAd: null,
      deliveryType: 'Client Pickup',
      isCancelled: false,
      isClosed: false,
      linesPresence: 'present',
      lines: [
        {
          id: 'line-1', qty: 1, lineType: 'Equipment', description: 'Test light stand', productId: 'p-1', productName: 'Test light stand',
          trackingMode: 'Serialised', parentLineId: null, sortOrder: 1, unitsPresence: 'present',
          units: [{ id: 'u-1', assetId: 'a-1', serial: 'SN-TEST-01', assetTag: 'TAG-TEST-01', unitState: 'Ready', isRequired: true, packed: db.stage === 'Packed', damaged: false, location: 'A1' }],
        },
      ],
    }
  },
}))
vi.mock('../../../lib/queries/operationTaskFacts', () => ({ fetchOperationTaskFacts: async () => ({ total: 0, resetDone: 0, cleaningPending: 0, qcPending: 0, problems: 0 }) }))
vi.mock('../../../lib/queries/operationEvidence', () => ({ fetchOperationEvidence: vi.fn(async () => ({ files: 1, filesByUnit: {} })) }))
vi.mock('../../rentals/actions/RentalMoreActions', () => ({ RentalMoreActions: () => null }))
vi.mock('../../../lib/floorPresence', () => ({ useFloorPresence: () => ({ presenceBanner: null }) }))
vi.mock('../../../lib/queries/serviceDue', () => ({ readServiceDue: async () => new Map() }))
vi.mock('../../../lib/acousticFeedback', () => ({ playScanSuccess: vi.fn(), playScanError: vi.fn(), playCaseComplete: vi.fn(), playDamageAlert: vi.fn(), unlockAudioContext: vi.fn() }))

vi.mock('../../../actions/rentals/index', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../actions/rentals/index')>()
  return {
    ...real,
    packRental: vi.fn(async () => {
      db.writes += 1
      if (gateWrite) await new Promise<void>((r) => { release = r })
      if (write === 'rejects') throw new Error('Pack is held by a gate: a required photo is missing.')
      if (write === 'never-lands-then-errors') throw new Error('The request could not be confirmed against the database, so treat it as not saved.')
      if (write === 'lands-then-errors') {
        db.stage = 'Packed'
        throw new Error('The request timed out before the response arrived.')
      }
      if (write === 'held') {
        return { bookingId: BOOKING_ID, sessionId: 's-1', lines: 1, movements: 1, unitsReset: 0, damageFindings: 0, queued: 0, stage: null, stageHeldBy: ['line-1'] }
      }
      db.stage = 'Packed'
      return { bookingId: BOOKING_ID, sessionId: 's-1', lines: 1, movements: 1, unitsReset: 0, damageFindings: 0, queued: 0, stage: { from: 'Booked', to: 'Packed' }, stageHeldBy: [] }
    }),
  }
})

let root: Root
let host: HTMLDivElement

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
}
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')]
const button = (text: string | RegExp) => buttons().find((b) => (typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? '')))
const activeStage = () => document.querySelector('nav[aria-label="Operation stage"] [aria-current="step"]')?.getAttribute('aria-label') ?? ''
const footerAlert = () => document.querySelector('.operations-shell__footer [role="alert"], .operations-shell__actions [role="alert"]')

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 })
beforeAll(async () => {
  await loadMockClient()
  // The workspace loads the action module lazily; transforming it on a busy machine can take far longer than a
  // test tick, and a late write would leak into the next test. Warm both before any test runs.
  await import('../../../actions/rentals/index')
  await import('../../rentals/PackingWorkspace')
})
beforeEach(async () => {
  db.stage = 'Booked'; db.readFails = false; db.staleRead = false; db.writes = 0
  write = 'moves'; gateWrite = false; release = null
  localStorage.clear(); sessionStorage.clear()
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  await act(async () => {
    root.render(
      <MemoryRouter><ToastProvider>
        <OperationsShell isOpen bookingNo="99001" bookingStatus="Booked" initialJob="Pack" onClose={() => {}} />
      </ToastProvider></MemoryRouter>,
    )
  })
  await act(async () => { await vi.dynamicImportSettled() })
  await flush()
  // Pack 1/1 by hand — the owner's exact starting point.
  const quick = button('Quick Pack All') ?? button('Quick Pack') ?? button('Mark Pending Packed')
  expect(quick, 'a hand-pack control').toBeTruthy()
  await act(async () => { quick!.click() })
  await flush()
})
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); document.body.innerHTML = ''; localStorage.clear(); sessionStorage.clear()
})

const confirm = () => button('Confirm Packing & Next')!
const sleep = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })
/** Poll until the condition holds (or fail with `what`): the click-to-stage chain is several awaits long. */
async function until(cond: () => boolean, what: string, timeout = 30_000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    if (cond()) return
    await sleep(25)
  }
  throw new Error(`Timed out waiting for: ${what}`)
}
/** Click Confirm, wait for the write to be attempted, then for the shell to go quiet. */
const press = async () => {
  await act(async () => { confirm().click() })
  await until(() => db.writes >= 1, 'the write to be attempted')
  await until(() => !button(/Saving/) && !document.querySelector('[aria-busy="true"]'), 'the shell to settle')
  await sleep(150)
}

describe('Confirm Packing & Next — through the real packing workspace', () => {
  it('is enabled with Pack 1/1 ticked by hand, and Handover is still locked', () => {
    expect(confirm()).toBeTruthy()
    expect(confirm().disabled).toBe(false)
    expect(button(/^Handover/)?.disabled ?? true).toBe(true)
  })

  it('persists Packed, then opens Handover with the live status Packed', async () => {
    await press()
    await until(() => /^Handover/.test(activeStage()), 'Handover to open')
    expect(db.writes).toBe(1)
    expect(db.stage).toBe('Packed')
    expect(document.body.textContent).toContain('Status: Packed')
  })

  it('a double tap while the write is in flight records ONE transition', async () => {
    gateWrite = true
    await act(async () => { confirm().click() })
    await until(() => db.writes >= 1, 'the first write to start')
    // A second press while the first is pending: the control is disabled and the lock holds.
    await act(async () => { buttons().filter((b) => /Confirm Packing|Saving/.test(b.textContent ?? '')).forEach((b) => b.click()) })
    await sleep(200)
    expect(db.writes).toBe(1)
    await act(async () => { release?.() })
    await until(() => /^Handover/.test(activeStage()), 'Handover to open')
    expect(db.writes).toBe(1)
  })

  it('a refused write keeps the modal on Pack and states the reason where the operator is looking (the footer)', async () => {
    write = 'rejects'
    await press()
    await until(() => !!footerAlert(), 'a footer alert')
    expect(db.stage).toBe('Booked')
    expect(activeStage()).toMatch(/^Packing/)
    expect(footerAlert()?.textContent ?? '').toContain('a required photo is missing')
    // And Confirm is usable again for a retry.
    expect(confirm().disabled).toBe(false)
  })

  it('a held stage (session recorded, lines short) does not pretend it advanced, and says so in the footer', async () => {
    write = 'held'
    await press()
    await until(() => /still Booked/i.test(document.querySelector('.operations-shell__footer')?.textContent ?? ''), 'the held notice in the footer')
    expect(db.stage).toBe('Booked')
    expect(activeStage()).toMatch(/^Packing/)
  })

  it('the write succeeded but the read-back still says Booked: it explains instead of silently doing nothing', async () => {
    db.staleRead = true
    await press()
    await until(() => !!footerAlert(), 'a footer alert')
    expect(activeStage()).toMatch(/^Packing/)
    expect(footerAlert()?.textContent ?? '').toMatch(/still shows Booked/i)
    expect(button('Retry booking status')).toBeTruthy()
    // Nothing is locked forever: once the read-back catches up, retry advances without a second write.
    db.staleRead = false
    await act(async () => { button('Retry booking status')!.click() })
    await until(() => /^Handover/.test(activeStage()), 'Handover to open after Retry')
    expect(db.writes).toBe(1)
  })

  it('the response is lost after the write landed: the shell reconciles with the server and advances, with no second write', async () => {
    write = 'lands-then-errors'
    await press()
    await until(() => /^Handover/.test(activeStage()), 'Handover to open by reconciliation')
    expect(db.writes).toBe(1)
    expect(db.stage).toBe('Packed')
  })

  it('the response is lost and nothing landed: the footer says "not saved", the stage stays, and a retry is possible', async () => {
    write = 'never-lands-then-errors'
    await press()
    await until(() => !!footerAlert(), 'a footer alert')
    expect(db.stage).toBe('Booked')
    expect(activeStage()).toMatch(/^Packing/)
    expect(footerAlert()?.textContent ?? '').toContain('treat it as not saved')
    write = 'moves'
    db.writes = 0
    await press()
    await until(() => /^Handover/.test(activeStage()), 'Handover to open on the retry')
    expect(db.stage).toBe('Packed')
    expect(db.writes).toBe(1)
  })

  it('the read-back fails after a good write: the operator can retry the status read, and no second write happens', async () => {
    db.readFails = true
    await press()
    await until(() => document.body.textContent?.includes('Network request failed') ?? false, 'the read error')
    expect(db.writes).toBe(1)
    db.readFails = false
    await act(async () => { button('Retry booking status')!.click() })
    await until(() => /^Handover/.test(activeStage()), 'Handover to open after Retry')
    expect(db.writes).toBe(1)
  })
})
