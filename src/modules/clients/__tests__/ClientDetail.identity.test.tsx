// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import { CLIENTS_DATA } from '../../../data/clients'
import type { SystemRole } from '../../../types/database'
import type { ClientIdDocument } from '../../../lib/queries/clients'

const state = vi.hoisted(() => ({ role: 'Owner' as SystemRole, online: true }))
const queries = vi.hoisted(() => ({ document: vi.fn(), collectors: vi.fn() }))
const EMPTY = { rows: [], loading: false, error: null, isEmpty: true, isFiltered: false, total: 0, refetch: () => {} }
const FIRST_UUID = '00000000-0000-4000-8000-000000000101'
const SECOND_UUID = '00000000-0000-4000-8000-000000000102'

vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'user-1', name: 'Identity staff', role: state.role }, loading: false, isLocked: false }) }))
vi.mock('../../../lib/network', () => ({ useNetwork: () => state.online }))
vi.mock('../../../lib/moneyVisibility', () => ({ useCanViewMoney: () => true }))
vi.mock('../../../lib/queries/useList', () => ({ useList: () => EMPTY }))
vi.mock('../../../lib/queries/useClients', async () => {
  const { CLIENTS_DATA: records } = await import('../../../data/clients')
  return {
    useClientProfile: (code: string) => {
      const index = records.findIndex((record) => record.id === code)
      return { ...EMPTY, rows: index < 0 ? [] : [{ id: index === 0 ? FIRST_UUID : SECOND_UUID, record: records[index], membershipKnown: false, deactivatedAtAd: null }], isEmpty: index < 0, total: index < 0 ? 0 : 1 }
    },
    useMembershipPlans: () => EMPTY,
  }
})
vi.mock('../../../lib/queries/clients', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/queries/clients')>()
  return { ...actual, fetchClientIdDocument: (id: string) => queries.document(id), fetchClientCollectors: (id: string) => queries.collectors(id) }
})
vi.mock('../../../lib/supabase', () => ({ supabase: {}, newClientUuid: () => 'request-key' }))
vi.mock('../modals/AddClientIdModal', () => ({ AddClientIdModal: ({ isOpen, clientId }: { isOpen: boolean; clientId: string }) => isOpen ? <div role="dialog">Record ID for {clientId}</div> : null }))
vi.mock('../modals/AddCollectorModal', () => ({ AddCollectorModal: ({ isOpen, clientId }: { isOpen: boolean; clientId: string }) => isOpen ? <div role="dialog">Add collector for {clientId}</div> : null }))

window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

const { default: ClientDetail } = await import('../ClientDetail')
let root: Root | null = null
let container: HTMLDivElement

function Navigator() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(`/clients/${CLIENTS_DATA[1]!.id}`)}>Open second client</button>
}

function fixture(id: string, number = '••••-••••'): ClientIdDocument {
  return { id: `document-${id}`, clientUuid: 'record-key', clientId: id, idType: 'citizenship_card', idNumber: number, evidenceFileId: null, hasPhoto: true, expiryDate: null, verifiedAt: '2026-10-01T00:00:00Z', verifiedBy: 'user-1', notes: null, createdAt: '2026-10-01T00:00:00Z' }
}

async function mount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(<MemoryRouter initialEntries={[`/clients/${CLIENTS_DATA[0]!.id}`]}><ToastProvider><Navigator /><Routes><Route path="/clients/:id" element={<ClientDetail />} /></Routes></ToastProvider></MemoryRouter>)
  })
}

async function press(label: string) {
  const button = Array.from(document.body.querySelectorAll('button')).find((node) => node.textContent?.trim() === label)
  expect(button, `Button '${label}' exists`).toBeDefined()
  await act(async () => { button!.click() })
}

beforeEach(() => {
  state.role = 'Owner'
  state.online = true
  queries.document.mockReset().mockResolvedValue(null)
  queries.collectors.mockReset().mockResolvedValue([])
})
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('Client Detail identity', () => {
  it('queries and captures with the database UUID, never the displayed client code', async () => {
    await mount()
    expect(queries.document).toHaveBeenCalledWith(FIRST_UUID)
    expect(queries.collectors).toHaveBeenCalledWith(FIRST_UUID)
    expect(queries.document).not.toHaveBeenCalledWith(CLIENTS_DATA[0]!.id)
    await press('Documents')
    await press('Record ID')
    expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(FIRST_UUID)
  })

  it('reports a failed read and retries instead of treating it as no ID', async () => {
    queries.document.mockRejectedValueOnce(new Error('Connection interrupted')).mockResolvedValue(fixture(FIRST_UUID))
    await mount()
    await press('Documents')
    expect(container.textContent).toContain('Client identity could not be checked')
    expect(container.textContent).not.toContain('No valid ID document on file')
    await press('Retry')
    expect(queries.document).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain('ID on file')
    expect(container.textContent).not.toContain('Connection interrupted')
  })

  it('discards a previous client response after navigation', async () => {
    let finishFirst: ((value: ClientIdDocument) => void) | undefined
    queries.document.mockImplementation((id: string) => id === FIRST_UUID ? new Promise<ClientIdDocument>((resolve) => { finishFirst = resolve }) : Promise.resolve(fixture(SECOND_UUID, 'CURRENT-CLIENT-ID')))
    await mount()
    await press('Documents')
    await press('Open second client')
    expect(container.textContent).toContain('CURRENT-CLIENT-ID')
    await act(async () => { finishFirst?.(fixture(FIRST_UUID, 'STALE-CLIENT-ID')) })
    expect(container.textContent).toContain('CURRENT-CLIENT-ID')
    expect(container.textContent).not.toContain('STALE-CLIENT-ID')
  })

  it('does not offer Accounts identity capture controls', async () => {
    state.role = 'Accounts'
    await mount()
    await press('Documents')
    const labels = Array.from(container.querySelectorAll('button')).map((node) => node.textContent?.trim())
    expect(labels).not.toContain('Record ID')
    expect(labels).not.toContain('Add collector')
  })

  it('refuses to claim saved identity status while offline', async () => {
    state.online = false
    await mount()
    await press('Documents')
    expect(queries.document).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Client identity needs a connection')
    expect(container.textContent).not.toContain('No valid ID document on file')
    const record = Array.from(container.querySelectorAll('button')).find((node) => node.textContent?.trim() === 'Record ID')
    expect(record?.disabled).toBe(true)
  })
})
