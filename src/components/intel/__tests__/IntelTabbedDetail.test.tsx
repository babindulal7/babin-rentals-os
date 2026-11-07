// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { IntelTabbedDetail } from '../IntelTabbedDetail'
import { loadClientPreview, loadInvoicePreview } from '../../../lib/smartHoverLoaders'
import type { ClientPreview } from '../../smart-hover/previewTypes'

vi.mock('../../../lib/smartHoverLoaders', () => ({
  loadClientPreview: vi.fn(), loadEquipmentPreview: vi.fn(), loadRentalPreview: vi.fn(),
  loadDocumentPreview: vi.fn(), loadInvoicePreview: vi.fn(), loadPaymentPreview: vi.fn(),
}))
vi.mock('../IntelDetailExtras', () => ({ IntelDetailExtras: () => <textarea aria-label="Draft note" /> }))
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true
afterEach(() => { vi.clearAllMocks(); Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }) })

const preview: ClientPreview = { id: 'c1', name: 'Anjali Thapa', clientNo: 'C-1', restricted: false, current: [], history: [], notes: [], finance: { outstandingPaisa: 93456700, revenuePaisa: 0, avgPaisa: 0, creditLimitPaisa: 0 } }

it.each(['Warehouse', 'Technician', 'Driver', 'Client'] as const)('shows a restricted state without requesting invoice data for %s', async role => {
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter><IntelTabbedDetail entityType="invoice" entityId="inv1" context="documents" gateContext={{ role }} onFollow={vi.fn()} fallback={<p>Old amounts</p>} /></MemoryRouter>))
    expect(host.textContent).toContain('restricted for your role')
    expect(host.textContent).not.toContain('Old amounts')
    expect(loadInvoicePreview).not.toHaveBeenCalled()
    expect(host.querySelector('button')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove() }
})

it('offers a retry without exposing backend errors or treating a failed load as empty history', async () => {
  vi.mocked(loadClientPreview).mockRejectedValueOnce(new Error('private SQL internals')).mockResolvedValueOnce(preview)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter><IntelTabbedDetail entityType="client" entityId="c1" context="client-list" gateContext={{ role: 'Warehouse' }} onFollow={vi.fn()} fallback={<p>Stale fallback</p>} /></MemoryRouter>))
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not load')
    expect(host.textContent).not.toContain('private SQL')
    expect(host.textContent).not.toContain('Stale fallback')
    expect(host.textContent).not.toContain('No past rentals')
    await act(async () => host.querySelector<HTMLButtonElement>('button')!.click())
    expect(loadClientPreview).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[aria-label="Client summary"]')?.textContent).toContain('Open bookings0')
    expect(host.textContent).not.toContain('Anjali Thapa') // identity belongs to the persistent shell
    expect(host.textContent).not.toContain('9,34,567')
    expect(host.textContent).not.toContain('Outstanding')
    expect(host.querySelector('[role="alert"]')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove() }
})

it('shows loading without empty or fallback data, and ignores a response after going offline', async () => {
  let resolve: (value: ClientPreview) => void = () => undefined
  vi.mocked(loadClientPreview).mockImplementationOnce(() => new Promise(done => { resolve = done }))
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter><IntelTabbedDetail entityType="client" entityId="c1" context="client-list" gateContext={{ role: 'Owner' }} onFollow={vi.fn()} fallback={<p>Stale fallback</p>} /></MemoryRouter>))
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(host.textContent).not.toContain('Stale fallback')
    await act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    await act(async () => resolve(preview))
    expect(host.textContent).toContain('You’re offline')
    expect(host.querySelector('[aria-label="Client summary"]')).toBeNull()
  } finally { await act(async () => root.unmount()); host.remove() }
})

it('preserves a typed note through offline, failed refresh and retry', async () => {
  vi.mocked(loadClientPreview).mockResolvedValueOnce(preview).mockRejectedValueOnce(new Error('Refresh failed')).mockResolvedValueOnce(preview)
  const host = document.createElement('div'); document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => root.render(<MemoryRouter><IntelTabbedDetail entityType="client" entityId="c1" context="client-list" gateContext={{ role: 'Owner' }} onFollow={vi.fn()} fallback={null} /></MemoryRouter>))
    await act(async () => Array.from(host.querySelectorAll<HTMLButtonElement>('[role="tab"]')).find(tab => tab.textContent?.startsWith('Notes'))!.click())
    const note = host.querySelector<HTMLTextAreaElement>('[aria-label="Draft note"]')!
    note.value = 'Keep this unsaved note'
    await act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
      window.dispatchEvent(new Event('offline'))
    })
    expect(host.textContent).toContain('Showing last loaded details')
    expect(host.querySelector('textarea')).toBe(note)
    await act(async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      window.dispatchEvent(new Event('online'))
    })
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Could not refresh')
    expect(host.querySelector('textarea')).toBe(note)
    expect(note.value).toBe('Keep this unsaved note')
    await act(async () => Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Retry details')!.click())
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.querySelector('textarea')).toBe(note)
    expect(note.value).toBe('Keep this unsaved note')
  } finally { await act(async () => root.unmount()); host.remove() }
})
