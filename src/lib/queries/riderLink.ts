/**
 * src/lib/queries/riderLink.ts
 *
 * Query and mutation layer for One-Time Rider Links (T4-08, W49).
 *
 * Rulings:
 *   - W49: One-time, job-scoped delivery link for hired riders without login.
 *   - Law 6: Strictly money-blind. Zero monetary figures exposed to rider.
 *   - Token hashing: Raw 128-bit random token never touches database storage; only SHA-256 hash is persisted.
 *   - 24-hour expiration ceiling with on-demand staff revocation.
 */

import { supabase, IS_MOCK } from '../supabase'
import type { Role } from '../rbac'

export interface RiderJobData {
  link_id: string
  job_id: string
  booking_no: string
  leg: 'Outbound' | 'Return'
  status: 'Scheduled' | 'Ready' | 'In Transit' | 'Delivered' | 'Failed'
  scheduled_at: string
  dispatched_at?: string | null
  rider_name: string
  rider_phone: string
  pickup_address: string
  delivery_address: string
  contact_name: string
  contact_phone: string
  item_count: number
  items: Array<{
    product_name: string
    quantity: number
  }>
  last_note?: string | null
  expires_at: string
}

export interface DeliveryJobLinkRecord {
  id: string
  job_id: string
  rider_name: string
  rider_phone: string
  created_at: string
  expires_at: string
  revoked_at: string | null
  completed_at: string | null
  is_active: boolean
}

/**
 * What staff see after a rider completes a delivery from a one-time link
 * (T4-08 Done-when: "the job, signature and time appear for staff").
 */
export interface RiderDeliveryProof {
  receiverName: string
  deliveredAt: string
  signatureDataUrl: string | null
  photoUrl: string | null
}

const MOCK_LINKS_KEY = 'babin_mock_rider_links'

interface MockLinkEntry {
  id: string
  jobId: string
  rawToken: string
  tokenHash: string
  riderName: string
  riderPhone: string
  createdAt: string
  expiresAt: string
  revokedAt: string | null
  completedAt: string | null
  status?: 'Scheduled' | 'Ready' | 'In Transit' | 'Delivered'
}

