import { supabase } from './supabase'
import { drainQueue, getOfflineQueueSummary, onQueueChange, retryFailedMutations } from './offlineQueue'
import { localStore, isIndexedDbAvailable } from './localStore'
import type { CachedClient, CachedProduct, CachedBooking } from './localStore'
import { captureError } from './monitoring'
import { rupees } from './money'

const LAST_SYNC_STORAGE_KEY = 'babin-rentals:last-sync-time'

function readInitialLastSyncTime(): Date | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LAST_SYNC_STORAGE_KEY)
      if (raw) {
        const d = new Date(raw)
        if (!isNaN(d.getTime())) return d
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null
}

interface RemoteProduct {
  id: string
  name?: string | null
  asset_code?: string | null
  brand?: string | null
  model?: string | null
  status?: string | null
  is_active?: boolean | null
  tracking_mode?: string | null
  daily_rate?: number | string | null
  created_at?: string | null
  updated_at?: string | null
}

interface RemoteClient {
  id: string
  name?: string | null
  phone?: string | null
  email?: string | null
  address_line?: string | null
  membership_level?: string | null
  is_blocked?: boolean | null
  created_at?: string | null
}

/* Dexie treats an absent key and an `undefined` value alike;
   `exactOptionalPropertyTypes` does not — an optional field may be missing,
   never `undefined`. The remote row is mapped with every column named and
   the undefined ones dropped here, so the cached row's type stays strict. */
function withoutUndefined<T extends object>(row: { [K in keyof T]: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined)) as T
}

export type SyncStatusType = 'synced' | 'syncing' | 'pending' | 'offline' | 'error'

export interface SyncState {
  status: SyncStatusType
  pendingCount: number
  lastSyncTime: Date | null
  error?: string | undefined
}

type SyncListener = (state: SyncState) => void

class SyncEngine {
  private listeners: Set<SyncListener> = new Set()
  private state: SyncState = {
    status: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced',
    pendingCount: 0,
    lastSyncTime: readInitialLastSyncTime(),
  }
  private intervalTimer: number | null = null
  private syncing = false
  // A rejected credential must not generate another request every 25 seconds.
  // Kept in memory only; a new access token permits a fresh attempt.
  private rejectedAccessToken: string | null = null

  constructor() {
    if (typeof window !== 'undefined') {
      let onlineTimer: ReturnType<typeof setTimeout> | null = null
      window.addEventListener('online', () => {
        if (onlineTimer) clearTimeout(onlineTimer)
        onlineTimer = setTimeout(() => {
          this.updateState({ status: 'syncing' })
          this.syncAll().catch(() => {})
        }, 300)
      })
      window.addEventListener('offline', () => {
        this.updateState({ status: 'offline' })
      })

      // Immediately react to outbox changes
      onQueueChange(() => {
        void this.refreshPendingCount().catch(() => {})
      })

      // Start periodic background sync every 25 seconds when online
      this.startBackgroundSync(25000)
    }
  }

  public getState(): SyncState {
    return this.state
  }

