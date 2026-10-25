// @vitest-environment jsdom
/**
 * Settings profile card — no invented identity, 25 Oct 2026.
 *
 * `lib/auth.tsx` returns `name: ''` for an authenticated user with no staff row, on
 * purpose, so no screen stamps a name nobody has. The profile card used to turn that
 * into "Babin Shrestha" with an "Owner" badge. These pin the neutral behaviour and
 * that a real name and role still render as before.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import { resetSettings, writeSettings } from '../../../lib/settingsStore'

const auth = vi.hoisted(() => ({
  user: { id: 'u-1', name: '', role: 'Owner', isSharedDevice: false } as {
    id: string
    name: string
    role: string | undefined
    isSharedDevice: boolean
  },
}))

vi.mock('../../../lib/device', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/device')>()
  return { ...actual, useViewport: () => 'desktop' as const }
})
vi.mock('../../../lib/settingsSync', () => ({
  hydrateSharedSettings: () => Promise.resolve(),
  saveSettings: async (p: Parameters<typeof writeSettings>[0]) => writeSettings(p),
  resetSharedSettings: () => Promise.resolve(),
}))
vi.mock('../../../lib/moneyVisibility', () => ({ useCanViewMoney: () => true }))
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: auth.user,
    loading: false,
    isLocked: false,
    staffPinStatus: () => Promise.resolve({ hasPin: false }),
    setStaffPin: () => Promise.resolve({ error: null }),
    revokeOwnStaffPin: () => Promise.resolve({ error: null }),
    verifyStaffPin: () => Promise.resolve({ ok: false, reason: 'no_pin' }),
  }),
}))

window.matchMedia = ((q: string) => ({
  matches: false,
  media: q,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { default: Settings } = await import('../Settings')

let container: HTMLDivElement
let root: Root

async function mount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/settings']}>
        <ToastProvider>
          <Settings />
        </ToastProvider>
      </MemoryRouter>,
    )
  })
}

const text = (sel: string) => container.querySelector(sel)?.textContent?.trim() ?? null

beforeEach(() => {
  window.localStorage.clear()
  resetSettings()
  auth.user = { id: 'u-1', name: '', role: 'Owner', isSharedDevice: false }
})

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})

describe('Settings profile card — identity', () => {
  it('an empty name shows a neutral label and the brand initials, never a person', async () => {
    await mount()
    expect(text('.app-settings-profile-name')).toBe('Signed-in user')
    expect(text('.app-settings-avatar')).toBe('BR')
    expect(container.textContent).not.toContain('Babin Shrestha')
  })

  it('a whitespace-only name is treated as empty', async () => {
    auth.user = { ...auth.user, name: '   ' }
    await mount()
    expect(text('.app-settings-profile-name')).toBe('Signed-in user')
    expect(text('.app-settings-avatar')).toBe('BR')
  })

  it('a real name and role render as before: first and last initials, role badge', async () => {
    auth.user = { ...auth.user, name: 'Sita Devi Rai', role: 'Coordinator' }
    await mount()
    expect(text('.app-settings-profile-name')).toBe('Sita Devi Rai')
    expect(text('.app-settings-avatar')).toBe('SR')
    expect(text('.app-settings-role-badge')).toBe('Coordinator')
  })

  it('a single-word name uses its first two letters', async () => {
    auth.user = { ...auth.user, name: 'Madonna' }
    await mount()
    expect(text('.app-settings-avatar')).toBe('MA')
  })

  it('a missing role draws no badge instead of claiming Owner', async () => {
    auth.user = { ...auth.user, name: 'Sita Rai', role: undefined }
    await mount()
    expect(container.querySelector('.app-settings-role-badge')).toBeNull()
  })
})
