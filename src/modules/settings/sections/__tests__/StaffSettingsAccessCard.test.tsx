// @vitest-environment jsdom
// @ts-expect-error test env flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true
/* RULING 2026-12-04 (R-12-04-C, revised after review): the Owner's Settings lists per role, saved as settings. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MONEY_SETTING_KEYS, resetSettings, writeSettings } from '../../../../lib/settingsStore'
import { SETTINGS_SCREEN_ROLE_ORDER, StaffSettingsAccessCard, hideableRows } from '../StaffSettingsAccessCard'

const mocks = vi.hoisted(() => ({
  saveSettings: vi.fn(),
  showSuccessToast: vi.fn(),
}))

vi.mock('../../../../lib/supabase', () => ({
  supabase: { from: () => ({}), rpc: vi.fn() },
}))
vi.mock('../../../../lib/settingsSync', () => ({
  saveSettings: (patch: unknown) => mocks.saveSettings(patch),
}))
vi.mock('../../../../components/ui/Toast', () => ({
  useToast: () => ({ showSuccessToast: mocks.showSuccessToast }),
}))

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await act(async () => {})
}

describe('StaffSettingsAccessCard (R-12-04-C)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    resetSettings()
    mocks.saveSettings.mockReset().mockResolvedValue(undefined)
    mocks.showSuccessToast.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<StaffSettingsAccessCard />)
    })
    await flush()
  }

  const box = (label: string, role: string) =>
    container.querySelector<HTMLInputElement>(`input[aria-label="${label}, ${role}: "]`) ??
    [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((el) =>
      (el.getAttribute('aria-label') ?? '').startsWith(`${label}, ${role}:`),
    )

  it('lists every non-money setting a Settings screen shows, and no money or device-local setting', () => {
    const keys = hideableRows().map((r) => r.key)
    for (const key of MONEY_SETTING_KEYS) expect(keys).not.toContain(key)
    expect(keys).not.toContain('density')
    expect(keys).not.toContain('language')
    expect(keys).toContain('businessPhone')
    expect(keys).toContain('crewPayoutTdsPercent')
    expect(keys).toContain('managerApprovalRouting')
  })

  it('has a column for each role that opens Settings, and none for the floor roles or the Owner', async () => {
    await mount()
    const headers = [...container.querySelectorAll('thead th')].map((th) => th.textContent?.replace(/\s*\(saving…\)$/, ''))
    expect(headers).toEqual(['Setting', 'Admin', 'Manager', 'Coordinator', 'Accounts'])
    expect(SETTINGS_SCREEN_ROLE_ORDER).toEqual(['Admin', 'Manager', 'Coordinator', 'Accounts'])
  })

  it('a setting in a role\'s list is shown as hidden, in words and in the box', async () => {
    writeSettings({ hiddenFromManager: 'businessPhone' })
    await mount()
    const cell = box('Contact number for clients', 'Manager')
    expect(cell?.checked).toBe(false)
    expect(cell?.getAttribute('aria-label')).toBe('Contact number for clients, Manager: hidden')
    expect(container.textContent).toContain('Hidden')
    expect(box('Contact number for clients', 'Accounts')?.checked).toBe(true)
  })

  it('a click on a shown cell saves the role\'s new list as a setting, and says so', async () => {
    await mount()
    await act(async () => {
      box('Contact number for clients', 'Accounts')?.click()
    })
    await flush()
    expect(mocks.saveSettings).toHaveBeenCalledWith({ hiddenFromAccounts: 'businessPhone' })
    expect(mocks.showSuccessToast).toHaveBeenCalledWith(expect.stringContaining('hidden from Accounts'))
  })

  it('a refused change says what was refused and why, and leaves the box as it was', async () => {
    mocks.saveSettings.mockRejectedValue(new Error('Only the Owner may change this setting.'))
    await mount()
    await act(async () => {
      box('Contact number for clients', 'Accounts')?.click()
    })
    await flush()
    const alert = container.querySelector('[role="alert"]')?.textContent ?? ''
    expect(alert).toContain('Contact number for clients for Accounts was not changed')
    expect(alert).toContain('Only the Owner may change this setting.')
    expect(box('Contact number for clients', 'Accounts')?.checked).toBe(true)
    expect(mocks.showSuccessToast).not.toHaveBeenCalled()
  })

  it('one change to a role\'s list is saved at a time, so a second change cannot overwrite the first', async () => {
    let finish: () => void = () => {}
    mocks.saveSettings.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    await mount()
    await act(async () => {
      box('Contact number for clients', 'Coordinator')?.click()
    })
    await act(async () => {
      box('Owner WhatsApp number', 'Coordinator')?.click()
    })
    await flush()
    expect(mocks.saveSettings).toHaveBeenCalledTimes(1)
    await act(async () => {
      finish()
    })
    await flush()
  })
})
