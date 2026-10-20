import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader, KpiStrip, cardStyle } from '../../components/ui/Page'
import type { Kpi } from '../../components/ui/Page'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { BsAdDate } from '../../components/ui/BsAdDate'
import { ErrorBanner } from '../../components/ui/StateViews'
import { PageBody } from '../../components/ui/PageBody'
import { useToast } from '../../components/ui/Toast'
import { formatMoney } from '../../lib/money'
import { useAuth } from '../../lib/auth'
import { useNetwork } from '../../lib/network'
import { canViewApprovalsQueue } from '../../lib/rbac'
import { useLoad } from '../../lib/queries/useLoad'
import { listPendingApprovals } from '../../lib/queries/approvals'
import { setExpenseStatus } from '../../lib/queries/finance'
import {
  APPROVAL_SOURCE_LABEL,
  OVERDUE_AFTER_HOURS,
  ageLabel,
  decidesInRow,
  isOverdue,
  standingFor,
  summarize,
  type ApprovalItem,
  type ApprovalSource,
} from '../../lib/approvals'

/**
 * **Approvals** — everything waiting for somebody to say yes, in one place.
 *
 * A read model over the approval states the product already has (see
 * `lib/approvals` for what it is not and which sources are left out and why).
 * The page decides nothing: the one in-row decision, an expense, goes through
 * `setExpenseStatus` (compare-and-set); every other row opens the screen that
 * already carries its evidence.
 *
 * Page Standard type: **Work**. Three KPIs (the standard's ceiling is four, and a
 * fourth — "decided today" — has no honest source: purchase requests and
 * expenses record no decision time). One list, oldest first.
 */

const FILTER_ALL = 'all'
type Filter = typeof FILTER_ALL | ApprovalSource

const RESTRICTED_REASON =
  'The approvals queue lists spend and charges that are waiting to be signed. It is open to the Owner, Managers, Admins and Accounts.'

export default function ApprovalsQueue() {
  const { user } = useAuth()
  const online = useNetwork()
  const { showSuccessToast } = useToast()
  const role = user?.role
  const allowed = role !== undefined && canViewApprovalsQueue(role)

  const [filter, setFilter] = useState<Filter>(FILTER_ALL)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ title: string; message: string } | null>(null)
  const [rejecting, setRejecting] = useState<ApprovalItem | null>(null)

  const load = useLoad(() => listPendingApprovals(role!), { enabled: allowed, key: role ?? '' })
  const items = useMemo(() => load.data?.items ?? [], [load.data])
  const sources = load.data?.sources ?? []

  /* Ages are measured from when the list was read, so a stale list says how stale
     it is rather than silently drifting forward. */
  const now = useMemo(() => load.lastFetchedAt ?? new Date(), [load.lastFetchedAt])
  const actor = useMemo(() => (user ? { role: user.role, userId: user.id } : null), [user])

  const summary = useMemo(
    () => (actor ? summarize(items, actor, now, online) : { waitingForYou: 0, waitingOnOthers: 0, overdue: 0 }),
    [items, actor, now, online],
  )

  const shown = filter === FILTER_ALL ? items : items.filter((i) => i.source === filter)

  const decide = useCallback(
    async (item: ApprovalItem, to: 'Approved' | 'Rejected') => {
      setBusyKey(item.key)
      setBanner(null)
      try {
        await setExpenseStatus(item.id, 'Pending Approval', to)
        load.reload()
        showSuccessToast(`${item.ref} ${to === 'Approved' ? 'approved' : 'rejected'}`)
      } catch (e) {
        setBanner({
          title: `${item.ref} was not changed`,
          message: e instanceof Error ? e.message : String(e),
        })
      } finally {
        setBusyKey(null)
      }
    },
    [load, showSuccessToast],
  )

  const kpis: Kpi[] = [
    {
      label: 'Waiting for you',
      value: String(summary.waitingForYou),
      icon: 'check',
      accent: summary.waitingForYou > 0 ? 'primary' : 'neutral',
      zeroExplanation: 'Nothing is waiting on you right now.',
    },
    {
      label: 'Waiting on others',
      value: String(summary.waitingOnOthers),
      icon: 'users',
      accent: 'neutral',
      note: 'Items you raised yourself, items above your rank, or any item while you are offline.',
    },
    {
      label: `Overdue (${OVERDUE_AFTER_HOURS} h+)`,
      value: String(summary.overdue),
      icon: 'clock',
      accent: summary.overdue > 0 ? 'warn' : 'neutral',
      note: `Raised ${OVERDUE_AFTER_HOURS} hours ago or more and still pending. Nothing escalates by itself.`,
    },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
      <PageHeader
        icon="check"
        title="Approvals"
        description="Spend and charges waiting to be signed, oldest first."
      />

      <PageBody
        restricted={!allowed}
        restrictedReason={RESTRICTED_REASON}
        restrictedRequiredRole="Owner, Manager, Admin or Accounts"
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        hasRows={items.length > 0}
        empty={items.length === 0}
        noun="approvals"
        skeleton="table"
        emptyTitle="Nothing is waiting for approval"
        emptyMessage="Expenses, purchase requests and damage charges appear here the moment they are submitted."
      >
        <KpiStrip items={kpis} columns={3} />

        {sources.length > 1 && (
          <div role="group" aria-label="Filter by what is waiting" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <FilterChip active={filter === FILTER_ALL} onClick={() => setFilter(FILTER_ALL)} label={`All ${items.length}`} />
            {sources.map((s) => (
              <FilterChip
                key={s}
                active={filter === s}
                onClick={() => setFilter(s)}
                label={`${APPROVAL_SOURCE_LABEL[s]} ${items.filter((i) => i.source === s).length}`}
              />
            ))}
          </div>
        )}

        {banner && <ErrorBanner title={banner.title} message={banner.message} />}

        {shown.length === 0 ? (
          <div style={{ ...cardStyle, padding: 16, color: 'var(--text2)', fontSize: 'var(--t-meta)' }}>
            Nothing under this filter. <button type="button" className="tap" onClick={() => setFilter(FILTER_ALL)} style={linkButton}>Show all</button>
          </div>
        ) : (
          <ul aria-label="Pending approvals" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)' }}>
            {shown.map((item) => (
              <ApprovalRow
                key={item.key}
                item={item}
                now={now}
                standing={actor ? standingFor(item, actor, online) : { kind: 'others', reason: 'Sign in to act on this.' }}
                busy={busyKey === item.key}
                onApprove={() => void decide(item, 'Approved')}
                onReject={() => setRejecting(item)}
              />
            ))}
          </ul>
        )}

        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 'var(--t-meta)', lineHeight: 1.5 }}>
          Not in this queue yet: timesheets, late-fee waivers and stock transfers. They have no approval the app can read
          or act on today, so listing them here would be guessing.
        </p>
      </PageBody>

      <ConfirmDialog
        isOpen={rejecting !== null}
        onClose={() => setRejecting(null)}
        onConfirm={() => {
          const item = rejecting
          setRejecting(null)
          if (item) void decide(item, 'Rejected')
        }}
        title={rejecting ? `Reject ${rejecting.ref}?` : 'Reject?'}
        description="The expense moves to Rejected and cannot be approved afterwards."
        confirmLabel="Reject"
        variant="danger"
      />
    </div>
  )
}

