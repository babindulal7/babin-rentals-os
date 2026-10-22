import Icon from '../../../components/ui/Icon'
import type { BlockingNotice } from './newRentalGuards'
import './booking-summary-card.css'

/**
 * Why Confirm did not go through, stated on the form itself.
 *
 * Until 22 Oct 2026 the only places the reasons lived were the Confirm button's
 * `title` tooltip (no hover on touch, and the phone button is an icon) and the
 * Booking Summary card, which sits behind the right-header rail toggle. A tap on
 * a blocked Confirm jumped to the first section and shook it, and told the user
 * nothing else. This renders the same `blockingNotices` the rail uses, with the
 * same actions, inline and persistent (Law 12), above the form.
 *
 * It invents no gate: it prints what `deriveRentalAlertsAndNotices` already
 * returned, and the parent shows it only after a confirmation attempt, so the
 * form stays neutral until then (7 Oct 2026 ruling).
 */
export function NewRentalBlockerSummary({
  notices,
  onAction,
}: {
  notices: BlockingNotice[]
  onAction: (action: string) => void
}) {
  if (notices.length === 0) return null
  return (
    <div
      id="new-rental-blockers"
      role="alert"
      data-testid="new-rental-blockers"
      className="new-rental-review-attention new-rental-review-attention--error"
    >
      <div className="new-rental-review-status-heading">
        <Icon name="error" size={17} />
        <h3>Cannot confirm yet</h3>
      </div>
      <p className="new-rental-review-status-copy">
        {notices.length} {notices.length === 1 ? 'thing needs' : 'things need'} attention:
      </p>
      <ul className="new-rental-review-notices">
        {notices.map((n) => (
          <li key={n.text}>
            <span>{n.text}</span>
            {n.action && (
              <button
                type="button"
                className="press new-rental-review-notice-action"
                onClick={() => onAction(n.action as string)}
              >
                <span>{n.action}</span>
                <Icon name="arrow_right" size={16} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
