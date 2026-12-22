// =============================================================================
// src/modules/today/RoleTaskCockpit.tsx — Role-Specific Tasks & Cockpit (T5-11)
//
// Rulings:
//   - W61: The first screen depends on the role:
//       Warehouse/Technician — today's pack, handover, return and reset queue (returns before 06:00 first, W31)
//       Coordinator — online requests, quotes waiting, today's pickups/returns, late
//       Accounts — payments due, who owes, closing
//       Manager — approvals, late/blocked, today's movements
//       Owner (W79) — approvals waiting, today's money (collected, owed, deposits held), late/blocked/damaged, business pulse
//   - W31: Returns arrive early morning, before 6 AM — highlighted and sorted first.
//   - W79: Owner's first screen: approvals waiting, today's money, late/blocked/damaged, business pulse.
//   - Law 6: Floor roles never get a money block or receive monetary figures.
//   - Law 16: Five screen states (loading, empty, error, restricted, offline).
//   - Tap budget: 1 tap to first task from the dashboard.
// =============================================================================

import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon, { type IconName } from '../../components/ui/Icon'
import { useAuth } from '../../lib/auth'
import { canViewMoney } from '../../lib/rbac'
import { formatMoney } from '../../lib/money'
import { URL_KEY } from '../../data/operations'
import { useDomainEvent } from '../../events/useDomainEvent'
import { EVENT_TYPES } from '../../events/eventBus'
import {
  fetchRoleTaskMetrics,
  type RoleTaskMetrics,
} from '../../lib/queries/roleTasks'

/** OS-BUG-04: a figure with no live source (or a failed read) is "—" and says so; it is never a typed number. */
const NOT_MEASURED = '—'
const NOT_MEASURED_NOTE = 'Not measured yet — Not tracked because no live data source is connected for this figure.'
const num = (n: number | null | undefined): number | string => (n === null || n === undefined ? NOT_MEASURED : n)
const positive = (n: number | null | undefined): boolean => n !== null && n !== undefined && n > 0
const sumOf = (...n: Array<number | null | undefined>): number | string =>
  n.some((x) => x === null || x === undefined) ? NOT_MEASURED : (n as number[]).reduce((a, b) => a + b, 0)
const money = (p: Parameters<typeof formatMoney>[0] | null | undefined): string => (p === null || p === undefined ? NOT_MEASURED : formatMoney(p))

interface TaskCardProps {
  title: string
  count: number | string
  subtitle: string
  actionLabel: string
  actionPath: string
  icon: IconName
  badge?: string | undefined
  badgeTone?: 'warning' | 'danger' | 'success' | 'info' | undefined
  isFloorVerb?: boolean | undefined
}

