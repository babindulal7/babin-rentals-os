// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SystemRole } from '../../../types/database'
import { CommandPalette, openCommandPalette } from '../CommandPalette'

const user = { role: 'Owner' as SystemRole }
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user }) }))
vi.mock('../../../lib/theme', () => ({ useTheme: () => ({ theme: 'light', toggle: vi.fn() }) }))
vi.mock('../ScannerFab', () => ({ toggleScanner: vi.fn() }))
vi.mock('../../../lib/queries/globalSearch', () => ({ searchRecords: vi.fn().mockResolvedValue([]) }))
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement
let root: Root

async function mount(as: SystemRole) {
  user.role = as
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<MemoryRouter><CommandPalette /></MemoryRouter>))
  await act(async () => openCommandPalette())
}
afterEach(async () => { await act(async () => root.unmount()); host.remove() })

describe('command navigation', () => {
  it('includes More destinations for staff', async () => {
    await mount('Owner')
    expect(host.textContent).toContain('Crew Assist')
    expect(host.textContent).toContain('Tools')
    expect(host.textContent).toContain('Settings')
  })
  // RULING 2026-10-20: Approvals is a palette action, not a sidebar item, and only for the roles that can decide in it.
  it.each([
    ['Owner', true], ['Admin', true], ['Manager', true], ['Accounts', true],
    ['Coordinator', false], ['Warehouse', false], ['Technician', false], ['Driver', false], ['Client', false],
  ] as const)('offers Approvals to %s: %s', async (role, offered) => {
    await mount(role)
    expect(host.textContent?.includes('Spend and charges waiting to be signed')).toBe(offered)
  })
  it('continues filtering money and staff destinations for external clients', async () => {
    await mount('Client')
    expect(host.textContent).not.toContain('Finance')
    expect(host.textContent).not.toContain('Crew Assist')
    // RULING 2026-10-08: Client is portal-only (PERMISSIONS.md §3, §7).
    expect(host.textContent).not.toContain('Inventory')
  })
})
