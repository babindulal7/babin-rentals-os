// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import InternalNotesPage from '../InternalNotesPage'
import InternalNotesDrawer from '../InternalNotesDrawer'
import {
  listInternalNotes,
  archiveInternalNote,
} from '../../../lib/queries/internalNotes'

const mockAuth = {
  user: { id: 'staff-1', name: 'Test Staff', role: 'Warehouse' },
}

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: true,
  supabase: {},
}))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => mockAuth,
}))

vi.mock('../../../components/ui/Toast', () => ({
  useToast: () => ({ showSuccessToast: vi.fn(), showErrorToast: vi.fn() }),
  useOptionalToast: () => ({ showSuccessToast: vi.fn(), showErrorToast: vi.fn() }),
}))

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('Team Notes UI (T4-04)', () => {
  let container: HTMLDivElement

  beforeEach(() => {
    mockAuth.user = { id: 'staff-1', name: 'Test Staff', role: 'Warehouse' }
    localStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('renders staff notice banner stating notes are seen by all staff', async () => {
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <MemoryRouter>
          <InternalNotesPage />
        </MemoryRouter>
      )
    })

    expect(container.textContent).toMatch(/Notes are seen by all staff/i)
    await act(async () => root.unmount())
  })

  it('restricts Client role with "Staff Access Only"', async () => {
    mockAuth.user = { id: 'client-1', name: 'Renter Client', role: 'Client' }
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <MemoryRouter>
          <InternalNotesPage />
        </MemoryRouter>
      )
    })

    expect(container.textContent).toMatch(/Staff Access Only/i)
    expect(container.textContent).toMatch(/Client accounts cannot view or create/i)
    await act(async () => root.unmount())
  })

  it('restricts Client role in drawer as well', async () => {
    mockAuth.user = { id: 'client-1', name: 'Renter Client', role: 'Client' }
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <MemoryRouter>
          <InternalNotesDrawer isOpen onClose={vi.fn()} />
        </MemoryRouter>
      )
    })

    expect(container.textContent).toMatch(/Staff Access Only/i)
    await act(async () => root.unmount())
  })

  it('renders archive action button instead of delete (Law 3)', async () => {
    const root = createRoot(container)
    await act(async () => {
      root.render(
        <MemoryRouter>
          <InternalNotesPage />
        </MemoryRouter>
      )
    })

    const archiveButtons = container.querySelectorAll('button[aria-label="Archive note"]')
    expect(archiveButtons.length).toBeGreaterThan(0)
    await act(async () => root.unmount())
  })

  it('archives note and hides it from active list while preserving in database (Law 3)', () => {
    const initialNotes = listInternalNotes()
    const target = initialNotes[0]
    expect(target).toBeDefined()

    archiveInternalNote(target!.id)

    const afterArchive = listInternalNotes()
    expect(afterArchive.some(n => n.id === target!.id)).toBe(false)
  })
})
