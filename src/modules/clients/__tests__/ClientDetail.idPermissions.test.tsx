// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../components/ui/Toast'
import { CLIENTS_DATA } from '../../../data/clients'

const session = vi.hoisted(() => ({
  role: 'Owner',
  idDocument: null as Record<string, unknown> | null,
}))

const EMPTY_LIST = {
  rows: [] as never[],
  loading: false,
  error: null,
  isEmpty: true,
  isFiltered: false,
  total: 0,
  refetch: () => {},
}

vi.mock('../../../lib/moneyVisibility', () => ({ useCanViewMoney: () => true }))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'user-1', name: 'Babin Shrestha', role: session.role }, loading: false }),
}))
vi.mock('../../../lib/network', () => ({ useNetwork: () => true }))
vi.mock('../../../lib/queries/useClients', async () => {
  const { CLIENTS_DATA: data } = await import('../../../data/clients')
  return {
    useClientProfile: () => ({
      ...EMPTY_LIST,
      rows: [{ id: 'client-uuid', record: { ...data[0]!, dbId: 'client-uuid' }, deactivatedAtAd: null }],
      isEmpty: false,
      total: 1,
    }),
  }
})
vi.mock('../../../lib/queries/useList', () => ({ useList: () => EMPTY_LIST }))
vi.mock('../../../lib/queries/clients', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/queries/clients')>()
  return {
    ...actual,
    fetchClientIdDocument: async () => session.idDocument,
    fetchClientCollectors: async () => [],
  }
})
vi.mock('../../../lib/supabase', () => ({
  newClientUuid: () => 'id-document-key',
  supabase: {
    from: () => ({
      select: () => ({
        in: () => ({ is: async () => ({ count: 0, error: null }) }),
      }),
    }),
  },
}))

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { default: ClientDetail } = await import('../ClientDetail')
const CLIENT_CODE = CLIENTS_DATA[0]!.id

describe('ClientDetail — client ID record actions follow O-72 role policy', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    session.role = 'Owner'
    session.idDocument = null
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  async function openDocuments(role: string) {
    session.role = role
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/clients/${CLIENT_CODE}`]}>
          <ToastProvider>
            <Routes>
              <Route path="/clients/:id" element={<ClientDetail />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>,
      )
    })
    await act(async () => {
      [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
        .find((button) => button.textContent?.trim() === 'Documents')
        ?.click()
    })
    await act(async () => {
      await Promise.resolve()
    })
  }

  function buttonLabels() {
    return [...container.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '')
  }

  it.each(['Warehouse', 'Technician', 'Driver'])(
    '%s does not see either ID-recording action',
    async (role) => {
      await openDocuments(role)
      expect(buttonLabels()).not.toContain('Record ID')
      expect(buttonLabels()).not.toContain('Update ID')
      expect(buttonLabels()).not.toContain('Record ID on File')
    },
  )

  it.each(['Owner', 'Admin', 'Manager', 'Coordinator'])(
    '%s sees both ID-recording actions when no document exists',
    async (role) => {
      await openDocuments(role)
      expect(buttonLabels()).toContain('Record ID')
      expect(buttonLabels()).toContain('Record ID on File')
    },
  )

  it('shows Update ID for an authorized role when a document already exists', async () => {
    session.idDocument = {
      id: 'id-document-1',
      idType: 'passport',
      idNumber: 'REDACTED-1234',
      expiryDate: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    }
    await openDocuments('Owner')
    expect(buttonLabels()).toContain('Update ID')
    expect(buttonLabels()).not.toContain('Record ID on File')
  })
})
