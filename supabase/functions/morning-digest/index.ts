// =============================================================================
// morning-digest/index.ts — Supabase Edge Function for Morning Digest (T5-04)
//
// Scheduled at 05:30 NPT (23:45 UTC) before the 06:00 operational day start (O-4).
//
// Features:
//   - Dispatches daily operational summary to active staff members.
//   - Uses operational day (06:00 → 06:00 NPT) query via RPC get_morning_digest.
//   - Enforces Law 6: money figures stripped for Warehouse, Technician, Driver, Client.
//   - Client templates are strictly English only (W80).
//   - Empty day fallback: sends "Nothing scheduled today" (not silence).
//   - Audited to email_log with NO email body (S13, W21).
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { isServiceBearer, parseDigestRequest } from '../_shared/notificationGuards.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

import { renderDigestHtml } from '../_shared/renderMorningDigest.ts'
export { renderDigestHtml }


Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || ''

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(JSON.stringify({ error: 'Server configuration error: missing service keys' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey)
    const isServiceCaller = isServiceBearer(authHeader, supabaseServiceKey)

    if (!isServiceCaller) {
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

      const { data: callerRow } = await adminClient
        .from('users')
        .select('primary_role, is_active')
        .eq('id', user.id)
        .maybeSingle()

      if (!callerRow || !callerRow.is_active || !['Owner', 'Admin'].includes(callerRow.primary_role)) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    // Reject malformed input; never fall back to a company-wide send.
    if (req.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }
    const body = parseDigestRequest(await req.json().catch(() => null))
    if (!body) {
      return new Response(JSON.stringify({ error: 'Invalid digest request' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const resendApiKey = Deno.env.get('RESEND_API_KEY')
    if (!body.dryRun && !resendApiKey) {
      return new Response(JSON.stringify({ error: 'Digest email provider unavailable' }), {
        status: 503,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Determine target users to send digest to
    let staffQuery = adminClient
      .from('users')
      .select('id, email, full_name, primary_role')
      .eq('is_active', true)
      .in('primary_role', ['Owner', 'Admin'])

    if (body.userId) {
      staffQuery = staffQuery.eq('id', body.userId)
    }

    const { data: staffMembers, error: staffError } = await staffQuery

    if (staffError) {
      return new Response(JSON.stringify({ error: 'Failed to query staff users' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const results: Array<Record<string, unknown>> = []
    const errors: string[] = []

    for (const staff of (staffMembers || [])) {
      // Defense in depth: never generate global content for a scoped recipient.
      if (!['Owner', 'Admin'].includes(staff.primary_role) || !staff.email) continue

      // Check user preferences: skip if user has opted out of morning_digest email (T5-05)
      const { data: prefRow, error: prefError } = await adminClient
        .from('notification_preferences')
        .select('email_enabled')
        .eq('user_id', staff.id)
        .eq('notification_type', 'morning_digest')
        .maybeSingle()

      if (prefError) {
        errors.push('Notification preference unavailable')
        results.push({ userId: staff.id, status: 'error', error: 'Notification preference unavailable' })
        continue
      }

      if (prefRow && prefRow.email_enabled === false) {
        results.push({ userId: staff.id, status: 'skipped_opted_out' })
        continue
      }

      // RPC get_morning_digest calculates operational day bounds and filters by Law 6
      const { data: digest, error: digestErr } = await adminClient.rpc('get_morning_digest', {
        p_user_id: staff.id,
        p_target_date: body.targetDate || null,
      })

      if (digestErr || !digest) {
        errors.push('Digest data unavailable')
        results.push({ userId: staff.id, status: 'error', error: 'Digest data unavailable' })
        continue
      }

      if (body.dryRun) {
        results.push({ userId: staff.id, role: staff.primary_role, canViewMoney: digest.can_view_money, status: 'dry_run' })
        continue
      }

      const targetDate = digest.target_date
      if (typeof targetDate !== 'string' || !parseDigestRequest({ targetDate })) {
        errors.push('Invalid operational date')
        results.push({ userId: staff.id, status: 'error', error: 'Invalid operational date' })
        continue
      }
      const subject = `[Babin Rentals] Morning Digest — ${targetDate} AD`
      const emailHtml = renderDigestHtml(digest, staff.full_name || 'Staff', staff.primary_role || '')

      // Persistent per-recipient/date claim, before any provider call.
      // Missing migration, database errors, or unexpected results fail closed.
      const { data: claimed, error: claimError } = await adminClient.rpc('claim_notification_dispatch', {
        p_channel: 'morning_digest',
        p_event_key: targetDate,
        p_recipient_id: staff.id,
      })
      if (claimError || typeof claimed !== 'boolean') {
        errors.push('Dispatch claim unavailable')
        results.push({ userId: staff.id, status: 'error', error: 'Dispatch claim unavailable' })
        continue
      }
      if (!claimed) {
        results.push({ userId: staff.id, status: 'skipped_duplicate' })
        continue
      }

      // A claim is consumed even on uncertain delivery; no automatic retry.
      let dispatchError: string | null = null
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: 'Babin Rentals <no-reply@babinrentals.com>',
            to: [staff.email],
            subject,
            html: emailHtml,
          }),
        })
        if (!res.ok) dispatchError = `Email provider returned HTTP ${res.status}`
      } catch {
        dispatchError = 'Email provider request failed'
      }
      const dispatchStatus = dispatchError === null ? 'sent' : 'failed'
      if (dispatchError) errors.push(dispatchError)

      // Record send to audit log (Law 3, Law 4, S13, W21: NO body recorded)
      const { data: logId, error: logError } = await adminClient.rpc('record_email_send', {
        p_template_id: 'morning_digest',
        p_recipient_email: staff.email,
        p_recipient_user_id: staff.id,
        p_entity_type: 'digest',
        p_entity_id: String(targetDate),
        p_status: dispatchStatus,
        p_error: dispatchError,
        p_language: 'en',
        p_metadata: {
          can_view_money: digest.can_view_money,
          total_items: digest.total_items_count,
          has_scheduled_items: digest.has_scheduled_items,
        },
      })
      if (logError || !logId) errors.push('Digest audit receipt unavailable')

      results.push({
        userId: staff.id,
        role: staff.primary_role,
        canViewMoney: digest.can_view_money,
        status: dispatchStatus,
        logId,
      })
    }

    return new Response(JSON.stringify({ success: errors.length === 0, processed: results.length, errors, results }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch {
    return new Response(JSON.stringify({ error: 'Digest dispatch failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
