/**
 * FeedFreshnessBanner.tsx — INV-04 (Owner policy approved 2026-12-26).
 *
 * Displays an explicit warning whenever the Booqable hold feed is stale (> 6h),
 * errored, missing sync state, or unavailable. Never silently presents stale
 * availability as confirmed live availability.
 */

import Icon from './Icon'
import type { BooqableFeedStatus } from '../../lib/queries/booqableFeed'

interface FeedFreshnessBannerProps {
  feed: BooqableFeedStatus | null
}

export function FeedFreshnessBanner({ feed }: FeedFreshnessBannerProps) {
  if (!feed || (!feed.isStale && feed.status !== 'UNAVAILABLE')) return null
  if (!feed.parallelRunActive && feed.status === 'INACTIVE') return null

  return (
    <div
      role="alert"
      data-testid="booqable-feed-warning"
      className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-950 dark:text-amber-100"
    >
      <Icon name="alert_triangle" size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0">
        <p className="font-semibold leading-5">
          {feed.status === 'STALE'
            ? 'Inventory feed stale — availability not verified live'
            : feed.status === 'MISSING_SYNC_STATE'
              ? 'Inventory sync status missing — availability not verified live'
              : feed.status === 'ERROR'
                ? 'Inventory feed error — availability not verified live'
                : 'Inventory freshness unavailable — availability not verified live'}
        </p>
        {feed.warningMessage ? (
          <p className="mt-0.5 text-xs opacity-90">{feed.warningMessage}</p>
        ) : null}
      </div>
    </div>
  )
}
