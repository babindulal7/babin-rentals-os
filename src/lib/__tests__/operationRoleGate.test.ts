import { describe, it, expect } from 'vitest'
import { operationRoleGate, type FloorSurface } from '../operationsShell'
import { canPerformOp, canPerformOperations, type OperationName } from '../rbac'
import type { SystemRole } from '../../types/database'

/**
 * OP-6, 26 Oct 2026 — one question, "may THIS ROLE work this floor screen?", asked by the queue rows,
 * the pop-up, the docked panel, the five routes and the Booking Detail menu. It adds no rule of its own:
 * every answer is `rbac`'s, so the screens can never again offer what the action layer refuses.
 */
const ROLES: readonly SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']
const OPERATIONS = ['Pack', 'Handover', 'Return', 'Reset'] as const

describe('operationRoleGate agrees with rbac for every role and every operation', () => {
  for (const role of ROLES) {
    for (const surface of OPERATIONS) {
      it(`${role} · ${surface}`, () => {
        expect(operationRoleGate(role, surface).allowed).toBe(canPerformOp(role, surface.toLowerCase() as OperationName))
      })
    }
    it(`${role} · Evidence follows the coarse floor gate`, () => {
      expect(operationRoleGate(role, 'Evidence').allowed).toBe(canPerformOperations(role))
    })
  }
})

describe('Coordinator is not on the floor', () => {
  const surfaces: readonly FloorSurface[] = [...OPERATIONS, 'Evidence']

  it('is refused all five floor screens, each with a reason', () => {
    for (const surface of surfaces) {
      const gate = operationRoleGate('Coordinator', surface)
      expect(gate.allowed).toBe(false)
      expect(gate.reason).toContain('Your role (Coordinator)')
    }
  })

  it('keeps the wording the Booking Detail menu already showed', () => {
    expect(operationRoleGate('Coordinator', 'Pack').reason).toBe('Your role (Coordinator) does not have permission to perform Packing.')
    expect(operationRoleGate('Coordinator', 'Reset').reason).toBe('Your role (Coordinator) does not have permission to perform Cleaning & Reset.')
    expect(operationRoleGate('Coordinator', 'Return').reason).toBe('Your role (Coordinator) does not have permission to perform Return & Inspection.')
  })
})

describe('the rest of the answer', () => {
  it('has no reason when the role may work the screen', () => {
    expect(operationRoleGate('Warehouse', 'Pack')).toEqual({ allowed: true, reason: null })
    expect(operationRoleGate('Owner', 'Handover')).toEqual({ allowed: true, reason: null })
  })

  it('refuses nobody-signed-in, and says so', () => {
    for (const role of [null, undefined] as const) {
      expect(operationRoleGate(role, 'Pack')).toEqual({ allowed: false, reason: 'Your role (not signed in) does not have permission to perform Packing.' })
    }
  })

  it('does not change who a Technician is: Pack, Return, Reset yes, Handover no (17 Oct per-operation grants)', () => {
    expect(OPERATIONS.map((s) => operationRoleGate('Technician', s).allowed)).toEqual([true, false, true, true])
  })

  it('names the Evidence workspace in its own words', () => {
    expect(operationRoleGate('Coordinator', 'Evidence').reason).toBe('Your role (Coordinator) does not have permission to use the Evidence workspace.')
  })
})
