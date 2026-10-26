import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import Icon from '../../components/ui/Icon'
import { cardStyle } from '../../components/ui/Page'
import { useAuth } from '../../lib/auth'
import { operationRoleGate, type FloorSurface } from '../../lib/operationsShell'

/**
 * RULING 2026-10-26 (OP-6): what a role that does not work the floor sees INSTEAD of a floor screen.
 *
 * Before this, the Operations queue rows, the pop-up and the five floor routes showed every control
 * to a Coordinator, who could pack seven units and learn only at Confirm that the action layer had
 * refused it. Now the screen says so up front, why, and what to do instead: open the booking, where
 * the stage and the rest of the booking are readable by every staff role.
 *
 * Presentational: no data read, no write. The decision comes from `operationRoleGate`.
 */
const NAME: Readonly<Record<FloorSurface, string>> = {
  Pack: 'Packing',
  Handover: 'Handover',
  Return: 'Return & Inspection',
  Reset: 'Cleaning & Reset',
  Evidence: 'Evidence',
}

export function OperationRoleRefusal({
  surface,
  bookingNo,
  reason,
  embedded = false,
}: {
  surface: FloorSurface
  bookingNo: string
  reason: string | null
  /** Inside the pop-up or docked panel the title is a sub-heading; on a route it is the page's `<h1>`. */
  embedded?: boolean
}) {
  const Heading = embedded ? 'h2' : 'h1'
  return (
    <section
      aria-label={`${NAME[surface]} is not available to your role`}
      data-testid="operation-role-refusal"
      style={{ ...cardStyle, padding: 'var(--sp-xl)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)', alignItems: 'flex-start' }}
    >
      <span
        aria-hidden
        style={{ width: 44, height: 44, borderRadius: 'var(--r-sm)', background: 'var(--card2)', color: 'var(--text2)', display: 'grid', placeItems: 'center' }}
      >
        <Icon name="lock" size={20} />
      </span>
      <Heading style={{ margin: 0, fontSize: 'var(--t-h2)', fontWeight: 700, color: 'var(--text)' }}>
        {NAME[surface]} is not available to your role
      </Heading>
      <p role="status" style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--text2)', maxWidth: '62ch', lineHeight: 1.5 }}>
        {reason}
      </p>
      <p style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--muted)', maxWidth: '62ch', lineHeight: 1.5 }}>
        The floor team records this step. You can still see where booking <span className="identifier">{bookingNo}</span> is
        and open it.
      </p>
      <div style={{ display: 'flex', gap: 'var(--sp-sm)', flexWrap: 'wrap', marginTop: 'var(--sp-sm)' }}>
        <Link
          to={`/rentals/${bookingNo}`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '0 14px',
            borderRadius: 'var(--r-btn)',
            background: 'var(--btn-primary-bg)',
            color: 'var(--btn-primary-fg)',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          Open booking {bookingNo}
        </Link>
        {!embedded && (
          <Link
            to="/operations"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 'var(--r-btn)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
              fontSize: 'var(--t-meta)',
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            Back to Operations
          </Link>
        )}
      </div>
    </section>
  )
}

/**
 * Wraps one of the five floor routes (`/rentals/:bookingNo/{packing,handover,return,reset,evidence}`).
 * The children — the workspace and everything it reads — are not even mounted for a refused role.
 */
export function OperationRoleGate({ surface, children }: { surface: FloorSurface; children: ReactNode }) {
  const { user } = useAuth()
  const { bookingNo } = useParams<{ bookingNo: string }>()
  const gate = operationRoleGate(user?.role, surface)
  if (gate.allowed) return <>{children}</>
  return <OperationRoleRefusal surface={surface} bookingNo={bookingNo ?? ''} reason={gate.reason} />
}
