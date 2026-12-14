import { describe, it, expect, vi, beforeEach } from 'vitest'

const { logAuditEventMock } = vi.hoisted(() => ({
  logAuditEventMock: vi.fn(),
}))

vi.mock('../audit', () => ({
  logAuditEvent: logAuditEventMock,
}))

const maybeSingle = vi.fn()
vi.mock('../supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => maybeSingle() }) }) }),
  },
}))

import { recordLogin, recordLogout, authEventLabel } from '../authAudit'

/** Lets the fire-and-forget role read and the audit write settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('authAudit', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    logAuditEventMock.mockResolvedValue({ ok: true })
    maybeSingle.mockResolvedValue({ data: null, error: null })
  })

  it('recordLogin emits auth.login audit event', async () => {
    recordLogin('usr-1', '2026-11-26T00:00:00Z')
    await settle()
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        eventClass: 'session',
        category: 'Authentication',
        module: 'Authentication',
        action: 'Login',
        tableName: 'auth.sessions',
        recordId: 'usr-1',
        actorId: 'usr-1',
        newValues: { event: 'auth.login' },
      }),
    )
  })

  it('recordLogout is a no-op when userId is null and resolves when audit completes', async () => {
    await recordLogout(null)
    expect(logAuditEventMock).not.toHaveBeenCalled()

    await recordLogout('usr-1', null, 500)
    expect(logAuditEventMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'Logout',
        recordId: 'usr-1',
        newValues: { event: 'auth.logout' },
      }),
    )
  })

  // #575 recovery (archived #498): the audit rows name the actor role, read
  // from the staff row (users.primary_role), never from JWT metadata.
  it('writes the Login row with the signed-in role read from the staff row', async () => {
    maybeSingle.mockResolvedValue({ data: { primary_role: 'Owner' }, error: null })
    recordLogin('owner-1', 'stamp-login-1')
    await settle()
    expect(logAuditEventMock).toHaveBeenCalledTimes(1)
    expect(logAuditEventMock.mock.calls[0]?.[0]).toMatchObject({
      action: 'Login',
      actorId: 'owner-1',
      recordId: 'owner-1',
      actorRole: 'Owner',
      newValues: { event: 'auth.login' },
    })
  })

  it('writes the Logout row with the leaving role passed by the caller, without a staff-row read', async () => {
    await recordLogout('admin-1', 'Admin', 500)
    expect(maybeSingle).not.toHaveBeenCalled()
    expect(logAuditEventMock.mock.calls[0]?.[0]).toMatchObject({
      action: 'Logout',
      actorId: 'admin-1',
      actorRole: 'Admin',
      newValues: { event: 'auth.logout' },
    })
  })

  it('writes the Logout row with the role read from the staff row when no role is passed', async () => {
    maybeSingle.mockResolvedValue({ data: { primary_role: 'Admin' }, error: null })
    await recordLogout('admin-1')
    expect(maybeSingle).toHaveBeenCalledTimes(1)
    expect(logAuditEventMock.mock.calls[0]?.[0]).toMatchObject({
      action: 'Logout',
      actorId: 'admin-1',
      actorRole: 'Admin',
      newValues: { event: 'auth.logout' },
    })
  })

  it('still writes the row, with a null role, when the role cannot be read', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'read refused' } })
    await recordLogout('owner-2')
    expect(logAuditEventMock).toHaveBeenCalledTimes(1)
    expect(logAuditEventMock.mock.calls[0]?.[0]).toMatchObject({
      action: 'Logout',
      actorRole: null,
    })
  })

  it('authEventLabel names only the codes this file writes', () => {
    expect(authEventLabel('auth.login')).toBe('Login')
    expect(authEventLabel('auth.logout')).toBe('Logout')
    expect(authEventLabel('auth.other')).toBeNull()
    expect(authEventLabel(undefined)).toBeNull()
  })
})
