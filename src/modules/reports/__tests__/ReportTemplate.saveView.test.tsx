// @vitest-environment jsdom
/**
 * "Save view" on the shared report template. It used to confirm with a native
 * `alert()` and, on failure, say nothing at all. Success is now the toast and a
 * failure is an inline `role="alert"` line (Law 12).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { ToastProvider } from '../../../components/ui/Toast'
import type { CatalogReport } from '../catalog'

vi.mock('../../../lib/monitoring', () => ({ captureError: vi.fn() }))

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const { ReportTemplate } = await import('../ReportTemplate')

const REPORT: CatalogReport = {
  key: 'save-view-probe',
  name: 'Probe report',
  group: '01',
  route: null,
  projection: null,
  needs: 'No source exists for this report.',
}

let container: HTMLDivElement
let root: Root

async function mount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(
      <MemoryRouter>
        <ToastProvider>
          <ReportTemplate report={REPORT} />
        </ToastProvider>
      </MemoryRouter>,
    )
  })
}

const saveButton = () =>
  [...container.querySelectorAll('button')].find((b) => /Save view/.test(b.textContent ?? ''))

async function clickSave() {
  await act(async () => saveButton()?.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}

afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('ReportTemplate — Save view', () => {
  it('confirms with a toast, stores the view, and opens no native alert', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    await mount()
    await clickSave()

    expect(alertSpy).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('View saved')
    expect(document.body.textContent).toContain('Probe report')
    const stored = JSON.parse(localStorage.getItem('babin_saved_report_views') ?? '{}')
    expect(stored['save-view-probe']).toBeTruthy()
    expect(container.querySelector('[role="alert"]')).toBeNull()
  })

  it('shows an inline error, not a toast or a popup, when the browser refuses to store it', async () => {
    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {})
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    await mount()
    await clickSave()

    expect(alertSpy).not.toHaveBeenCalled()
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('The view was not saved')
    expect(document.body.textContent).not.toContain('View saved')
  })
})
