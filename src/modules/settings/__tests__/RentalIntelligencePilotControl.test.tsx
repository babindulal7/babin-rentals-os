// @vitest-environment jsdom
/**
 * R-1219.23 and R-1219.24: the Rental Intelligence pilot switch is a standalone control for Owner and Admin
 * only. It saves through saveSettings (set_setting decides), shows the server's answer only after it is
 * accepted, and shows a refused save inline with the picker back on the server value.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { RentalIntelligencePilotControl } from '../sections/RentalIntelligencePilotControl'
import { applyRemoteSettings, clearRemoteSettings } from '../../../lib/settingsStore'
import { SYSTEM_SECTIONS } from '../sections/System'
import { fieldVisibleTo } from '../sections/shared'
import type { SystemRole } from '../../../types/database'

const { saveSettingsMock, authState } = vi.hoisted(() => ({
  saveSettingsMock: vi.fn(),
  authState: { role: 'Owner' as string },
}))

vi.mock('../../../lib/settingsSync', () => ({ saveSettings: saveSettingsMock }))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'u-1', name: 'Test user', role: authState.role }, loading: false }),
}))

let host: HTMLDivElement
let root: Root | null = null

function mount(role: string) {
  authState.role = role
  root = createRoot(host)
  act(() => {
    root?.render(<RentalIntelligencePilotControl />)
  })
}

function unmount() {
  act(() => {
    root?.unmount()
  })
  root = null
  host.innerHTML = ''
}

function saveButton(): HTMLButtonElement {
  const found = Array.from(host.querySelectorAll('button')).find((b) => (b.textContent ?? '').includes('Save pilot switch'))
  if (!found) throw new Error('No save button')
  return found as HTMLButtonElement
}

function pick(value: 'On' | 'Off') {
  const select = host.querySelector('select') as HTMLSelectElement
  act(() => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

beforeEach(() => {
  clearRemoteSettings()
  saveSettingsMock.mockReset()
  host = document.createElement('div')
  document.body.appendChild(host)
})

afterEach(() => {
  unmount()
  host.remove()
  clearRemoteSettings()
})

describe('RentalIntelligencePilotControl (R-1219.23, R-1219.24)', () => {
  it('is shown to Owner and Admin only', () => {
    for (const role of ['Owner', 'Admin']) {
      mount(role)
      expect(host.querySelector('select#rental-intelligence-pilot'), role).not.toBeNull()
      unmount()
    }
    for (const role of ['Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']) {
      mount(role)
      expect(host.querySelector('select#rental-intelligence-pilot'), role).toBeNull()
      unmount()
    }
  })

  it('saves through saveSettings and shows the saved line only after the server accepts', async () => {
    saveSettingsMock.mockResolvedValue(undefined)
    applyRemoteSettings([])
    mount('Admin')
    pick('On')
    await act(async () => {
      saveButton().click()
    })
    expect(saveSettingsMock).toHaveBeenCalledWith({ rentalIntelligenceEnabled: 'On' })
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Saved. The pilot is On.')
  })

  it('shows a refused save inline and puts the picker back on the server value', async () => {
    saveSettingsMock.mockRejectedValue(new Error('Only Owner and Admin may change operational settings.'))
    applyRemoteSettings([])
    mount('Owner')
    pick('On')
    await act(async () => {
      saveButton().click()
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Only Owner and Admin may change operational settings.')
    expect(host.querySelector('[role="status"]')).toBeNull()
    expect((host.querySelector('select') as HTMLSelectElement).value).toBe('Off')
  })

  it('shows the System row to Owner and Admin only', () => {
    const operations = SYSTEM_SECTIONS.find((sec) => sec.key === 'operations')
    const row = operations?.fields.find((field) => field.label === 'Rental Intelligence pilot')
    expect(row).toBeDefined()
    for (const role of ['Owner', 'Admin'] as SystemRole[]) expect(fieldVisibleTo(row!, role), role).toBe(true)
    for (const role of ['Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client'] as SystemRole[]) expect(fieldVisibleTo(row!, role), role).toBe(false)
  })
})
