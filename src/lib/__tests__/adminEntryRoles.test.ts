/**
 * Admin entry points: the helpers in lib/rbac.ts, the screens they open, and the
 * PERMISSIONS §3 "Tools — Admin" rows (8 Dec 2026).
 *
 * Each `canView…Entry` helper must admit exactly the roles its screen admits, so a
 * link is never shown to a role whose screen refuses it. The sync tests below are
 * the tripwire: change one side without the other and they fail.
 */
import { describe, it, expect } from 'vitest'
import { canViewAuditLogEntry, canViewBackupRestoreEntry, canViewNumberingEntry } from '../rbac'
import { auditRestriction } from '../queries/audit'
import { backupRestriction } from '../queries/backup'
import { numberingRestriction, NUMBERING_READ_ROLES } from '../queries/numbering'
import type { SystemRole } from '../../types/database'

const ALL: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client']

/** Audit Log and Audit Settings: the database admits these three only (0018). */
const AUDIT: SystemRole[] = ['Owner', 'Admin', 'Manager']
/** Backup & Restore: Owner and Admin (0031 `backup_logs_select`). */
const BACKUP: SystemRole[] = ['Owner', 'Admin']
/** Numbering Sequences: PERMISSIONS §3 grid (Owner ✅; Admin, Manager, Accounts 👁). */
const NUMBERING: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Accounts']

describe('admin entry helpers (PERMISSIONS §3 Tools — Admin)', () => {
  it.each(ALL)('audit log entry for %s', (role) => {
    expect(canViewAuditLogEntry(role)).toBe(AUDIT.includes(role))
  })

  it.each(ALL)('backup and restore entry for %s', (role) => {
    expect(canViewBackupRestoreEntry(role)).toBe(BACKUP.includes(role))
  })

  it.each(ALL)('numbering entry for %s', (role) => {
    expect(canViewNumberingEntry(role)).toBe(NUMBERING.includes(role))
  })

  it.each(ALL)('the audit screen admits the same roles as its entry (%s)', (role) => {
    expect(auditRestriction(role).restricted).toBe(!canViewAuditLogEntry(role))
  })

  it.each(ALL)('the backup screen admits the same roles as its entry (%s)', (role) => {
    expect(backupRestriction(role).restricted).toBe(!canViewBackupRestoreEntry(role))
  })

  it.each(ALL)('the numbering screen admits the same roles as its entry (%s)', (role) => {
    expect(numberingRestriction(role).restricted).toBe(!canViewNumberingEntry(role))
  })

  it('the numbering screen list is the PERMISSIONS §3 list', () => {
    expect([...NUMBERING_READ_ROLES].sort()).toEqual([...NUMBERING].sort())
  })

  it('a session with no role yet is refused by every admin screen', () => {
    expect(auditRestriction(undefined).restricted).toBe(true)
    expect(backupRestriction(undefined).restricted).toBe(true)
    expect(numberingRestriction(undefined).restricted).toBe(true)
  })
})
