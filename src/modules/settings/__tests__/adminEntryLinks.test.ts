/**
 * Settings ▸ System ▸ Administration and Controls & logs: which admin links each role
 * is shown (8 Dec 2026).
 *
 * A link that opens a page the role's session is refused is a dead end, so the link is
 * removed for that role. The expected sets are written out here, so a later edit to one
 * of the gates in lib/rbac.ts moves a link only by failing this test first.
 */
import { describe, it, expect } from 'vitest'
import { SYSTEM_SECTIONS } from '../sections/System'
import { fieldVisibleTo } from '../sections/shared'
import type { SystemRole } from '../../../types/database'

const visibleLabels = (role: SystemRole | undefined, sectionKey: string): string[] => {
  const section = SYSTEM_SECTIONS.find((s) => s.key === sectionKey)
  if (!section) throw new Error(`no System section named ${sectionKey}`)
  return section.fields.filter((f) => fieldVisibleTo(f, role)).map((f) => f.label)
}

const AUDIT_AND_BACKUP_AND_NUMBERING = ['Audit Log', 'Activity Log', 'Audit Settings', 'Numbering Sequences', 'Backup & Restore']

describe('Settings ▸ System ▸ Administration links by role', () => {
  it('Owner sees every administration link', () => {
    expect(visibleLabels('Owner', 'admin')).toEqual([...AUDIT_AND_BACKUP_AND_NUMBERING, 'Documents'])
  })

  it('Admin sees the audit links, numbering and backup', () => {
    expect(visibleLabels('Admin', 'admin')).toEqual([...AUDIT_AND_BACKUP_AND_NUMBERING, 'Documents'])
  })

  it('Manager sees the audit links and numbering, not backup', () => {
    expect(visibleLabels('Manager', 'admin')).toEqual(['Audit Log', 'Activity Log', 'Audit Settings', 'Numbering Sequences', 'Documents'])
  })

  it('Accounts sees numbering only (the audit screens refuse Accounts today)', () => {
    expect(visibleLabels('Accounts', 'admin')).toEqual(['Numbering Sequences', 'Documents'])
  })

  it.each(['Warehouse', 'Coordinator', 'Technician', 'Driver', 'Client'] as const)('%s sees Documents only', (role) => {
    expect(visibleLabels(role, 'admin')).toEqual(['Documents'])
  })

  it('a session with no role yet sees Documents only', () => {
    expect(visibleLabels(undefined, 'admin')).toEqual(['Documents'])
  })

  it('Controls & logs keeps Data access levels for everyone and Audit trail for the audit roles', () => {
    for (const role of ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client'] as const) {
      const labels = visibleLabels(role, 'controls')
      expect(labels).toContain('Data access levels')
      expect(labels.includes('Audit trail')).toBe(['Owner', 'Admin', 'Manager'].includes(role))
    }
  })

  it('a row without a visibleTo rule is shown to everyone, including a session with no role', () => {
    const plain = { label: 'Plain', note: '' }
    expect(fieldVisibleTo(plain, undefined)).toBe(true)
    expect(fieldVisibleTo(plain, 'Warehouse')).toBe(true)
  })
})
