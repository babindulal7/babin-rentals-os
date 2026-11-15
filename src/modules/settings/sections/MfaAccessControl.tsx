import { useCallback, useEffect, useRef, useState } from 'react'
import { resetStaffMfa } from '../../../actions/auth/resetStaffMfa'
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog'
import { Button } from '../../../components/ui/Page'
import { useAuth } from '../../../lib/auth'
import { listStaffMfaState, type StaffMfaState } from '../../../lib/queries/mfa'
import { IS_MOCK } from '../../../lib/supabase'

const ADMIN_ROLES = new Set(['Owner', 'Admin'])
const ADMIN_RESET_ROLES = new Set(['Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver'])

export function MfaAccessControl() {
  const { user, mfa } = useAuth()
  const [staff, setStaff] = useState<StaffMfaState[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [resetTarget, setResetTarget] = useState<StaffMfaState | null>(null)
  const [resetting, setResetting] = useState(false)
  const mounted = useRef(true)
  const signedInId = user?.id ?? null

  useEffect(() => () => { mounted.current = false }, [])

  const refresh = useCallback(async () => {
    if (!signedInId || IS_MOCK) return
    setLoading(true)
    setError(null)
    try {
      const rows = await listStaffMfaState()
      if (mounted.current) setStaff(rows)
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Could not check two-step sign-in status.')
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [signedInId])

  useEffect(() => { void refresh() }, [refresh])

  const confirmReset = useCallback(async () => {
    if (!resetTarget?.factorId) return
    setResetting(true)
    setError(null)
    try {
      await resetStaffMfa({ userId: resetTarget.userId, factorId: resetTarget.factorId })
      if (mounted.current) setResetTarget(null)
      await refresh()
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'The authenticator could not be reset.')
    } finally {
      if (mounted.current) setResetting(false)
    }
  }, [refresh, resetTarget])

  if (!user) return null
  if (IS_MOCK) return <p>Two-step sign-in is unavailable in demo mode.</p>

  const canManage = ADMIN_ROLES.has(user.role)
  const visibleStaff = canManage ? staff : staff.filter((row) => row.userId === user.id)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)', width: '100%' }}>
      {loading && <p role="status">Checking two-step sign-in…</p>}
      {!loading && visibleStaff.length === 0 && !error && <p>No money-visible staff accounts were found.</p>}
      {!loading && visibleStaff.map((person) => {
        const enrolled = Boolean(person.factorId && person.enrolledAt)
        const mayReset = person.userId !== user.id && enrolled
          && (user.role === 'Owner' || (user.role === 'Admin' && ADMIN_RESET_ROLES.has(person.role)))
        return (
          <div key={person.userId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--sp-sm)', flexWrap: 'wrap' }}>
            <span>
              {canManage && <strong>{person.name} · {person.role}: </strong>}
              <span>{enrolled ? `On since ${new Date(person.enrolledAt!).toLocaleDateString()}` : 'Not set up'}</span>
            </span>
            {mayReset && (
              <Button variant="danger" size="sm" onClick={() => setResetTarget(person)}>
                Reset authenticator
              </Button>
            )}
          </div>
        )
      })}
      {mfa?.required && <p role="status">Verify your authenticator to continue this session.</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="ghost" size="sm" onClick={() => void refresh()}>Retry</Button>
        </p>
      )}
      <ConfirmDialog
        isOpen={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        onConfirm={() => void confirmReset()}
        title="Reset authenticator?"
        description={resetTarget ? `${resetTarget.name} will need to enroll an authenticator again before viewing or changing money.` : undefined}
        confirmLabel="Reset authenticator"
        variant="danger"
        isSubmitting={resetting}
      />
    </div>
  )
}