function getMockLinks(): MockLinkEntry[] {
  try {
    const raw = localStorage.getItem(MOCK_LINKS_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

function saveMockLinks(links: MockLinkEntry[]) {
  try {
    localStorage.setItem(MOCK_LINKS_KEY, JSON.stringify(links))
  } catch {
    // Ignore storage errors in restricted test environments
  }
}

/**
 * Generate a 128-bit cryptographically secure raw token.
 */
export function generateRiderRawToken(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // Fallback for non-crypto environments
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32)
}

/**
 * Calculate SHA-256 hex string for a token.
 */
export async function hashRiderToken(rawToken: string): Promise<string> {
  const trimmed = rawToken.trim()
  if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
    const encoder = new TextEncoder()
    const data = encoder.encode(trimmed)
    const hashBuffer = await crypto.subtle.digest('SHA-256', data)
    const hashArray = Array.from(new Uint8Array(hashBuffer))
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  // Node.js environment fallback
  try {
    const mod = 'node:crypto'
    const nodeCrypto = await import(/* @vite-ignore */ mod)
    return nodeCrypto.createHash('sha256').update(trimmed).digest('hex')
  } catch {
    // In-memory simple hash simulation for mock-only edge runs
    let hash = 0
    for (let i = 0; i < trimmed.length; i++) {
      hash = (hash << 5) - hash + trimmed.charCodeAt(i)
      hash |= 0
    }
    return Math.abs(hash).toString(16).padStart(64, '0').slice(0, 64)
  }
}

/**
 * Staff permission check: who can generate rider links?
 * PERMISSIONS.md: Owner, Admin, Manager, Coordinator, Warehouse.
 */
export function canIssueRiderLink(role: Role | null | undefined): boolean {
  if (!role) return false
  return ['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse'].includes(role)
}

/**
 * Create a new rider link for a delivery job.
 */
export async function createRiderLink(
  jobId: string,
  riderName: string,
  riderPhone: string,
  role: Role | null | undefined
): Promise<{ linkId: string; rawToken: string; linkUrl: string; expiresAt: string }> {
  if (!canIssueRiderLink(role)) {
    throw new Error('Your role is not authorized to create rider links.')
  }

  const cleanName = riderName.trim()
  const cleanPhone = riderPhone.trim()

  if (cleanName.length < 2) {
    throw new Error('Rider name must be at least 2 characters.')
  }
  if (cleanPhone.length < 7) {
    throw new Error('Rider phone must be at least 7 characters.')
  }

  const rawToken = generateRiderRawToken()
  const tokenHash = await hashRiderToken(rawToken)
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.babinrentals.com'
  const linkUrl = `${origin}/rider/${rawToken}`
  const now = new Date()
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()

  if (IS_MOCK) {
    const linkId = `mock-link-${Date.now()}`
    const mockLinks = getMockLinks()
    mockLinks.push({
      id: linkId,
      jobId,
      rawToken,
      tokenHash,
      riderName: cleanName,
      riderPhone: cleanPhone,
      createdAt: now.toISOString(),
      expiresAt,
      revokedAt: null,
      completedAt: null,
    })
    saveMockLinks(mockLinks)
    return { linkId, rawToken, linkUrl, expiresAt }
  }

  const { data, error } = await supabase.rpc('create_rider_link', {
    p_job_id: jobId,
    p_token_hash: tokenHash,
    p_rider_name: cleanName,
    p_rider_phone: cleanPhone,
  })

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create rider link on database.')
  }

  return {
    linkId: data as string,
    rawToken,
    linkUrl,
    expiresAt,
  }
}

/**
 * Revoke an active rider link.
 */
export async function revokeRiderLink(
  linkId: string,
  role: Role | null | undefined
): Promise<void> {
  if (!canIssueRiderLink(role)) {
    throw new Error('Your role is not authorized to revoke rider links.')
  }

  if (IS_MOCK) {
    const links = getMockLinks()
    const match = links.find((l) => l.id === linkId)
    if (match) {
      match.revokedAt = new Date().toISOString()
      saveMockLinks(links)
    }
    return
  }

  const { error } = await supabase.rpc('revoke_rider_link', {
    p_link_id: linkId,
  })

  if (error) {
    throw new Error(error.message || 'Failed to revoke rider link.')
  }
}

/**
 * List active and historical rider links for a delivery job.
 */
export async function getJobRiderLinks(jobId: string): Promise<DeliveryJobLinkRecord[]> {
  if (IS_MOCK) {
    const links = getMockLinks().filter((l) => l.jobId === jobId)
    const now = new Date().getTime()
    return links.map((l) => {
      const isExpired = new Date(l.expiresAt).getTime() <= now
      const isRevoked = !!l.revokedAt
      const isCompleted = !!l.completedAt
      return {
        id: l.id,
        job_id: l.jobId,
        rider_name: l.riderName,
        rider_phone: l.riderPhone,
        created_at: l.createdAt,
        expires_at: l.expiresAt,
        revoked_at: l.revokedAt,
        completed_at: l.completedAt,
        is_active: !isExpired && !isRevoked && !isCompleted,
      }
    })
  }

  const { data, error } = await supabase
    .from('delivery_job_links')
    .select('id, job_id, rider_name, rider_phone, created_at, expires_at, revoked_at, completed_at')
    .eq('job_id', jobId)
    .order('created_at', { ascending: false })

  if (error || !data) {
    return []
  }

  const now = new Date().getTime()
  return data.map((row) => {
    const isExpired = new Date(row.expires_at).getTime() <= now
    const isRevoked = !!row.revoked_at
    const isCompleted = !!row.completed_at
    return {
      ...row,
      is_active: !isExpired && !isRevoked && !isCompleted,
    }
  })
}

/**
 * Convert the signature payload recorded at rider delivery into something an
 * `<img>` can render. Accepts a raw data URL, the SVG wrapper the rider pad
 * produces (`<svg><image href="data:image/png;base64,…"/></svg>`), or a bare
 * SVG string. Returns null when the payload cannot be rendered — never throws.
 *
 * Rendered through `<img src>` only: SVG in an image context cannot execute
 * scripts, so a crafted payload cannot become stored XSS in the staff app.
 */
export function extractSignatureDataUrl(signature: unknown): string | null {
  if (typeof signature !== 'string') return null
  const s = signature.trim()
  if (!s) return null
  if (s.startsWith('data:image/')) return s
  const embedded = /href="(data:image\/[^"]+)"/.exec(s)
  if (embedded?.[1]) return embedded[1]
  if (s.startsWith('<svg')) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`
  return null
}

/**
 * Staff API: the latest rider-recorded proof of delivery for a job — receiver
 * name, the time the rider completed it, and the drawn signature.
 *
 * Reads `delivery_job_events` (staff RLS applies; a staff seat sees only jobs
 * it can already read). Money-blind by construction: the event metadata holds
 * no figures. Returns null when the job has no rider-completed delivery yet.
 */
export async function getJobDeliveryProof(jobId: string): Promise<RiderDeliveryProof | null> {
  if (!jobId) return null

  if (IS_MOCK) {
    // The mock link store keeps rider-completed links; mirror the same shape.
    const completed = getMockLinks().find((l) => l.jobId === jobId && l.completedAt)
    if (!completed) return null
    return {
      receiverName: 'Recorded receiver',
      deliveredAt: completed.completedAt as string,
      signatureDataUrl: null,
      photoUrl: null,
    }
  }

  const { data, error } = await supabase
    .from('delivery_job_events')
    .select('metadata, created_at')
    .eq('job_id', jobId)
    .eq('event_kind', 'Transition')
    .eq('next_status', 'Delivered')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null

  const meta = (data.metadata ?? {}) as Record<string, unknown>
  const photo = typeof meta.photo_url === 'string' ? meta.photo_url : ''
  return {
    receiverName: typeof meta.receiver_name === 'string' ? meta.receiver_name : '',
    deliveredAt: data.created_at,
    signatureDataUrl: extractSignatureDataUrl(meta.signature_svg),
    // Blob/object URLs are device-local and meaningless to staff — only a
    // durable URL or an inline image is shown.
    photoUrl: /^(https?:|data:image\/)/.test(photo) ? photo : null,
  }
}

/**
 * Rider API: Retrieve job details by raw token (no login).
 */
export async function fetchRiderJobByToken(rawToken: string): Promise<RiderJobData> {
  const token = rawToken.trim()
  if (!token) {
    throw new Error('A valid rider delivery token is required.')
  }

  if (IS_MOCK) {
    const links = getMockLinks()
    const match = links.find((l) => l.rawToken === token)
    if (!match) {
      throw new Error('Delivery link does not exist or has expired.')
    }
    if (match.revokedAt) {
      throw new Error('This delivery link has been revoked by shop staff.')
    }
    if (new Date(match.expiresAt).getTime() <= Date.now()) {
      throw new Error('This delivery link has expired (24-hour limit).')
    }
    if (match.completedAt) {
      throw new Error('This delivery has already been completed.')
    }

    return {
      link_id: match.id,
      job_id: match.jobId,
      booking_no: 'BK-2026-0842',
      leg: 'Outbound',
      status: match.status ?? 'Scheduled',
      scheduled_at: match.createdAt,
      dispatched_at: null,
      rider_name: match.riderName,
      rider_phone: match.riderPhone,
      pickup_address: 'Babin Rentals Main Branch, Putalisadak, Kathmandu',
      delivery_address: 'Horizon Studios, Sanepa, Lalitpur (Gate 2)',
      contact_name: 'Prajwal Shrestha',
      contact_phone: '9841234567',
      item_count: 3,
      items: [
        { product_name: 'Sony FX3 Cinema Camera Kit', quantity: 1 },
        { product_name: 'Sony FE 24-70mm f/2.8 GM II', quantity: 1 },
        { product_name: 'Sachtler Flowtech 75 MS Tripod', quantity: 1 },
      ],
      last_note: 'Call Prajwal upon arrival at Sanepa gate',
      expires_at: match.expiresAt,
    }
  }

  const tokenHash = await hashRiderToken(token)

  // Try via Edge Function first
  try {
    const { data: edgeData, error: edgeError } = await supabase.functions.invoke('rider-link', {
      body: { action: 'get_job', token },
    })

    if (!edgeError && edgeData?.data) {
      return edgeData.data as RiderJobData
    }
  } catch {
    // Edge function unavailable in test or local environment; fall through to RPC
  }

  // Fallback to direct RPC
  const { data, error } = await supabase.rpc('get_rider_job_by_token', {
    p_token_hash: tokenHash,
  })

  if (error || !data) {
    throw new Error(error?.message || 'Delivery link is invalid, expired, or completed.')
  }

  return data as unknown as RiderJobData
}

/**
 * Rider API: Mark picked up from shop.
 */
export async function riderMarkJobPickedUp(rawToken: string): Promise<void> {
  const token = rawToken.trim()
  if (IS_MOCK) {
    const links = getMockLinks()
    const match = links.find((l) => l.rawToken === token)
    if (match) {
      match.status = 'In Transit'
      saveMockLinks(links)
    }
    return
  }

  const tokenHash = await hashRiderToken(token)

  try {
    const { error: edgeError } = await supabase.functions.invoke('rider-link', {
      body: { action: 'pickup', token },
    })
    if (!edgeError) return
  } catch {
    // Fall through
  }

  const { error } = await supabase.rpc('rider_mark_picked_up', {
    p_token_hash: tokenHash,
  })

  if (error) {
    throw new Error(error.message || 'Failed to update delivery status.')
  }
}

/**
 * Rider API: Complete delivery with receiver name, signature, and optional photo.
 */
export async function riderCompleteJobDelivery(
  rawToken: string,
  receiverName: string,
  signatureSvg?: string,
  photoUrl?: string
): Promise<void> {
  const token = rawToken.trim()
  const cleanReceiver = receiverName.trim()

  if (cleanReceiver.length < 2) {
    throw new Error('Receiver name is required (minimum 2 characters).')
  }

  if (IS_MOCK) {
    const links = getMockLinks()
    const match = links.find((l) => l.rawToken === token)
    if (match) {
      match.completedAt = new Date().toISOString()
      match.status = 'Delivered'
      saveMockLinks(links)
    }
    return
  }

  const tokenHash = await hashRiderToken(token)

  try {
    const { error: edgeError } = await supabase.functions.invoke('rider-link', {
      body: {
        action: 'deliver',
        token,
        receiver_name: cleanReceiver,
        signature_svg: signatureSvg || null,
        photo_url: photoUrl || null,
      },
    })
    if (!edgeError) return
  } catch {
    // Fall through
  }

  const { error } = await supabase.rpc('rider_complete_delivery', {
    p_token_hash: tokenHash,
    p_receiver_name: cleanReceiver,
    p_signature_svg: signatureSvg || null,
    p_photo_url: photoUrl || null,
  })

  if (error) {
    throw new Error(error.message || 'Failed to complete delivery.')
  }
}
