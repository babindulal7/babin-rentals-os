import type { LinkProps } from 'react-router-dom'
import type { RentalListRow } from '../../lib/queries/bookings'

export type RentalListView = 'Table' | 'Cards' | 'Timeline'
export type RentalReturnLinkProps = (row: RentalListRow) => Pick<LinkProps, 'state' | 'onClick'>
export interface RentalListSnapshot {
  path: string
  view: RentalListView
  hiddenColumns: readonly string[]
  scrollTop: number
  scrollLeft: number
}

const LIMIT = 20
const snapshots = new Map<string, RentalListSnapshot>()
const cacheKey = (scope: string, key: string) => JSON.stringify([scope, key])

// Only this screen's path, not an arbitrary redirect target. No persistent storage.
export function rememberRentalList(scope: string, key: string, snapshot: RentalListSnapshot): void {
  if (!scope || !key || !/^\/rentals(?:\?[^#]*)?$/.test(snapshot.path)) return
  const id = cacheKey(scope, key)
  snapshots.delete(id)
  snapshots.set(id, { ...snapshot, hiddenColumns: [...snapshot.hiddenColumns] })
  if (snapshots.size > LIMIT) {
    const oldest = snapshots.keys().next().value
    if (oldest !== undefined) snapshots.delete(oldest)
  }
}

export function readRentalList(scope: string, key: unknown): RentalListSnapshot | undefined {
  if (!scope || typeof key !== 'string') return undefined
  return snapshots.get(cacheKey(scope, key))
}

export function rentalReturnKey(state: unknown): string | undefined {
  if (state && typeof state === 'object' && 'rentalListReturnKey' in state &&
      typeof state.rentalListReturnKey === 'string') return state.rentalListReturnKey
  return undefined
}

export function rentalScrollContainer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.rentals-v2 [data-table-scroll], .rentals-v2 .rental-timeline__scroll')
}
