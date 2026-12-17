import { useCallback, useEffect, useState } from 'react'
import type { Viewport } from '../../lib/breakpoints'

export type TableDensity = 'compact' | 'standard' | 'comfortable'

export interface TableLayoutPreferences {
  widths: Record<string, number>
  hiddenIds: string[]
  density?: TableDensity
}

export const MIN_COL_WIDTH = 72
export const MAX_COL_WIDTH = 640
const STORAGE_PREFIX = 'babin:tbl:v1:'

export function clampColumnWidth(px: number): number {
  if (!Number.isFinite(px)) return MIN_COL_WIDTH
  return Math.max(MIN_COL_WIDTH, Math.min(MAX_COL_WIDTH, Math.round(px)))
}

function buildKey(tableId: string, device: Viewport, userScope: string): string {
  const safeScope = userScope.replace(/[^a-zA-Z0-9_-]/g, '') || 'anon'
  const safeTable = tableId.replace(/[^a-zA-Z0-9_.-]/g, '') || 'default'
  return `${STORAGE_PREFIX}${safeScope}:${device}:${safeTable}`
}

function readPrefs(key: string): TableLayoutPreferences {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return { widths: {}, hiddenIds: [] }
    const parsed = JSON.parse(raw) as Partial<TableLayoutPreferences>
    const widths: Record<string, number> = {}
    if (parsed.widths && typeof parsed.widths === 'object') {
      for (const [col, w] of Object.entries(parsed.widths)) {
        if (typeof w === 'number') widths[col] = clampColumnWidth(w)
      }
    }
    const hiddenIds = Array.isArray(parsed.hiddenIds)
      ? parsed.hiddenIds.filter((id): id is string => typeof id === 'string')
      : []
    const density =
      parsed.density === 'compact' || parsed.density === 'standard' || parsed.density === 'comfortable'
        ? parsed.density
        : undefined
    return density ? { widths, hiddenIds, density } : { widths, hiddenIds }
  } catch {
    return { widths: {}, hiddenIds: [] }
  }
}

export function clearTablePreferences(userScope?: string): void {
  try {
    const prefix = userScope
      ? `${STORAGE_PREFIX}${userScope.replace(/[^a-zA-Z0-9_-]/g, '') || 'anon'}:`
      : STORAGE_PREFIX
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i)
      if (k && k.startsWith(prefix)) window.localStorage.removeItem(k)
    }
  } catch {
    /* ignore storage unavailability */
  }
}

export function useTablePreferences(
  tableId: string | undefined,
  device: Viewport,
  userScope: string,
) {
  const key = tableId ? buildKey(tableId, device, userScope) : null
  const [prefs, setPrefs] = useState<TableLayoutPreferences>(() =>
    key ? readPrefs(key) : { widths: {}, hiddenIds: [] },
  )

  useEffect(() => {
    setPrefs(key ? readPrefs(key) : { widths: {}, hiddenIds: [] })
  }, [key])

  const save = useCallback(
    (updater: (prev: TableLayoutPreferences) => TableLayoutPreferences) => {
      setPrefs((prev) => {
        const next = updater(prev)
        if (key) {
          try {
            window.localStorage.setItem(key, JSON.stringify(next))
          } catch {
            /* ignore quota/private mode */
          }
        }
        return next
      })
    },
    [key],
  )

  const setColumnWidth = useCallback(
    (columnId: string, px: number) => {
      const clamped = clampColumnWidth(px)
      save((prev) => ({
        ...prev,
        widths: { ...prev.widths, [columnId]: clamped },
      }))
    },
    [save],
  )

  const toggleColumnVisibility = useCallback(
    (columnId: string) => {
      save((prev) => {
        const exists = prev.hiddenIds.includes(columnId)
        return {
          ...prev,
          hiddenIds: exists
            ? prev.hiddenIds.filter((id) => id !== columnId)
            : [...prev.hiddenIds, columnId],
        }
      })
    },
    [save],
  )

  const setDensity = useCallback(
    (density: TableDensity) => {
      save((prev) => ({ ...prev, density }))
    },
    [save],
  )

  const resetPreferences = useCallback(() => {
    setPrefs({ widths: {}, hiddenIds: [] })
    if (key) {
      try {
        window.localStorage.removeItem(key)
      } catch {
        /* ignore */
      }
    }
  }, [key])

  return {
    prefs,
    setColumnWidth,
    toggleColumnVisibility,
    setDensity,
    resetPreferences,
  }
}
