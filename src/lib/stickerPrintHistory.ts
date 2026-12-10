// Offline evidence contract. A file is not authentication or proof of physical printing.
export const STICKER_RECEIPT_SCHEMA = 'babin.sticker-history.v1'
export const RECEIPT_BYTES = 1024 * 1024
export const RECEIPT_LIMIT = 500
export const ACTIONS = ['requested','claimed','submitted','printed','verified','applied','failed','cancelled'] as const
export type StickerAction = typeof ACTIONS[number]
export type ReceiptAction = Exclude<StickerAction, 'requested' | 'claimed'>
export interface StickerReceipt {
  source_event_id: string
  source_job_id: string
  unit_id: string
  asset_tag: string
  action: ReceiptAction
  reported_at: string
}
export interface StickerJob {
  id: string
  unit_id: string
  asset_tag: string
  attempt: number
  state: StickerAction
  revision: number
  requested_by: string
  requested_code: string
  assigned_to: string | null
  assigned_code: string | null
  local_job_id: string | null
  updated_at: string
}
export interface StickerCommand {
  client_uuid: string
  job_id: string
  unit_id: string
  asset_tag: string
  expected_revision: number
  expected_actor: string
  action: StickerAction
  reason: string | null
  source: StickerReceipt | null
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const eventId = /^[A-Za-z0-9_.:-]{1,80}$/
const jobId = /^[A-Za-z0-9-]{1,64}$/
const receiptActions = new Set<string>(['submitted','printed','verified','applied','failed','cancelled'])
const validTag = (x: unknown): x is string => typeof x === 'string' && x.length > 0 && x.length <= 118 && x === x.trim() && !Array.from(x).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
const object = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v))
export function parseStickerReceipts(text: string): StickerReceipt[] {
  if (new TextEncoder().encode(text).length > RECEIPT_BYTES) throw new Error('Receipt file exceeds 1 MB.')
  const data: unknown = JSON.parse(text)
  if (!object(data) || data.schema !== STICKER_RECEIPT_SCHEMA || !Array.isArray(data.events) || data.events.length > RECEIPT_LIMIT) {
    throw new Error('Choose a Sticker Studio history file with at most 500 events.')
  }
  const seen = new Set<string>()
  return data.events.map((v: unknown): StickerReceipt => {
    if (!object(v) || typeof v.source_event_id !== 'string' || !eventId.test(v.source_event_id) ||
      typeof v.source_job_id !== 'string' || !jobId.test(v.source_job_id) ||
      typeof v.unit_id !== 'string' || !uuid.test(v.unit_id) || !validTag(v.asset_tag) ||
      typeof v.action !== 'string' || !receiptActions.has(v.action) ||
      typeof v.reported_at !== 'string' || !Number.isFinite(Date.parse(v.reported_at)) ||
      new Date(v.reported_at).toISOString() !== v.reported_at) throw new Error('Invalid receipt row.')
    const key = v.unit_id + ':' + v.source_event_id
    if (seen.has(key)) throw new Error('Duplicate event in receipt file.')
    seen.add(key)
    return { source_event_id:v.source_event_id, source_job_id:v.source_job_id, unit_id:v.unit_id, asset_tag:v.asset_tag, action:v.action as ReceiptAction, reported_at:v.reported_at }
  })
}
export function nextStickerActions(job: StickerJob, actor: string, mayManage: boolean): StickerAction[] {
  if (['applied','failed','cancelled'].includes(job.state)) return []
  const canCancel = mayManage || job.assigned_to === actor || job.requested_by === actor
  const cancel: StickerAction[] = canCancel ? ['cancelled'] : []
  if (job.state === 'requested') return ['claimed', ...cancel]
  if (job.assigned_to !== actor) return cancel
  const next: Partial<Record<StickerAction, StickerAction[]>> = { claimed:['submitted'], submitted:['printed','failed'], printed:['verified'], verified:['applied'] }
  return [...(next[job.state] ?? []), ...cancel]
}
export function matchingReceipts(rows: readonly StickerReceipt[], job: StickerJob, actor: string, mayManage: boolean): StickerReceipt[] {
  const actions = nextStickerActions(job, actor, mayManage)
  return rows.filter(r => r.unit_id === job.unit_id && r.asset_tag === job.asset_tag && actions.includes(r.action) &&
    (r.action === 'submitted' && job.state === 'claimed' || job.local_job_id === r.source_job_id))
}

export interface StickerHistoryEvent {
  id: string
  job_id: string
  unit_id: string
  revision: number
  event_type: StickerAction
  actor_code: string
  recorded_at: string
  reason: string | null
  source_event_id: string | null
  reported_at: string | null
}
export function unitHistory(unitId: string, jobs: readonly StickerJob[], events: readonly StickerHistoryEvent[]) {
  const attempts = jobs.filter(j => j.unit_id === unitId).sort((a,b) => b.attempt-a.attempt)
  return attempts.map(job => ({
    job,
    events: events.filter(e => e.unit_id === unitId && e.job_id === job.id).sort((a,b) => b.revision-a.revision),
  }))
}

/** File handoff is limited to the current staff member's unsubmitted claim.
 * A stale revision, changed identity or reassigned job must be reviewed again.
 * Database RLS and the later authenticated receipt confirmation remain authoritative.
 */
export function canExportClaimedStickerJob(job: StickerJob, actor: string, fresh: StickerJob = job): boolean {
  return Boolean(actor) && job.state === 'claimed' && fresh.state === 'claimed' &&
    job.assigned_to === actor && fresh.assigned_to === actor &&
    job.id === fresh.id && job.unit_id === fresh.unit_id && job.asset_tag === fresh.asset_tag &&
    job.attempt === fresh.attempt && job.revision === fresh.revision &&
    job.local_job_id === null && fresh.local_job_id === null
}
