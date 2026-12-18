import { useCallback, useEffect, useState } from 'react'
import Icon from './Icon'
import { getRetryableFailedMutations, onQueueChange } from '../../lib/offlineQueue'
import { syncEngine } from '../../lib/syncEngine'

/**
 * OutboxRetryBanner — failed offline work gets a way back (bug-review #12).
 *
 * Saved offline work that stopped retrying used to sit in the outbox with no
 * screen at all. This names how many of the operator's own changes are stuck
 * and offers one verb: retry. Held conflicts keep their own review
 * (ConflictNotificationBanner); the engine decides what is retryable.
 * Law 11 (icon + label + colour), errors inline, 44px touch target.
 */
export function OutboxRetryBanner() {
  const [failedCount, setFailedCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setFailedCount((await getRetryableFailedMutations()).length)
    } catch {
      // Storage unavailable: nothing to offer.
    }
  }, [])

  useEffect(() => {
    void refresh()
    const unsubscribe = onQueueChange(() => void refresh())
    const interval = setInterval(() => void refresh(), 15000)
    return () => {
      unsubscribe()
      clearInterval(interval)
    }
  }, [refresh])

  const retry = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await syncEngine.retryFailedWork()
      if (result.error) setError(`Retry did not finish: ${result.error}`)
    } catch (cause) {
      setError(`Retry did not start: ${cause instanceof Error ? cause.message : String(cause)}`)
    } finally {
      setBusy(false)
      void refresh()
    }
  }

  if (failedCount === 0 && !error) return null

  return (
    <div
      data-testid="outbox-retry-banner"
      role="status"
      style={{
        background: 'var(--st-warn-bg)',
        color: 'var(--st-warn-fg)',
        padding: '6px 16px',
        fontSize: 'var(--t-meta)',
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="alert_triangle" size={16} />
          <span>
            {failedCount === 1
              ? '1 saved offline change could not sync.'
              : `${failedCount} saved offline changes could not sync.`}
          </span>
        </div>
        {error && <span data-testid="outbox-retry-error">{error}</span>}
      </div>

      {failedCount > 0 && (
        <button
          type="button"
          onClick={() => void retry()}
          disabled={busy}
          data-testid="outbox-retry-btn"
          style={{
            background: 'var(--st-warn-fg)',
            color: 'var(--st-warn-bg)',
            border: 'none',
            borderRadius: 'var(--r-btn)',
            padding: '0 12px',
            minHeight: 44,
            minWidth: 44,
            cursor: busy ? 'progress' : 'pointer',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            fontFamily: 'inherit',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Icon name="refresh" size={16} />
          {busy ? 'Retrying…' : 'Retry sync'}
        </button>
      )}
    </div>
  )
}
