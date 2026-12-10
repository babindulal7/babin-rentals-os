// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import type { SystemRole } from '../../../types/database'
import Sidebar from '../Sidebar'

const state = vi.hoisted(() => ({ viewport: 'desktop', role: 'Owner' as SystemRole }))
vi.mock('../../../lib/device', () => ({ useViewport: () => state.viewport }))
vi.mock('../../../lib/auth', () => ({ useAuth: () => ({ user: { name: 'Staff', role: state.role } }) }))
vi.mock('../../../lib/theme', () => ({ useTheme: () => ({ theme: 'light', glass: false, choose: vi.fn() }) }))
vi.mock('../../../lib/i18n', () => ({ useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }) }))
;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

it('preserves the permitted navigation and clears the sidebar offset in phone mode', () => {
  localStorage.clear()
  state.viewport = 'desktop'
  state.role = 'Owner'
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const render = () => act(() => root.render(<MemoryRouter><Sidebar active="/rentals/new" /></MemoryRouter>))
  const offset = () => document.documentElement.style.getPropertyValue('--shell-nav-w')
  const collapse = (label: string) => host.querySelector<HTMLButtonElement>('button[aria-label="' + label + '"]')!
  try {
    render()
    expect(host.querySelectorAll('nav a')).toHaveLength(11)
    expect(host.querySelectorAll('[aria-current="page"]')).toHaveLength(1)
    expect(host.querySelector('[aria-current="page"]')?.getAttribute('href')).toBe('/rentals/new')
    expect(offset()).toBe('var(--app-sidebar-width)')
    expect(collapse('Collapse navigation').getAttribute('aria-expanded')).toBe('true')
    act(() => collapse('Collapse navigation').click())
    expect(offset()).toBe('var(--app-sidebar-collapsed-width)')
    expect(collapse('Expand navigation').getAttribute('aria-expanded')).toBe('false')
    state.viewport = 'phone'
    render()
    expect(host.querySelector('aside')).toBeNull()
    expect(offset()).toBe('')
    state.viewport = 'tablet'
    state.role = 'Warehouse'
    render()
    expect(offset()).toBe('var(--app-sidebar-collapsed-width)')
    expect(host.querySelector('a[href="/finance"]')).toBeNull()
    expect(host.querySelectorAll('nav a')).toHaveLength(10)
    act(() => collapse('Expand navigation').click())
    state.viewport = 'desktop'
    render()
    expect(offset()).toBe('var(--app-sidebar-collapsed-width)')
  } finally {
    act(() => root.unmount())
    host.remove()
    localStorage.clear()
    document.documentElement.style.removeProperty('--shell-nav-w')
  }
})