function TaskCard({
  title,
  count,
  subtitle,
  actionLabel,
  actionPath,
  icon,
  badge,
  badgeTone = 'warning',
  isFloorVerb = false,
}: TaskCardProps) {
  const navigate = useNavigate()
  const unmeasured = count === NOT_MEASURED
  if (unmeasured) {
    subtitle = NOT_MEASURED_NOTE
    badge = undefined
  }

  const badgeBg =
    badgeTone === 'danger'
      ? 'var(--danger-surface, rgba(239, 68, 68, 0.12))'
      : badgeTone === 'warning'
      ? 'var(--warning-surface, rgba(245, 158, 11, 0.12))'
      : badgeTone === 'success'
      ? 'var(--success-surface, rgba(34, 197, 94, 0.12))'
      : 'var(--card2, rgba(100, 116, 139, 0.12))'

  const badgeFg =
    badgeTone === 'danger'
      ? 'var(--danger-text, #ef4444)'
      : badgeTone === 'warning'
      ? 'var(--warn-text, #f59e0b)'
      : badgeTone === 'success'
      ? 'var(--success-text, #22c55e)'
      : 'var(--text2, #94a3b8)'

  return (
    <div
      className="task-cockpit-card"
      style={{
        background: 'var(--card)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--r-card, 8px)',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '12px',
        boxShadow: 'var(--shadow-sm, 0 1px 2px rgba(0,0,0,0.05))',
        position: 'relative',
        minHeight: '140px',
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: '6px',
                background: 'var(--card2, rgba(0,0,0,0.04))',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--primary)',
              }}
            >
              <Icon name={icon} size={18} />
            </span>
            <span style={{ fontSize: 'var(--t-meta, 13px)', fontWeight: 600, color: 'var(--muted)' }}>
              {title}
            </span>
          </div>
          {badge && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '999px',
                background: badgeBg,
                color: badgeFg,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {badge}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '4px' }}>
          <span
            style={{
              fontSize: typeof count === 'number' ? '28px' : '22px',
              fontWeight: 700,
              fontFamily: 'var(--font-mono, monospace)',
              color: 'var(--text)',
              lineHeight: 1,
            }}
          >
            {count}
          </span>
        </div>

        <div style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--muted)', lineHeight: 1.4 }}>
          {subtitle}
        </div>
      </div>

      <button
        type="button"
        onClick={() => navigate(actionPath)}
        style={{
          width: '100%',
          minHeight: isFloorVerb ? '56px' : '44px', // Floor verb target rule
          padding: '8px 16px',
          borderRadius: 'var(--r-btn, 6px)',
          border: '1px solid var(--border)',
          background: 'var(--card2, rgba(0,0,0,0.02))',
          color: 'var(--text)',
          fontSize: 'var(--t-body, 14px)',
          fontWeight: 600,
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          transition: 'all var(--dur) var(--ease)',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'var(--primary)'
          e.currentTarget.style.color = 'var(--on-primary, #ffffff)'
          e.currentTarget.style.borderColor = 'var(--primary)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'var(--card2, rgba(0,0,0,0.02))'
          e.currentTarget.style.color = 'var(--text)'
          e.currentTarget.style.borderColor = 'var(--border)'
        }}
      >
        <span>{actionLabel}</span>
        <Icon name="arrow_right" size={16} />
      </button>
    </div>
  )
}

/**
 * OS-BUG-03: a section whose read failed. It says so, gives the reason, offers Retry, and shows no
 * number at all — an unavailable count is not zero, and a hidden card is not "nothing to do".
 */
