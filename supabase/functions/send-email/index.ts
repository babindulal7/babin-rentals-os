// =============================================================================
// send-email/index.ts — Supabase Edge Function for transactional emails (T5-03)
//
// Features:
//   - Dispatches transactional emails via configured email provider (Resend, Postmark, etc.)
//   - Fails closed when no provider key is configured; mock UI is separate
//   - Builds message server-side via database RPC (stops browser forging, Law 1)
//   - Money blindness (Law 6): zero money figures for money-blind roles (Warehouse, Technician, Driver, Client)
//   - English only for clients (W80)
//   - Never logs email bodies to email_log (S13, W21)
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isAuthorizedEmailSender, resolveBoundRecipientEmail } from './recipientPolicy.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface SendEmailRequest {
  templateId: string
  recipientUserId?: string
  recipientEmail?: string
  entityType?: string
  entityId?: string
  language?: string
}

import { renderEmailHtml, safeHttpsUrl } from './renderEmailHtml.ts'
export { renderEmailHtml }

function sanitizeDisplayName(value: unknown, fallback = 'Babin Rentals'): string {
  if (typeof value !== 'string') return fallback
  const cleaned = value.replace(/[\r\n<>"]/g, ' ').replace(/\s+/g, ' ').trim()
  return cleaned || fallback
}

async function loadOrgEmailBranding(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminClient: any,
): Promise<{ business_name?: string; business_phone?: string }> {
  try {
    const query = adminClient.from('settings')?.select?.('key, value')?.eq?.('scope', 'org')
    if (!query || typeof query.in !== 'function') return {}
    const { data, error } = await query.in('key', ['organisationName', 'businessPhone'])
    if (error || !Array.isArray(data)) return {}
    const result: { business_name?: string; business_phone?: string } = {}
    for (const row of data as Array<{ key?: unknown; value?: unknown }>) {
      if (row?.key === 'organisationName' && typeof row.value === 'string' && row.value.trim()) {
        result.business_name = row.value.trim()
      }
      if (row?.key === 'businessPhone' && typeof row.value === 'string' && row.value.trim()) {
        result.business_phone = row.value.trim()
      }
    }
    return result
  } catch {
    return {}
  }
}

export async function handleSendEmail(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''

    // Check if unauthenticated request is for unsubscribe (K6)
    const url = new URL(req.url)
    const queryAction = url.searchParams.get('action')
    let bodyJson: Record<string, unknown> = {}
    if (req.method === 'POST') {
      try {
        const parsed: unknown = await req.clone().json()
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return new Response(JSON.stringify({ error: 'Invalid request body' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
        }
        bodyJson = parsed as Record<string, unknown>
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid JSON' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
    }
    const isUnsubscribe = queryAction === 'unsubscribe' || bodyJson.action === 'unsubscribe'
    if (isUnsubscribe) {
      const rawToken = (bodyJson.token as string) || url.searchParams.get('token')
      if (!rawToken || typeof rawToken !== 'string') {
        return new Response(JSON.stringify({ error: 'Unsubscribe token is required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (!supabaseUrl || !supabaseServiceKey) return new Response(JSON.stringify({ error: 'Unsubscribe service unavailable' }), { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      const adminClient = createClient(supabaseUrl, supabaseServiceKey)
      const { data, error } = await adminClient.rpc('process_client_unsubscribe', {
        p_raw_token: rawToken.trim(),
      })
      if (error) {
        return new Response(JSON.stringify({ error: 'Unsubscribe request unavailable' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ success: true, ...data }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Authenticate user with anon client
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: { user }, error: authError } = await userClient.auth.getUser()

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = bodyJson as unknown as SendEmailRequest
    const { templateId, recipientUserId, recipientEmail, entityType, entityId, language = 'en' } = body

    if (typeof templateId !== 'string' || !templateId.trim()) {
      return new Response(JSON.stringify({ error: 'Missing templateId' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Do not permit unrelated recipient-user and booking identifiers to be combined.
    if ((recipientUserId != null && typeof recipientUserId !== 'string') ||
        (entityId != null && typeof entityId !== 'string') ||
        (!recipientUserId && !entityId) || (recipientUserId && entityId) ||
        (entityType != null && (!entityId || entityType !== 'booking'))) {
      return new Response(JSON.stringify({ error: 'Provide exactly one trusted recipient or entity context' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!supabaseServiceKey) {
      return new Response(JSON.stringify({ error: 'Email service is not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Service role client for trusted server-side data lookups and logging.
    const adminClient = createClient(supabaseUrl, supabaseServiceKey)

    // Verify the caller is allowed to dispatch transactional mail.
    // Client/warehouse/driver/technician sessions may never call this endpoint.
    const { data: callerUser } = await adminClient
      .from('users')
      .select('id, primary_role, is_active, deactivated_at')
      .eq('id', user.id)
      .single()

    if (callerUser?.is_active !== true || callerUser.deactivated_at !== null || !isAuthorizedEmailSender(callerUser.primary_role)) {
      return new Response(JSON.stringify({ error: 'Forbidden: email dispatch requires an authorized staff role' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Authorize and build the payload against the same database snapshot.
    const { data: payload, error: rpcError } = await adminClient.rpc('build_email_payload_for_sender', {
      p_actor_id: user.id,
      p_template_id: templateId,
      p_recipient_user_id: recipientUserId || null,
      p_entity_id: entityId || null,
    })

    if (rpcError || !payload) {
      return new Response(JSON.stringify({ error: 'Failed to build email payload' }), {
        status: rpcError?.code === '42501' ? 403 : 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const auditBookingId = typeof payload.scope_booking_id === 'string' ? payload.scope_booking_id : null
    const auditRecipientId = typeof payload.scope_recipient_user_id === 'string' ? payload.scope_recipient_user_id : null
    if (Boolean(auditBookingId) !== Boolean(entityId) || Boolean(auditRecipientId) !== Boolean(recipientUserId)) {
      return new Response(JSON.stringify({ error: 'Failed to resolve email scope' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // A supplied recipient is a confirmation only, NEVER an override.
    // The authoritative destination comes from server-side booking/user records.
    let targetEmail: string
    try {
      targetEmail = resolveBoundRecipientEmail(payload.recipient_email, recipientEmail)
    } catch {
      return new Response(JSON.stringify({ error: 'Recipient does not match trusted server records' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Load approved organization branding from settings (U-6); fail safe to defaults.
    // From address remains pinned to the verified sending domain for SPF/DKIM alignment.
    const orgBranding = await loadOrgEmailBranding(adminClient)
    const mergedPayload = {
      ...payload,
      data: {
        ...(payload.data && typeof payload.data === 'object' ? payload.data : {}),
        ...orgBranding,
      },
    }
    const emailHtml = renderEmailHtml(mergedPayload, language)
    const subject = payload.subject || 'Notification from Babin Rentals'
    const fromDisplayName = sanitizeDisplayName(orgBranding.business_name)

    // Fail closed when the remote function has no sending credential.
    // Local frontend mock tests remain separate; never claim a real send happened.
    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    if (!resendApiKey) {
      return new Response(JSON.stringify({ error: 'Email provider is not configured' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    let dispatchStatus = 'failed'
    let dispatchError: string | null = null
    let providerId: string | null = null

    if (resendApiKey) {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${resendApiKey}`,
        }
        if (payload?.data && typeof payload.data === 'object' && 'unsubscribe_url' in payload.data) {
          const unsubUrl = safeHttpsUrl((payload.data as Record<string, unknown>).unsubscribe_url)
          if (unsubUrl) {
            headers['List-Unsubscribe'] = `<${unsubUrl}>`
            headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
          }
        }

        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
          headers,
          body: JSON.stringify({
            from: `${fromDisplayName} <no-reply@babinrentals.com>`,
            to: [targetEmail],
            subject,
            html: emailHtml,
          }),
        })

        if (!res.ok) {
          dispatchStatus = res.status >= 500 || [408,409].includes(res.status) ? 'pending' : 'failed'
          dispatchError = `Email provider returned HTTP ${res.status}`
        } else {
          const receipt = await res.json().catch(() => null)
          if (typeof receipt?.id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(receipt.id)) {
            providerId = receipt.id
            dispatchStatus = 'sent'
          } else {
            dispatchStatus = 'pending'
            dispatchError = 'Email provider acceptance receipt unavailable'
          }
        }
      } catch {
        dispatchStatus = 'pending'
        dispatchError = 'Email provider request outcome unknown'
      }
    }

    // Audit log send (strictly NO email body stored per S13 / W21)
    const { data: logId, error: logError } = await adminClient.rpc('record_email_send', {
      p_template_id: templateId,
      p_recipient_email: targetEmail,
      p_recipient_user_id: auditRecipientId,
      p_entity_type: auditBookingId ? 'booking' : null,
      p_entity_id: auditBookingId,
      p_status: dispatchStatus,
      p_error: dispatchError,
      p_language: language,
      p_metadata: { provider: 'resend', provider_email_id: providerId },
    })

    const auditFailed = Boolean(logError || !logId)
    if (auditFailed) console.error('Email audit receipt unavailable')

    return new Response(
      JSON.stringify({
        success: dispatchStatus === 'sent' && !auditFailed,
        status: dispatchStatus,
        emailLogId: logId,
        recipientEmail: targetEmail,
        error: auditFailed ? 'Email audit receipt unavailable; do not retry automatically' : dispatchError,
      }),
      {
        status: dispatchStatus === 'sent' && !auditFailed ? 200 : 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  } catch {
    return new Response(
      JSON.stringify({ error: 'Email dispatch failed' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    )
  }
}

// Serve function if running under Deno runtime
if (import.meta.main) {
  Deno.serve(handleSendEmail)
}