const linkButton = {
  background: 'none',
  border: 'none',
  padding: 0,
  color: 'var(--primary)',
  cursor: 'pointer',
  font: 'inherit',
  textDecoration: 'underline',
} as const

function FilterChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="tap"
      aria-pressed={active}
      onClick={onClick}
      style={{
        minHeight: 44,
        padding: '0 14px',
        borderRadius: 'var(--r-btn)',
        border: '1px solid var(--border)',
        background: active ? 'var(--select-bg)' : 'transparent',
        color: active ? 'var(--select-fg)' : 'var(--text2)',
        fontSize: 'var(--t-meta)',
        fontWeight: active ? 600 : 500,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  )
}

function ApprovalRow({
  item,
  now,
  standing,
  busy,
  onApprove,
  onReject,
}: {
  item: ApprovalItem
  now: Date
  standing: ReturnType<typeof standingFor>
  busy: boolean
  onApprove: () => void
  onReject: () => void
}) {
  const overdue = isOverdue(item, now)
  const canDecideHere = standing.kind === 'yours' && decidesInRow(item.source)

  return (
    <li style={{ ...cardStyle, padding: 14, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text2)' }}>{APPROVAL_SOURCE_LABEL[item.source]}</span>
          <span className="font-mono" style={{ fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>{item.ref}</span>
          {overdue && (
            <span style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--warn-text)' }}>
              Overdue · raised {ageLabel(item.raisedAtAd, now)} ago
            </span>
          )}
        </div>
        <div style={{ fontSize: 'var(--t-ui)', fontWeight: 600, color: 'var(--text)', overflowWrap: 'anywhere' }}>{item.title}</div>
        <div style={{ fontSize: 'var(--t-meta)', color: 'var(--text2)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <span>{item.detail}</span>
          <span>Raised by {item.raisedBy ?? 'Unknown'}</span>
          {!overdue && <span>{ageLabel(item.raisedAtAd, now)} ago</span>}
          <BsAdDate date={item.raisedAtAd} layout="inline" />
        </div>
        {standing.kind === 'others' && (
          <div style={{ fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>{standing.reason}</div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="font-mono tabular-nums" style={{ fontSize: 'var(--t-ui)', fontWeight: 600, color: 'var(--text)' }}>
          {item.amount === null ? 'Amount not entered' : formatMoney(item.amount)}
        </span>
        {canDecideHere ? (
          <>
            <Button size="sm" variant="primary" icon="check" disabled={busy} onClick={onApprove} aria-label={`Approve ${item.ref}`}>
              Approve
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={onReject} aria-label={`Reject ${item.ref}`}>
              Reject
            </Button>
          </>
        ) : null}
        <Link
          to={item.href}
          className="tap"
          aria-label={`Open ${item.ref}`}
          style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 8px', color: 'var(--primary)', fontSize: 'var(--t-meta)', fontWeight: 600 }}
        >
          {standing.kind === 'yours' && !decidesInRow(item.source) ? 'Review and decide' : 'Open'}
        </Link>
      </div>
    </li>
  )
}
