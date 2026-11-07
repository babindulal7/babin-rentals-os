// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { IntelCard } from '../IntelCard'
import { loadLinkedIntel } from '../../../data/linkedIntel'

vi.mock('../../../lib/device', () => ({ useCapability: () => ({ hasHover: true, reducedMotion: true }), useViewport: () => 'desktop' }))
vi.mock('../../intel/IntelTabbedDetail', () => ({ IntelTabbedDetail: ({ fallback }: { fallback: ReactNode }) => fallback }))
vi.mock('../../intel/IntelDetailExtras', () => ({ IntelDetailExtras: () => null }))
vi.mock('../../../data/linkedIntel', async importOriginal => ({ ...await importOriginal<typeof import('../../../data/linkedIntel')>(), loadLinkedIntel: vi.fn() }))
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

it('makes Open client primary, preserves New booking as secondary, and retries linked navigation with a named Back control', async () => {
  vi.mocked(loadLinkedIntel).mockRejectedValueOnce(new Error('private internals')).mockResolvedValueOnce({ entityType: 'rental', entityId: 'b1', title: 'B-1', subtitle: 'Anjali · Booked', groups: [{ title: 'Booking detail', fields: [{ label: 'Stage', value: 'Booked' }] }] })
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter><IntelCard entityType="client" entityId="c1" context="client-list" gateContext={{ role: 'Owner' }} glance={{ avatarLabel: 'AT', title: 'Anjali', primaryAction: { label: 'New booking', to: '/rentals/new' } }} detailTitle="Anjali" detail={[{ title: 'Current rentals', fields: [{ label: 'Rental', value: 'B-1', trigger: { label: 'Open booking', to: '/rentals/B-1' } }] }]}><span>Anjali</span></IntelCard></MemoryRouter>))
    await act(async () => host.querySelector<HTMLElement>('[data-intel-row]')!.focus())
    const card = () => document.querySelector<HTMLElement>('[data-intel-overlay]')!
    expect(card().querySelector('.intel-card-action')?.textContent).toBe('Open client')
    expect(card().querySelector('.intel-card-action')?.getAttribute('href')).toBe('/clients/c1')
    expect(card().querySelector('.intel-secondary-action')?.textContent).toBe('New booking')
    await act(async () => card().querySelector<HTMLAnchorElement>('.intel-detail-groups a')!.click())
    expect(card().querySelector('[role="alert"]')?.textContent).toContain('Your current preview is still here')
    expect(card().textContent).not.toContain('private internals')
    expect(card().querySelector('.intel-card-heading strong')?.textContent).toBe('Anjali')
    const retry = Array.from(card().querySelectorAll('button')).find(button => button.textContent === 'Retry linked record')!
    await act(async () => retry.click())
    expect(card().querySelector('.intel-card-record-type')?.textContent).toBe('Booking')
    expect(card().querySelector('.intel-card-heading strong')?.textContent).toBe('B-1')
    expect(card().querySelector('.intel-back-action')?.textContent).toContain('Back to Anjali')
    await act(async () => card().querySelector<HTMLButtonElement>('.intel-back-action')!.click())
    expect(card().querySelector('.intel-card-heading strong')?.textContent).toBe('Anjali')
    expect(card().querySelector('.intel-back-action')).toBeNull()
    await act(async () => card().querySelector<HTMLButtonElement>('[aria-label="Close Intel"]')!.click())
  } finally { await act(async () => root.unmount()); host.remove() }
})
