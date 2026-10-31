import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { canPerformOp, type OperationName } from '../rbac'
import type { SystemRole } from '../../types/database'

/**
 * OP-6, 26 Oct 2026 — the PERMISSIONS.md §3 grid for the four floor operations must say what `rbac`
 * does. It did not: the grid had Coordinator ✅ on all four while the code, the live write policies and
 * the action layer refused it (V-8, "exactly inverted"), and nothing noticed for seven weeks. B-3 says
 * the doc moves with the code; this is what makes that true for these four rows.
 *
 * Reading a cell: ✅ and "◐ W2" / "◐ W3" (a floor role completing the step with money hidden) mean the
 * role records the step; ✕, 👁, "◐ C9" (Coordinator: sees the stage, records nothing) and "◐ D2"
 * (Driver: read-only on trips) mean it does not.
 */
const GRID_COLUMNS: readonly SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']
const ROWS: ReadonlyArray<{ label: string; op: OperationName }> = [
  { label: '**Operations — Pack**', op: 'pack' },
  { label: '**Operations — Handover**', op: 'handover' },
  { label: '**Operations — Return & triage**', op: 'return' },
  { label: '**Operations — Reset**', op: 'reset' },
]

/**
 * Known disagreements that are the DOC's, recorded in PERMISSIONS.md V-8 and not for a test to settle.
 * Technician Pack: the grid says view-only (22 Jul, and the database agrees — no floor write policy names
 * Technician); `rbac.canPack` admits a Technician. When Babin rules, this entry goes and the test fails until
 * the grid or the code is changed to match. Not visible to this test, which compares grid to code only: the
 * database also refuses a Technician on Return and Reset, which the grid and `rbac` both allow (OP-6b).
 */
const UNRESOLVED = new Set(['pack:Technician'])

function recordsTheStep(cell: string): boolean {
  const c = cell.trim()
  return c === '✅' || c.startsWith('◐ W2') || c.startsWith('◐ W3')
}

function gridRow(markdown: string, label: string): string[] {
  const line = markdown.split('\n').find((l) => l.startsWith(`| ${label} |`))
  if (!line) throw new Error(`PERMISSIONS.md §3 has no row ${label}`)
  return line.split('|').slice(2, 2 + GRID_COLUMNS.length).map((c) => c.trim())
}

const md = readFileSync(fileURLToPath(new URL('../../../docs/PERMISSIONS.md', import.meta.url)), 'utf8')

describe('PERMISSIONS.md §3 floor rows say what rbac does', () => {
  for (const { label, op } of ROWS) {
    it(label.replace(/\*/g, ''), () => {
      const cells = gridRow(md, label)
      expect(cells).toHaveLength(GRID_COLUMNS.length)
      GRID_COLUMNS.forEach((role, i) => {
        if (UNRESOLVED.has(`${op}:${role}`)) return
        expect({ role, op, grid: recordsTheStep(cells[i] ?? '') }).toEqual({ role, op, grid: canPerformOp(role, op) })
      })
    })
  }

  it('still carries the one unresolved Technician cell, so a ruling has to remove it here', () => {
    const cells = gridRow(md, '**Operations — Pack**')
    expect(recordsTheStep(cells[GRID_COLUMNS.indexOf('Technician')] ?? '')).toBe(false)
    expect(canPerformOp('Technician', 'pack')).toBe(true)
  })

  it('Coordinator is not on the floor in §3, §3.1 C9 and §4.2', () => {
    for (const { label } of ROWS) expect(gridRow(md, label)[GRID_COLUMNS.indexOf('Coordinator')]).toMatch(/^◐ C9/)
    expect(md).toMatch(/\| \*\*C9\*\* \| Coordinator \| \*\*Not on the floor/)
    for (const cap of ['rental.pack', 'rental.pickup', 'rental.return', 'rental.reset']) {
      const row = md.split('\n').find((l) => l.startsWith(`| \`${cap}\``))
      expect(row, cap).toBeDefined()
      expect(row).not.toMatch(/\| C\+/)
    }
  })
})
