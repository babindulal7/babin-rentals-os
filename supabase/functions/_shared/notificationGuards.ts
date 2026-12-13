// Pure request guards shared by Edge handlers and offline regression tests.
export function isServiceBearer(header: string | null, serviceKey: string): boolean {
  if (!header || !serviceKey) return false
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match !== null && match[1] === serviceKey
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export const PUSH_EVENTS = ['late_return', 'new_online_request', 'payment_received', 'damage_found'] as const
export type PushEvent = typeof PUSH_EVENTS[number]

export function parsePushRequest(value: unknown): { eventType: PushEvent; payload: Record<string, unknown> } | null {
  if (!isRecord(value) || !PUSH_EVENTS.some(event => event === value.eventType) || !isRecord(value.payload)) return null
  return { eventType: value.eventType as PushEvent, payload: value.payload }
}

export interface DigestRequest {
  userId?: string
  targetDate?: string
  dryRun?: boolean
}

export function parseDigestRequest(value: unknown): DigestRequest | null {
  if (!isRecord(value)) return null
  if (Object.keys(value).some(key => !['userId', 'targetDate', 'dryRun'].includes(key))) return null
  const { userId, targetDate, dryRun } = value
  if (userId !== undefined && (typeof userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId))) return null
  if (targetDate !== undefined) {
    if (typeof targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return null
    const date = new Date(targetDate + 'T00:00:00.000Z')
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== targetDate) return null
  }
  if (dryRun !== undefined && typeof dryRun !== 'boolean') return null
  return value as DigestRequest
}
