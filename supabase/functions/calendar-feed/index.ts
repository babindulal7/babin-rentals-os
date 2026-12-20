// =============================================================================
// calendar-feed/index.ts — Supabase Edge Function for Private iCal Calendar Feed (T4-10, B28, B29, K5)
// =============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { calendarFeedTokenHash } from '../_shared/calendarFeedTokenHash.ts'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || ''
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''

    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration error: missing service keys' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Token from query param: /calendar-feed?token=<raw_token>
    const url = new URL(req.url)
    const rawToken = url.searchParams.get('token')

    if (!rawToken || typeof rawToken !== 'string') {
      return new Response(
        'Invalid or missing token. Use ?token=<your_raw_token>',
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'text/plain' } }
      )
    }

    // Hash the token exactly as create_calendar_feed_token stores it:
    // md5(raw) || md5(raw || 'salt'). bug-review 2026-12-15 #38: this used to
    // send md5(raw) twice, so no feed URL ever matched.
    const tokenHash = calendarFeedTokenHash(rawToken.trim())

    // Call the get_calendar_feed RPC
    const { data: icalData, error } = await supabase.rpc('get_calendar_feed', {
      p_token_hash: tokenHash,
    })

    if (error) {
      // RULING 2026-12-20 (fix 4): the database message is never returned, and only its
      // code is logged. Only a status class and a fixed sentence reach the calendar app.
      const revoked = error.message.includes('revoked') || error.message.includes('Invalid')
      console.warn(`[calendar-feed] refused: code=${(error as { code?: string }).code ?? 'unknown'}`)
      return new Response(
        revoked
          ? 'This calendar link is no longer valid. Ask the office for a new link.'
          : 'Calendar feed not found.',
        { status: revoked ? 410 : 404, headers: { ...corsHeaders, 'Content-Type': 'text/plain' } }
      )
    }

    if (!icalData) {
      return new Response(
        'No calendar data',
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'text/plain' } }
      )
    }

    // Return iCal with proper headers
    return new Response(icalData, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="babin-rentals-jobs.ics"',
        'Cache-Control': 'no-store, must-revalidate',
      },
    })
  } catch (err: unknown) {
    // RULING 2026-12-20 (fix 4): log the exception name only; return a fixed message.
    console.error(`[calendar-feed] unhandled: ${err instanceof Error ? err.name : 'non-error'}`)
    return new Response(
      'Internal Server Error',
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'text/plain' } }
    )
  }
})