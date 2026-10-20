import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import { ErrorBanner } from '../../components/ui/StateViews'
import { useAuth } from '../../lib/auth'
import { useNetwork } from '../../lib/network'
import { canViewApprovalsQueue } from '../../lib/rbac'
import { useLoad } from '../../lib/queries/useLoad'
import { listPendingApprovals } from '../../lib/queries/approvals'
import { summarize } from '../../lib/approvals'

/**
 * **Today's one line about approvals** — "3 approvals are waiting for you",
 * with the way in.
 *
 * Absent, not disabled, for a role that cannot decide anything in the queue
 * (Law 6's absent-not-disabled), and absent when nothing is waiting: Today is
 * jobs, and an empty "0 approvals" row is noise (Page Standard). A failed read
 * is the opposite case — it draws a quiet inline error with Retry, because a
 * missing row would read as "nothing waiting" when the truth is "could not
 * check" (Law 16).
 *
 * Tap budget (R-39): Today → this row = 1 tap to the queue.
 */
export default function ApprovalsWaitingRow() {
  const { user } = useAuth()
  const online = useNetwork()
  const role = user?.role
  const allowed = role !== undefined && canViewApprovalsQueue(role)

  const load = useLoad(() => listPendingApprovals(role!), { enabled: allowed, key: role ?? '' })

  const summary = useMemo(() => {
    if (!user || !load.data) return null
    return summarize(load.data.items, { role: user.role, userId: user.id }, new Date(), online)
  }, [user, load.data, online])

  if (!allowed) return null

  if (load.error) {
    return (
      <div style={{ marginBottom: 'var(--sp-md, 12px)' }}>
        <ErrorBanner title="Could not check approvals" message={load.error} onRetry={load.reload} />
      </div>
    )
  }

  if (!summary || summary.waitingForYou === 0) return null

  const n = summary.waitingForYou
  return (
    <Link
      to="/approvals"
      className="tap"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        minHeight: 44,
        padding: '10px 16px',
        marginBottom: 'var(--sp-md, 12px)',
        borderRadius: 'var(--r-card)',
        background: 'color-mix(in srgb, var(--primary) 10%, var(--card))',
        border: '1px solid color-mix(in srgb, var(--primary) 30%, transparent)',
        color: 'var(--text)',
        fontSize: 'var(--t-meta, 13px)',
        textDecoration: 'none',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name="check" size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
        <span>
          <strong>
            <span className="font-mono tabular-nums">{n}</span> {n === 1 ? 'approval is' : 'approvals are'} waiting for you
          </strong>
          {summary.overdue > 0 && (
            <>
              {' — '}
              <span className="font-mono tabular-nums">{summary.overdue}</span> overdue
            </>
          )}
        </span>
      </span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--primary)', fontWeight: 600, flexShrink: 0 }}>
        Review <Icon name="arrow_right" size={14} />
      </span>
    </Link>
  )
}