function UnavailableCard({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <div
      className="task-cockpit-card task-cockpit-card--unavailable"
      role="group"
      aria-label={`${title} unavailable`}
      style={{
        background: 'var(--card)',
        border: '1px solid var(--danger, #ef4444)',
        borderRadius: 'var(--r-card, 8px)',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: '12px',
        minHeight: '140px',
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <Icon name="alert_circle" size={18} />
          <span style={{ fontSize: 'var(--t-meta, 13px)', fontWeight: 600, color: 'var(--muted)' }}>{title}</span>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: 'var(--danger-surface, rgba(239, 68, 68, 0.12))', color: 'var(--danger-text, #ef4444)' }}>
            Unavailable
          </span>
        </div>
        <div role="alert" style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--danger-text, #ef4444)', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
          {title} could not be loaded: {message}
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        style={{
          width: '100%',
          minHeight: 44,
          padding: '8px 16px',
          borderRadius: 'var(--r-btn, 6px)',
          border: '1px solid var(--border)',
          background: 'var(--card2, rgba(0,0,0,0.02))',
          color: 'var(--text)',
          fontSize: 'var(--t-body, 14px)',
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        Retry {title}
      </button>
    </div>
  )
}

export function RoleTaskCockpit() {
  const { user } = useAuth()
  const role = user?.role || 'Warehouse'
  const isMoney = canViewMoney(role)

  const [metrics, setMetrics] = useState<RoleTaskMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const retry = useCallback(() => setReloadKey((key) => key + 1), [])
  // The same events Today refetches its overdue-returns count on (Today.tsx), so Late Returns cannot
  // disagree with the "overdue returns" link after a return. Each one re-runs the metrics read via retry.
  useDomainEvent(EVENT_TYPES.RENTAL_PACKED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_PICKED_UP, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_HANDED_OVER, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_RETURN_STARTED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_RETURNED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_RESET_COMPLETED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_CLOSED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_CONFIRMED, retry)
  useDomainEvent(EVENT_TYPES.RENTAL_CANCELLED, retry)
  const [isOffline, setIsOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false)

  useEffect(() => {
    const onOnline = () => setIsOffline(false)
    const onOffline = () => setIsOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)

    fetchRoleTaskMetrics(role, user?.id)
      .then((data) => {
        if (!cancelled) {
          setMetrics(data)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load task metrics')
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [role, user?.id, reloadKey])

  if (loading) {
    return (
      <div
        className="role-task-cockpit role-task-cockpit--loading"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            style={{
              height: 140,
              background: 'var(--card2, rgba(0,0,0,0.04))',
              borderRadius: 'var(--r-card, 8px)',
              animation: 'pulse 1.5s infinite ease-in-out',
            }}
          />
        ))}
      </div>
    )
  }

  if (error) {
    return (
      <div
        style={{
          padding: '12px 16px',
          borderRadius: 'var(--r-card, 8px)',
          background: 'var(--danger-surface, rgba(239, 68, 68, 0.1))',
          color: 'var(--danger-text, #ef4444)',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Icon name="alert_circle" size={18} />
        <span style={{ flex: 1, overflowWrap: 'anywhere' }}>Task cockpit could not be loaded: {error}</span>
        <button
          type="button"
          onClick={retry}
          style={{ minHeight: 44, padding: '0 14px', borderRadius: 'var(--r-btn, 6px)', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', fontWeight: 600, cursor: 'pointer' }}
        >
          Retry
        </button>
      </div>
    )
  }

  return (
    <section className="role-task-cockpit" aria-label={`Task cockpit for ${role}`} style={{ marginBottom: '24px' }}>
      {isOffline && (
        <div
          style={{
            padding: '8px 12px',
            marginBottom: '12px',
            borderRadius: '6px',
            background: 'var(--warning-surface, rgba(245, 158, 11, 0.12))',
            color: 'var(--warn-text, #f59e0b)',
            fontSize: 'var(--t-meta, 13px)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Icon name="alert_circle" size={16} />
          <span>Offline mode · floor actions queue locally via Dexie outbox</span>
        </div>
      )}

      {/* 1. Warehouse & Technician (W61, W31, Law 6) */}
      {(role === 'Warehouse' || role === 'Technician') && metrics?.warehouse && (
        <div>
          {/* Warehouse / Technician: Low Stock Consumables Alert Banner */}
          {metrics.unavailable?.lowStock && (
            <div role="alert" style={{ marginBottom: 12, fontSize: 'var(--t-meta, 13px)', color: 'var(--danger-text, #ef4444)' }}>
              Low-stock alerts could not be loaded: {metrics.unavailable.lowStock}{' '}
              <button type="button" onClick={retry} style={{ minHeight: 44, padding: '0 12px', cursor: 'pointer' }}>Retry low stock</button>
            </div>
          )}
          {metrics.warehouse.lowStockCount !== undefined && metrics.warehouse.lowStockCount > 0 && (
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '8px',
                background: 'var(--amber-subtle, rgba(245, 158, 11, 0.1))',
                border: '1px solid var(--amber, #f59e0b)',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Icon name="alert_circle" size={18} />
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>
                  {metrics.warehouse.lowStockCount} Consumables Low on Stock
                </span>
              </div>
              <Link
                to="/inventory"
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: 'var(--primary)',
                  textDecoration: 'none',
                }}
              >
                View in Inventory &rarr;
              </Link>
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Floor Work Queues
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              Role: {role} · Tap budget: 1 tap to action
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: '16px',
            }}
          >
            {metrics.unavailable?.queues ? (
              <UnavailableCard title="Floor Work Queues" message={metrics.unavailable.queues} onRetry={retry} />
            ) : (
              <>
            <TaskCard
              title="Pack Queue"
              count={num(metrics.warehouse.packCount)}
              subtitle="Bookings staged for preparation today"
              actionLabel="Pack Gear"
              actionPath={`/operations?queue=${URL_KEY.Pack}`}
              icon="box"
              isFloorVerb
            />
            <TaskCard
              title="Handover Queue"
              count={num(metrics.warehouse.handoverCount)}
              subtitle="Packed orders waiting for client pickup"
              actionLabel="Start Handover"
              actionPath={`/operations?queue=${URL_KEY.Handover}`}
              icon="checklist"
              isFloorVerb
            />
            <TaskCard
              title="Return Queue"
              count={num(metrics.warehouse.returnCount)}
              subtitle={
                positive(metrics.warehouse.earlyMorningReturnCount)
                  ? `${metrics.warehouse.earlyMorningReturnCount} returns due before 06:00 NPT (W31)`
                  : 'Scheduled returns for intake & check'
              }
              actionLabel="Intake Return"
              actionPath={`/operations?queue=${URL_KEY.Return}`}
              icon="return_arrow"
              badge={positive(metrics.warehouse.earlyMorningReturnCount) ? `${metrics.warehouse.earlyMorningReturnCount} Early (<6 AM)` : undefined}
              badgeTone={positive(metrics.warehouse.earlyMorningReturnCount) ? 'warning' : undefined}
              isFloorVerb
            />
            <TaskCard
              title="Reset & QC Queue"
              count={num(metrics.warehouse.resetCount)}
              subtitle="Returned gear undergoing cleaning & QC check"
              actionLabel="Reset Gear"
              actionPath={`/operations?queue=${URL_KEY.Reset}`}
              icon="tool"
              isFloorVerb
            />
              </>
            )}
          </div>
        </div>
      )}

      {/* 2. Coordinator (W61) */}
      {role === 'Coordinator' && metrics?.coordinator && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Booking Desk &amp; Coordination
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              1h online response promise (W66)
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
              gap: '16px',
            }}
          >
            {metrics.unavailable?.coordinator && (
              <UnavailableCard title="Booking Counts" message={metrics.unavailable.coordinator} onRetry={retry} />
            )}
            <TaskCard
              title="Online Requests"
              count={num(metrics.coordinator.onlineRequestsCount)}
              subtitle="New web rental requests awaiting review"
              actionLabel="Review Requests"
              actionPath="/rentals"
              icon="external_link"
              badge={positive(metrics.coordinator.onlineRequestsCount) ? 'Urgent W66' : undefined}
              badgeTone="warning"
            />
            {/* RULING 2026-11-05: Law 15/17 — "customer" never appears in UI copy; "client" instead. See RULINGS-2026-11-05.md */}
            <TaskCard
              title="Quotes Waiting"
              count={num(metrics.coordinator.quotesWaitingCount)}
              subtitle="Pending client approval or advance"
              actionLabel="View Quotes"
              actionPath="/rentals"
              icon="file"
            />
            <TaskCard
              title="Today's Movements"
              count={metrics.coordinator.todayPickupsCount === null || metrics.coordinator.todayReturnsCount === null ? NOT_MEASURED : `${metrics.coordinator.todayPickupsCount} / ${metrics.coordinator.todayReturnsCount}`}
              subtitle="Scheduled pickups / returns today"
              actionLabel="View Movement Board"
              actionPath="/operations"
              icon="truck"
            />
            <TaskCard
              title="Late Returns"
              count={num(metrics.coordinator.lateReturnsCount)}
              subtitle="Rentals past scheduled return time"
              actionLabel="Manage Overdue"
              actionPath={`/operations?queue=${URL_KEY.Return}`}
              icon="alert_triangle"
              badge={positive(metrics.coordinator.lateReturnsCount) ? 'Overdue' : undefined}
              badgeTone="danger"
            />
            {metrics.unavailable?.atRisk && (
              <UnavailableCard title="At-Risk Bookings" message={metrics.unavailable.atRisk} onRetry={retry} />
            )}
            {metrics.coordinator.atRiskCount !== undefined && metrics.coordinator.atRiskCount > 0 && (
              <TaskCard
                title="At-Risk Bookings"
                count={metrics.coordinator.atRiskCount}
                subtitle="Bookings blocked from packing due to clashes"
                actionLabel="Resolve At-Risk"
                actionPath="/rentals"
                icon="alert_triangle"
                badge="At Risk"
                badgeTone="danger"
              />
            )}
          </div>
        </div>
      )}

      {/* 3. Accounts (W61, Law 6 safe) */}
      {role === 'Accounts' && isMoney && metrics?.accounts && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Financial Settlement &amp; Invoices
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              Accounts Workspace
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            <TaskCard
              title="Outstanding Invoices"
              count={money(metrics.accounts.paymentsDuePaisa)}
              subtitle={`${metrics.accounts.paymentsDueCount} invoices with an outstanding balance`}
              actionLabel="Record Payments"
              actionPath="/finance?tab=payments"
              icon="card"
            />
            <TaskCard
              title="Who Owes"
              count={money(metrics.accounts.totalOwedPaisa)}
              subtitle={`${metrics.accounts.whoOwesCount} clients with outstanding balances`}
              actionLabel="View Unpaid Invoices"
              actionPath="/finance"
              icon="clock"
              badge={positive(metrics.accounts.whoOwesCount) ? 'Pending' : undefined}
              badgeTone="warning"
            />
            <TaskCard
              title="Daily Closing"
              count={metrics.accounts.isDailyClosingSigned === null ? 'Not verified' : metrics.accounts.isDailyClosingSigned ? 'Signed' : 'Awaiting'}
              subtitle={metrics.accounts.isDailyClosingSigned === null ? 'Review the server-side closing record to confirm sign-off.' : 'End of day register balancing & sign-off (L33)'}
              actionLabel="Review Closing"
              actionPath="/finance?tab=closing"
              icon="checklist"
              badge={metrics.accounts.isDailyClosingSigned === null ? undefined : !metrics.accounts.isDailyClosingSigned ? 'Action Needed' : 'Complete'}
              badgeTone={!metrics.accounts.isDailyClosingSigned ? 'warning' : 'success'}
            />
            {metrics.unavailable?.financial && (
              <UnavailableCard title="Outstanding Invoice Summary" message={metrics.unavailable.financial} onRetry={retry} />
            )}
          </div>
        </div>
      )}

      {/* 4. Manager (W61, W57) */}
      {role === 'Manager' && metrics?.manager && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Operations &amp; Approvals Control
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              Approver when Babin is away (W57)
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
            }}
          >
            {metrics.manager.approvalsWaitingCount === null || metrics.unavailable?.approvals ? (
              <UnavailableCard title="Approvals Inbox" message={metrics.unavailable?.approvals ?? 'The approvals count could not be read.'} onRetry={retry} />
            ) : (
              <TaskCard
                title="Approvals Inbox"
                count={metrics.manager.approvalsWaitingCount}
                subtitle="Damage charges, fee waivers & overrides waiting (T5-10)"
                actionLabel="Open Approvals"
                actionPath="/approvals"
                icon="checklist"
                badge={metrics.manager.approvalsWaitingCount > 0 ? 'Pending Action' : undefined}
                badgeTone="warning"
              />
            )}
            {metrics.unavailable?.bookings && (
              <UnavailableCard title="Booking Counts" message={metrics.unavailable.bookings} onRetry={retry} />
            )}
            <TaskCard
              title="Late &amp; Blocked"
              count={sumOf(metrics.manager.lateCount, metrics.manager.blockedGearCount)}
              subtitle={`${num(metrics.manager.lateCount)} overdue rentals · ${num(metrics.manager.blockedGearCount)} blocked units`}
              actionLabel="Inspect Blocked Items"
              actionPath="/inventory"
              icon="alert_triangle"
              badge="Blocked Fleet"
              badgeTone="danger"
            />
            <TaskCard
              title="Today's Movements"
              count={num(metrics.manager.todayMovementsCount)}
              subtitle="Total pickups, handovers, and returns in motion"
              actionLabel="View Operations"
              actionPath="/operations"
              icon="truck"
            />
            {metrics.unavailable?.atRisk && (
              <UnavailableCard title="At-Risk Bookings" message={metrics.unavailable.atRisk} onRetry={retry} />
            )}
            {metrics.manager.atRiskCount !== undefined && metrics.manager.atRiskCount > 0 && (
              <TaskCard
                title="At-Risk Bookings"
                count={metrics.manager.atRiskCount}
                subtitle="Bookings blocked from packing due to clashes"
                actionLabel="Resolve At-Risk"
                actionPath="/rentals"
                icon="alert_triangle"
                badge="At Risk"
                badgeTone="danger"
              />
            )}
            {metrics.unavailable?.lowStock && (
              <UnavailableCard title="Low Stock Consumables" message={metrics.unavailable.lowStock} onRetry={retry} />
            )}
            {metrics.manager.lowStockCount !== undefined && metrics.manager.lowStockCount > 0 && (
              <TaskCard
                title="Low Stock Consumables"
                count={metrics.manager.lowStockCount}
                subtitle="Consumable items needing restock"
                actionLabel="View Consumables"
                actionPath="/inventory"
                icon="alert_triangle"
                badge="Restock"
                badgeTone="warning"
              />
            )}
          </div>
        </div>
      )}

      {/* 5. Owner & Admin (W79, W61) */}
      {(role === 'Owner' || role === 'Admin') && isMoney && metrics?.owner && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Executive Cockpit (W79)
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              Owner overview · 1-tap navigation
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: '16px',
            }}
          >
            {/* 1. Approvals waiting */}
            {metrics.owner.approvalsWaitingCount === null || metrics.unavailable?.approvals ? (
              <UnavailableCard title="Approvals Waiting" message={metrics.unavailable?.approvals ?? 'The approvals count could not be read.'} onRetry={retry} />
            ) : (
              <TaskCard
                title="Approvals Waiting"
                count={metrics.owner.approvalsWaitingCount}
                subtitle="Owner-only thresholds and pending requests"
                actionLabel="Review Approvals"
                actionPath="/approvals"
                icon="checklist"
                badge={metrics.owner.approvalsWaitingCount > 0 ? 'Needs Attention' : undefined}
                badgeTone="warning"
              />
            )}

            {/* 2. Today's money */}
            <TaskCard
              title="Today's Money"
              count={money(metrics.owner.todayMoney?.collectedPaisa)}
              subtitle={metrics.owner.todayMoney ? `Owed: ${formatMoney(metrics.owner.todayMoney.owedPaisa)} · Deposits held: ${formatMoney(metrics.owner.todayMoney.depositsHeldPaisa)}` : NOT_MEASURED_NOTE}
              actionLabel="Open Financials"
              actionPath="/finance"
              icon="card"
              badge="Collected"
              badgeTone="success"
            />

            {/* 3. Late / blocked / damaged */}
            <TaskCard
              title="Fleet Alerts"
              count={sumOf(metrics.owner.lateCount, metrics.owner.blockedCount, metrics.owner.damagedCount)}
              subtitle={`${metrics.owner.lateCount ?? 'Not tracked'} late · ${metrics.owner.blockedCount ?? 'Not tracked'} blocked · ${metrics.owner.damagedCount ?? 'Not tracked'} damaged`}
              actionLabel="Manage Fleet Alerts"
              actionPath="/operations"
              icon="alert_triangle"
              badge="Fleet Exceptions"
              badgeTone="danger"
            />
            {metrics.unavailable?.fleet && (
              <UnavailableCard title="Overdue Booking Count" message={metrics.unavailable.fleet} onRetry={retry} />
            )}

            {/* 4. Business pulse */}
            <TaskCard
              title="Business Pulse"
              count={money(metrics.owner.businessPulse?.revenueTodayPaisa)}
              subtitle={metrics.owner.businessPulse
                ? metrics.owner.businessPulse.fleetUtilizationPct === null
                  ? 'Issued taxable revenue today · Fleet utilisation is not tracked here'
                  : `Issued taxable revenue today · Fleet utilisation: ${metrics.owner.businessPulse.fleetUtilizationPct}%`
                : NOT_MEASURED_NOTE}
              actionLabel="Open Pulse Report"
              actionPath="/reports/pulse"
              icon="sparkles"
              badge={metrics.owner.businessPulse?.fleetUtilizationPct === null || !metrics.owner.businessPulse
                ? undefined
                : `${metrics.owner.businessPulse.fleetUtilizationPct}% Util`}
              badgeTone="info"
            />
            {metrics.unavailable?.financial && (
              <UnavailableCard title="Financial Summary" message={metrics.unavailable.financial} onRetry={retry} />
            )}

            {metrics.unavailable?.atRisk && (
              <UnavailableCard title="At-Risk Bookings" message={metrics.unavailable.atRisk} onRetry={retry} />
            )}
            {metrics.owner.atRiskCount !== undefined && metrics.owner.atRiskCount > 0 && (
              <TaskCard
                title="At-Risk Bookings"
                count={metrics.owner.atRiskCount}
                subtitle="Bookings blocked from packing due to clashes"
                actionLabel="Resolve At-Risk"
                actionPath="/rentals"
                icon="alert_triangle"
                badge="At Risk"
                badgeTone="danger"
              />
            )}

            {metrics.unavailable?.lowStock && (
              <UnavailableCard title="Low Stock Consumables" message={metrics.unavailable.lowStock} onRetry={retry} />
            )}
            {metrics.owner.lowStockCount !== undefined && metrics.owner.lowStockCount > 0 && (
              <TaskCard
                title="Low Stock Consumables"
                count={metrics.owner.lowStockCount}
                subtitle="Items needing restock"
                actionLabel="View Consumables"
                actionPath="/inventory"
                icon="alert_triangle"
                badge="Restock"
                badgeTone="warning"
              />
            )}
          </div>
        </div>
      )}

      {/* 6. Driver */}
      {role === 'Driver' && metrics?.driver && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              Delivery Dispatch Board
            </h2>
            <span style={{ fontSize: 'var(--t-meta, 12px)', color: 'var(--muted)' }}>
              Assigned route &amp; client handovers
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
            }}
          >
            <TaskCard
              title="Today's Deliveries"
              count={num(metrics.driver.scheduledDeliveriesCount)}
              subtitle="Client locations scheduled for drop-off today"
              actionLabel="View Route"
              actionPath="/operations"
              icon="truck"
              isFloorVerb
            />
            <TaskCard
              title="Pending Pickups"
              count={num(metrics.driver.pendingPickupsCount)}
              subtitle="Intake collections ready from clients"
              actionLabel="View Pickups"
              actionPath="/operations"
              icon="box"
              isFloorVerb
            />
          </div>
        </div>
      )}

      {/* 7. Client */}
      {role === 'Client' && metrics?.client && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <h2 style={{ fontSize: 'var(--t-h2, 18px)', fontWeight: 700, margin: 0, color: 'var(--text)' }}>
              My Equipment &amp; Bookings
            </h2>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
              gap: '16px',
            }}
          >
            <TaskCard
              title="Active Rentals"
              count={num(metrics.client.activeRentalsCount)}
              subtitle="Equipment currently in your production custody"
              actionLabel="View Rentals"
              actionPath="/rentals"
              icon="checklist"
            />
            <TaskCard
              title="Pending Requests"
              count={num(metrics.client.pendingRequestsCount)}
              subtitle="Online booking requests waiting for confirmation"
              actionLabel="View Status"
              actionPath="/rentals"
              icon="clock"
            />
          </div>
        </div>
      )}
    </section>
  )
}

export default RoleTaskCockpit
