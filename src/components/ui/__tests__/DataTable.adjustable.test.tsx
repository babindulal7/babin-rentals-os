// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DataTable, type DataTableColumn } from '../DataTable'
import { clearTablePreferences, MAX_COL_WIDTH, MIN_COL_WIDTH } from '../useTablePreferences'

interface Row {
  id: string
  name: string
  sku: string
  rate: string
}

const columns: DataTableColumn<Row>[] = [
  { id: 'name', header: 'Equipment', cell: (r) => r.name, required: true },
  { id: 'sku', header: 'SKU', cell: (r) => r.sku },
  { id: 'rate', header: 'Daily Rate', cell: (r) => r.rate, align: 'right' },
]

const rows: Row[] = [
  { id: '1', name: 'ARRI Alexa Mini LF Cinema Camera Body', sku: 'CAM-001', rate: 'Rs 25,000' },
]

describe('DataTable adjustable layout (R-04 / #654)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('1280') ? true : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  })

  it('supports keyboard column resizing within bounds, density switching, column hiding, and reset', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    try {
      await act(async () => {
        root.render(
          <DataTable
            ariaLabel="Inventory test"
            tableId="inv-list"
            userScope="role-owner"
            columns={columns}
            rows={rows}
            getRowId={(r) => r.id}
          />,
        )
      })

      const resizeHandle = host.querySelector<HTMLDivElement>('[aria-label="Resize Equipment column"]')!
      expect(resizeHandle).not.toBeNull()

      await act(async () => {
        resizeHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
      })
      expect(resizeHandle.getAttribute('aria-valuenow')).toBe(String(MIN_COL_WIDTH))

      await act(async () => {
        resizeHandle.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
      })
      expect(resizeHandle.getAttribute('aria-valuenow')).toBe(String(MAX_COL_WIDTH))

      // Switch density to compact
      const compactBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Compact')!
      await act(async () => compactBtn.click())
      expect(host.querySelector('table')?.className).toContain('data-table--compact')

      // Open Columns menu and toggle SKU off; mandatory Equipment stays disabled
      const colsBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Columns')!
      await act(async () => colsBtn.click())
      const checkboxes = Array.from(host.querySelectorAll<HTMLInputElement>('.data-table__columns-menu input[type="checkbox"]'))
      expect(checkboxes[0]?.disabled).toBe(true)
      await act(async () => checkboxes[1]?.click())
      expect(host.textContent).not.toContain('CAM-001')

      // Preferences are stored without PII under non-PII key
      const keys = Object.keys(window.localStorage)
      expect(keys.some((k) => k.startsWith('babin:tbl:v1:role-owner:'))).toBe(true)

      // Reset layout restores hidden columns and default density
      const resetBtn = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Reset layout')!
      await act(async () => resetBtn.click())
      expect(host.textContent).toContain('CAM-001')

      clearTablePreferences('role-owner')
      expect(Object.keys(window.localStorage)).toHaveLength(0)
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })
})
