// =============================================================================
// rider-link/index.ts — Supabase Edge Function for One-Time Rider Links (T4-08, W49)
//
// Rulings:
//   - W49: One-time, job-scoped delivery link for hired riders without login.
//   - Law 6: Zero money figures exposed.
//   - Tokens stored hashed (SHA-256); raw token never stored in database.
//   - RPC execution mediated via service_role client (rider actions).
//   - RULING 2026-11-01 (R3): the raw token is generated in this function from the
//     platform CSPRNG (action "create") and returned once. The browser no longer
//     mints or hashes tokens. Staff create runs under the CALLER'S JWT, so
//     create_rider_link still applies its own role + branch checks.
//   - RULING 2026-11-01 (R4): rider-facing actions answer every unusable link with
//     the same message and status; the real reason goes to the function log only.
//     Revert = restore `error.message` pass-through in `refuseLink`.
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  RIDER_LINK_GENERIC_FAILURE,
  RIDER_LINK_INVALID_MESSAGE,
  generateRiderToken,
  sha256Hex,
} from './token.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const JSON_HEADERS = { ...corsHeaders, 'Content-Type': 'application/json' }

function json(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS })
}

/** One answer for every unusable link: unknown, revoked, expired, completed, or job closed. */
function refuseLink(action: string, error: { message?: string; code?: string }): Response {
  // Detail stays in the function log — never the token or its hash.
  console.error(`rider-link ${action} refused`, error.code ?? '', error.message ?? '')
  return json(404, { error: RIDER_LINK_INVALID_MESSAGE })
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
}

/**
 * Staff action: mint a token, hash it, register the hash under the caller's identity.
 * Returns the raw token exactly once; only its hash is stored.
 */
async function createLink(
  req: Request,
  supabaseUrl: string,
  body: Record<string, unknown>,
): Promise<Response> {
  const authorization = req.headers.get('Authorization') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  if (!authorization.toLowerCase().startsWith('bearer ') || !anonKey) {
    return json(401, { error: 'Sign in to create a rider link.' })
  }

  // A client that carries the caller's JWT: auth.uid() inside create_rider_link is the staff member.
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData?.user) {
    return json(401, { error: 'Sign in to create a rider link.' })
  }

  const { job_id, rider_name, rider_phone } = body
  if (!isUuid(job_id)) {
    return json(400, { error: 'A delivery job is required.' })
  }
  if (typeof rider_name !== 'string' || rider_name.trim().length < 2) {
    return json(400, { error: 'Rider name must be at least 2 characters.' })
  }
  if (typeof rider_phone !== 'string' || rider_phone.trim().length < 7) {
    return json(400, { error: 'Rider phone must be at least 7 characters.' })
  }

  const rawToken = generateRiderToken()
  const tokenHash = await sha256Hex(rawToken)

  const { data: linkId, error } = await userClient.rpc('create_rider_link', {
    p_job_id: job_id,
    p_token_hash: tokenHash,
    p_rider_name: rider_name.trim(),
    p_rider_phone: rider_phone.trim(),
  })

  if (error || !linkId) {
    // Staff-facing: the RPC's role / branch / finished-job messages are useful to the caller.
    console.error('rider-link create failed', error?.code ?? '', error?.message ?? '')
    const status = error?.code === '42501' ? 403 : 400
    return json(status, { error: error?.message || 'Could not create the rider link.' })
  }

  // Read the expiry the database actually set (RLS lets the same staff member read it).
  const { data: row } = await userClient
    .from('delivery_job_links')
    .select('expires_at')
    .eq('id', linkId)
    .maybeSingle()

  return json(200, {
    success: true,
    link_id: linkId,
    token: rawToken,
    expires_at: row?.expires_at ?? null,
  })
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('rider-link: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
      return json(500, { error: RIDER_LINK_GENERIC_FAILURE })
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : 'get_job'

    if (action === 'create') {
      return await createLink(req, supabaseUrl, body)
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const queryToken = new URL(req.url).searchParams.get('token')
    const token = typeof body.token === 'string' ? body.token : queryToken

    if (!token || typeof token !== 'string') {
      return json(400, { error: 'A valid rider delivery token is required.' })
    }

    const tokenHash = await sha256Hex(token.trim())

    if (action === 'get_job') {
      const { data, error } = await supabase.rpc('get_rider_job_by_token', {
        p_token_hash: tokenHash,
      })
      if (error) return refuseLink(action, error)
      return json(200, { data })
    }

    if (action === 'pickup') {
      const { data, error } = await supabase.rpc('rider_mark_picked_up', {
        p_token_hash: tokenHash,
      })
      if (error) return refuseLink(action, error)
      return json(200, { success: true, data })
    }

    if (action === 'deliver') {
      const { receiver_name, signature_svg, photo_url } = body

      if (!receiver_name || typeof receiver_name !== 'string' || receiver_name.trim().length < 2) {
        return json(400, { error: 'Receiver name is required (minimum 2 characters).' })
      }

      const { data, error } = await supabase.rpc('rider_complete_delivery', {
        p_token_hash: tokenHash,
        p_receiver_name: receiver_name.trim(),
        p_signature_svg: signature_svg || null,
        p_photo_url: photo_url || null,
      })
      if (error) return refuseLink(action, error)
      return json(200, { success: true, data })
    }

    return json(400, { error: 'Unknown request.' })
  } catch (err: unknown) {
    console.error('rider-link unhandled', err instanceof Error ? err.message : err)
    return json(500, { error: RIDER_LINK_GENERIC_FAILURE })
  }
})
