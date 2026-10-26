import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * OP-6, 26 Oct 2026 — the five floor routes must each be wrapped in `OperationRoleGate`.
 *
 * The behaviour of the gate is driven in `operationRoutes.test.tsx`; this pins the wiring that those tests
 * cannot see, because they mount the gate themselves rather than through the router. A source-level check is
 * crude on purpose: it fails the moment someone adds a sixth floor route, or unwraps one, and says which.
 */
const app = readFileSync(fileURLToPath(new URL('../../../App.tsx', import.meta.url)), 'utf8')

const ROUTES: ReadonlyArray<{ path: string; surface: string; workspace: string }> = [
  { path: '/rentals/:bookingNo/packing', surface: 'Pack', workspace: 'PackingWorkspace' },
  { path: '/rentals/:bookingNo/handover', surface: 'Handover', workspace: 'HandoverWorkspace' },
  { path: '/rentals/:bookingNo/return', surface: 'Return', workspace: 'ReturnWorkspace' },
  { path: '/rentals/:bookingNo/reset', surface: 'Reset', workspace: 'ResetWorkspace' },
  { path: '/rentals/:bookingNo/evidence', surface: 'Evidence', workspace: 'EvidenceWorkspace' },
]

describe('every floor route is behind the role gate', () => {
  for (const { path, surface, workspace } of ROUTES) {
    it(`${path} wraps ${workspace} in <OperationRoleGate surface="${surface}">`, () => {
      expect(app).toContain(`path="${path}"`)
      expect(app).toContain(`<OperationRoleGate surface="${surface}"><${workspace} /></OperationRoleGate>`)
    })
  }

  it('no floor workspace is mounted by a route without the gate', () => {
    for (const { workspace } of ROUTES) {
      const mounts = app.split(`<${workspace} />`).length - 1
      const gated = app.split(`<OperationRoleGate`).filter((chunk) => chunk.includes(`><${workspace} /></OperationRoleGate>`)).length
      expect({ workspace, mounts }).toEqual({ workspace, mounts: gated })
    }
  })

  it('imports the gate it uses, once', () => {
    expect(app.match(/import \{ OperationRoleGate \} from '\.\/modules\/operations\/OperationRoleGate'/g)).toHaveLength(1)
  })
})
