// @vitest-environment jsdom
/**
 * Audit item 2 (22 Oct 2026): a blocked Confirm Booking said why only in its
 * `title` tooltip (no hover on touch; an icon-only button on a phone) and in the
 * Booking Summary card behind the rail toggle. A tap now puts the reasons on the
 * form, with the same actions the rail offers.
 */
import { describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

const device = vi.hoisted(() => ({ viewport: 'desktop' }))

vi.mock('../../../actions/rentals/saveDraft', () => ({
  saveDraft: vi.fn(),
  fetchRentalDraft: vi.fn(),
  convertDraft: vi.fn(),
  cancelDraft: vi.fn(),
}))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Coordinator', role: 'Coordinator', isSharedDevice: false },
    loading: false,
    isLocked: false,
  }),
}))
vi.mock('../../../components/ui/Toast', () => ({ useToast: () => ({ showSuccessToast: vi.fn() }) }))
vi.mock('../../../lib/network', () => ({ useNetwork: () => true }))
vi.mock('../../../lib/device', () => ({
  useViewport: () => device.viewport,
  useCapability: () => ({ coarsePointer: false, hasHover: true, standalone: false, reducedMotion: false }),
}))
vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: false,
  newClientUuid: () => '00000000-0000-4000-8000-000000000000',
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) },
}))
vi.mock('../../../lib/queries/clients', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/queries/clients')>()
  return { ...real, listClientRecords: async () => [] }
})
vi.mock('../../../lib/queries/inventory', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/queries/inventory')>()
  return { ...real, listInventory: async () => ({ rows: [], total: 0 }) }
})

window.matchMedia = ((query: string) => ({
  matches: false, media: query, onchange: null,
  addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

// A blocked tap jumps to the first blocking section; jsdom has no scrollIntoView.
Element.prototype.scrollIntoView = vi.fn()

import NewRental from '../NewRental'
import { NewRentalBlockerSummary } from '../booking/NewRentalBlockerSummary'

const BLOCKERS = '[data-testid="new-rental-blockers"]'

async function withNewRental(viewport: string, run: (container: HTMLElement) => Promise<void>) {
  device.viewport = viewport
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  try {
    await act(async () => root.render(<MemoryRouter><NewRental /></MemoryRouter>))
    await act(async () => { await Promise.resolve() })
    await run(container)
  } finally {
    await act(async () => root.unmount())
    container.remove()
    device.viewport = 'desktop'
  }
}

const confirmButton = (container: HTMLElement) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Confirm Booking') as HTMLButtonElement

describe('New Rental — why Confirm is blocked', () => {
  it.each(['desktop', 'phone'])('stays neutral until a confirmation attempt (%s)', async (viewport) => {
    await withNewRental(viewport, async (container) => {
      expect(container.querySelector(BLOCKERS)).toBeNull()
    })
  })

  it.each(['desktop', 'phone'])('lists the reasons on the form after a blocked Confirm tap (%s)', async (viewport) => {
    await withNewRental(viewport, async (container) => {
      await act(async () => confirmButton(container).click())

      const box = container.querySelector(BLOCKERS)
      expect(box).not.toBeNull()
      expect(box?.getAttribute('role')).toBe('alert')
      expect(box?.textContent).toContain('Cannot confirm yet')
      // The same blocker the rail card reports for an empty form.
      expect(box?.textContent).toContain('No client selected')
      // Each reason keeps its action, so it is one tap from the fix.
      expect(box?.querySelector('button.new-rental-review-notice-action')).not.toBeNull()
    })
  })
})

describe('New Rental — a blocked Confirm shows the reasons, it does not jump past them', () => {
  it.each(['desktop', 'phone'])('scrolls the reasons into view (%s)', async (viewport) => {
    await withNewRental(viewport, async (container) => {
      const scroll = vi.mocked(Element.prototype.scrollIntoView)
      scroll.mockClear()
      await act(async () => confirmButton(container).click())
      // The scroll runs a frame after the list renders.
      await act(async () => { await new Promise((r) => setTimeout(r, 200)) })

      const box = container.querySelector(BLOCKERS)
      expect(box?.id).toBe('new-rental-blockers')
      expect(scroll.mock.contexts).toContain(box)
      // It did not scroll a form section to the top instead, which hid the list.
      const sections = [...container.querySelectorAll('[id^="section-"]')]
      for (const section of sections) expect(scroll.mock.contexts).not.toContain(section)
    })
  })
})

describe('NewRentalBlockerSummary', () => {
  async function render(node: React.ReactNode) {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    await act(async () => root.render(node))
    return { container, done: async () => { await act(async () => root.unmount()); container.remove() } }
  }

  it('renders nothing when nothing blocks', async () => {
    const { container, done } = await render(<NewRentalBlockerSummary notices={[]} onAction={() => {}} />)
    expect(container.innerHTML).toBe('')
    await done()
  })

  it('counts the reasons and hands each action back to the caller', async () => {
    const onAction = vi.fn()
    const { container, done } = await render(
      <NewRentalBlockerSummary
        notices={[
          { text: 'No client selected', action: 'Select Client' },
          { text: 'Select a project type before confirming this rental.', action: 'Open Client & Dates' },
          { text: 'A reason with no action' },
        ]}
        onAction={onAction}
      />,
    )
    expect(container.textContent).toContain('3 things need attention:')
    const buttons = [...container.querySelectorAll('button')]
    expect(buttons).toHaveLength(2)
    await act(async () => buttons[1]?.click())
    expect(onAction).toHaveBeenCalledWith('Open Client & Dates')
    await done()
  })

  it('uses the singular for one reason', async () => {
    const { container, done } = await render(
      <NewRentalBlockerSummary notices={[{ text: 'No client selected' }]} onAction={() => {}} />,
    )
    expect(container.textContent).toContain('1 thing needs attention:')
    await done()
  })
})