  public subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => this.listeners.delete(listener)
  }

  private updateState(partial: Partial<SyncState>) {
    if (partial.lastSyncTime instanceof Date && !isNaN(partial.lastSyncTime.getTime())) {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, partial.lastSyncTime.toISOString())
        }
      } catch {
        // Ignore storage access errors
      }
    }
    this.state = { ...this.state, ...partial }
    this.listeners.forEach((l) => l(this.state))
  }

  public startBackgroundSync(intervalMs = 25000) {
    if (this.intervalTimer) globalThis.clearInterval(this.intervalTimer)
    this.intervalTimer = globalThis.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        this.syncAll().catch(() => {})
      }
    }, intervalMs) as unknown as number
  }

  public stopBackgroundSync() {
    if (this.intervalTimer) {
      globalThis.clearInterval(this.intervalTimer)
      this.intervalTimer = null
    }
  }

  /**
   * Refreshes the pending mutation count from IndexedDB.
   *
   * A failed read rejects instead of returning 0 (F-RC17-28). Returning 0 let
   * syncAll write 'synced' with no pending work over an outbox it could not read.
   */
  public async refreshPendingCount(): Promise<number> {
    if (!isIndexedDbAvailable()) return 0
    const summary = await getOfflineQueueSummary()
    const count = summary.total
    const error = summary.held > 0
      ? 'Saved offline work is held for another account or needs its original identity verified. It has been preserved.'
      : summary.failed > 0 ? 'Some saved offline work needs review before it can sync.' : undefined
    this.updateState({
      pendingCount: count,
      error,
      status:
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'offline'
          : count > 0
          ? 'pending'
          : 'synced',
    })
    return count
  }

  /**
   * The operator's "Retry" on failed offline work (bug-review #12): moves their
   * retryable failed rows back to pending, then syncs. Returns how many rows
   * were sent back for another attempt.
   */
  public async retryFailedWork(): Promise<{ retried: number; error?: string }> {
    const retried = await retryFailedMutations()
    if (retried === 0) return { retried }
    const result = await this.syncAll()
    return result.error ? { retried, error: result.error } : { retried }
  }

  /**
   * Full 2-way sync: drains the pending mutation outbox to Supabase, then pulls fresh master deltas.
   */
  public async syncAll(): Promise<{ success: boolean; pushed: number; error?: string }> {
    if (this.syncing) return { success: false, pushed: 0 }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.updateState({ status: 'offline' })
      return { success: false, pushed: 0, error: 'Offline' }
    }

    this.syncing = true
    this.updateState({ status: 'syncing', error: undefined })

    try {
      const { data, error: sessionError } = await supabase.auth.getSession()
      const session = data?.session
      if (sessionError || !session?.user?.id || !session.access_token) {
        this.rejectedAccessToken = null
        const error = 'Sign in to synchronize saved work.'
        this.updateState({ status: 'error', error })
        return { success: false, pushed: 0, error }
      }
      const token = session.access_token
      if (this.rejectedAccessToken === token) {
        const error = 'Sync authorization failed. Refresh your session or sign in again.'
        this.updateState({ status: 'error', error })
        return { success: false, pushed: 0, error }
      }
      this.rejectedAccessToken = null
      // 1. Drain upstream offline queue
      await drainQueue()
      const remainingPending = await this.refreshPendingCount()

      // 2. Pull downstream deltas into local Dexie store
      await this.pullDeltas(token)

      const now = new Date()
      this.updateState({
        status: remainingPending > 0 ? 'pending' : 'synced',
        pendingCount: remainingPending,
        lastSyncTime: now,
      })

      return { success: remainingPending === 0, pushed: 0 }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      captureError(err, { where: 'syncEngine.sync' })
      this.updateState({
        status: 'error',
        error: message,
      })
      return { success: false, pushed: 0, error: message }
    } finally {
      this.syncing = false
    }
  }

  /**
   * Pulls delta tables from Supabase into Dexie localStore.
   */
  private async pullDeltas(token: string): Promise<void> {
    if (!isIndexedDbAvailable()) return

    const assertSession = async () => {
      const { data, error } = await supabase.auth.getSession()
      if (error || data?.session?.access_token !== token) {
        throw new Error('Session changed during sync. Retry with the current account.')
      }
    }
    const checkResponse = (error: unknown, status: number, label: string) => {
      if (status === 401 || status === 403) {
        this.rejectedAccessToken = token
        throw new Error('Sync authorization failed. Refresh your session or sign in again.')
      }
      if (error) throw new Error(`Unable to synchronize ${label}.`)
    }
    await assertSession()
    // SYNC-01: Deterministically paginate products instead of truncating at 300 rows.
    const PAGE_SIZE = 300
    const MAX_PAGES = 20
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE
      const to = from + PAGE_SIZE - 1
      const { data: products, error: productError, status: productStatus } = await supabase
        .from('products_v')
        .select('id, name, asset_code, brand, model, status, is_active, tracking_mode, daily_rate, created_at, updated_at')
        .order('id', { ascending: true })
        .range(from, to)
      checkResponse(productError, productStatus, 'products')
      await assertSession()
      if (!products || products.length === 0) break
      await localStore.products.bulkPut(
        products.map((p: RemoteProduct) => withoutUndefined<CachedProduct>({
          id: p.id,
          name: p.name ?? '',
          asset_tag: p.asset_code ?? undefined,
          category: p.brand ? `${p.brand} ${p.model ?? ''}`.trim() : undefined,
          daily_rate_paisa: p.daily_rate != null ? rupees(Number(p.daily_rate)) : undefined,
          tracking_mode: p.tracking_mode ?? undefined,
          status: p.status ?? undefined,
          updated_at: p.updated_at || p.created_at || new Date().toISOString(),
        }))
      )
      if (products.length < PAGE_SIZE) break
    }

    // SYNC-02: Deterministically paginate client directory instead of truncating at 300 rows.
    for (let page = 0; page < MAX_PAGES; page++) {
      const from = page * PAGE_SIZE
      const to = from + PAGE_SIZE - 1
      const { data: clients, error: clientError, status: clientStatus } = await supabase
        .from('client_directory_v')
        .select('id, name, phone, email, address_line, membership_level, is_blocked, created_at')
        .order('id', { ascending: true })
        .range(from, to)
      checkResponse(clientError, clientStatus, 'clients')
      await assertSession()
      if (!clients || clients.length === 0) break
      await localStore.clients.bulkPut(
        clients.map((c: RemoteClient) => withoutUndefined<CachedClient>({
          id: c.id,
          name: c.name ?? '',
          phone: c.phone ?? '',
          email: c.email ?? undefined,
          address: c.address_line ?? undefined,
          credit_tier: c.membership_level ?? undefined,
          is_blocked: c.is_blocked === true,
          updated_at: c.created_at || new Date().toISOString(),
        }))
      )
      if (clients.length < PAGE_SIZE) break
    }

    // SYNC-03: Preserve all active rentals (even older ones) plus the latest 200 bookings.
    const mapBooking = (b: { id: string; booking_no: string; stage: string; client_id: string; project?: string | null; pickup_at?: string | null; return_at?: string | null; actual_return_at?: string | null; delivery_type?: string | null; updated_at?: string | null }) =>
      withoutUndefined<CachedBooking>({
        id: b.id,
        booking_no: b.booking_no,
        stage: b.stage,
        client_id: b.client_id,
        project: b.project ?? undefined,
        pickup_at: b.pickup_at ?? undefined,
        return_at: b.return_at ?? undefined,
        actual_return_at: b.actual_return_at ?? undefined,
        delivery_type: b.delivery_type ?? undefined,
        updated_at: b.updated_at ?? undefined,
      })

    const { data: activeBookings, error: activeErr, status: activeStatus } = await supabase
      .from('bookings')
      .select('id, booking_no, stage, client_id, project, pickup_at, return_at, actual_return_at, delivery_type, updated_at')
      .not('stage', 'in', '("Closed","Cancelled")')
      .order('updated_at', { ascending: false })
    checkResponse(activeErr, activeStatus, 'active bookings')
    await assertSession()
    if (activeBookings && activeBookings.length > 0) {
      await localStore.bookings.bulkPut(activeBookings.map(mapBooking))
    }

    const { data: recentBookings, error: bookingError, status: bookingStatus } = await supabase
      .from('bookings')
      .select('id, booking_no, stage, client_id, project, pickup_at, return_at, actual_return_at, delivery_type, updated_at')
      .order('updated_at', { ascending: false })
      .limit(200)
    checkResponse(bookingError, bookingStatus, 'bookings')
    await assertSession()
    if (recentBookings && recentBookings.length > 0) {
      await localStore.bookings.bulkPut(recentBookings.map(mapBooking))
    }
  }
}

export const syncEngine = new SyncEngine()
