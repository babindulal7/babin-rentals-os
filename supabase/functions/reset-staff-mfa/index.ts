import { createClient } from 'npm:@supabase/supabase-js@2.112.0'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const adminTargets = new Set(['Manager', 'Coordinator', 'Accounts', 'Warehouse', 'Technician', 'Driver'])
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const reply = (status: number, body: object) => Response.json(body, { status, headers })

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, { error: 'Use POST.' })
  const token = request.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1]
  if (!token) return reply(401, { error: 'Sign in first.' })

  try {
    const url = Deno.env.get('SUPABASE_URL')
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!url || !key) return reply(503, { error: 'Factor reset is unavailable.' })
    const server = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: identity, error: authError } = await server.auth.getUser(token)
    if (authError || !identity.user) return reply(401, { error: 'Sign in again.' })
    const { data: verified, error: claimsError } = await server.auth.getClaims(token)
    if (claimsError || verified?.claims.sub !== identity.user.id || verified.claims.aal !== 'aal2') {
      return reply(403, { error: 'Verify your authenticator before resetting a factor.' })
    }

    const body = await request.json().catch(() => null)
    const { userId, factorId, clientUuid } = body ?? {}
    if (![userId, factorId, clientUuid].every((value) => typeof value === 'string' && uuid.test(value))) {
      return reply(400, { error: 'Provide a staff account, factor and request ID.' })
    }
    const actorId = identity.user.id
    if (actorId === userId.toLowerCase()) return reply(403, { error: 'Ask another authorized administrator to reset your factor.' })
    const { data: staff, error: staffError } = await server.from('users')
      .select('id, primary_role, is_active').in('id', [actorId, userId])
    if (staffError) return reply(503, { error: 'Could not check reset permissions.' })
    const actor = staff.find((row) => row.id === actorId)
    const target = staff.find((row) => row.id === userId.toLowerCase())
    if (!actor?.is_active || !target || target.primary_role === 'Client' ||
        (actor.primary_role !== 'Owner' && !(actor.primary_role === 'Admin' && adminTargets.has(target.primary_role)))) {
      return reply(403, { error: 'This account cannot reset that factor.' })
    }

    const audit = {
      client_uuid: clientUuid, table_name: 'mfa_factor_reset', record_id: target.id,
      actor_id: actorId, actor_role: actor.primary_role, event_class: 'session',
      category: 'Authentication', module: 'Authentication', action: 'Update',
      severity: 'High', status: 'Pending', reason: 'MFA reset request recorded before Auth mutation',
      new_values: { factor_id: factorId.toLowerCase() },
    }
    const { error: auditError } = await server.from('audit_events').insert(audit)
    if (auditError?.code === '23505') {
      const { data: previous, error } = await server.from('audit_events')
        .select('actor_id, table_name, record_id, new_values').eq('client_uuid', clientUuid).single()
      if (error || previous?.actor_id !== actorId || previous.table_name !== audit.table_name ||
          previous.record_id !== target.id || previous.new_values?.factor_id !== audit.new_values.factor_id) {
        return reply(409, { error: 'Use a new request ID for a different reset.' })
      }
    } else if (auditError) {
      return reply(503, { error: 'Could not audit the reset. No factor was changed.' })
    }

    const id = audit.new_values.factor_id
    const { data: factors, error: listError } = await server.auth.admin.mfa.listFactors({ userId: target.id })
    if (listError) return reply(503, { error: 'Could not check the account’s factors. Retry with the same request ID.' })
    if (factors.factors.some((factor) => factor.id === id)) {
      const { error } = await server.auth.admin.mfa.deleteFactor({ userId: target.id, id })
      if (error) return reply(503, { error: 'Could not confirm factor removal. Retry with the same request ID.' })
    }

    const timestamp = new Date().toISOString()
    const { error: metadataError } = await server.from('mfa_enrollments')
      .update({ reset_at: timestamp, updated_at: timestamp })
      .eq('user_id', target.id).eq('factor_id', id).is('reset_at', null)
    if (metadataError) return reply(503, { error: 'The factor is absent. Retry with the same request ID to finish recording the reset.' })
    return reply(200, { factorAbsent: true })
  } catch {
    return reply(503, { error: 'Could not confirm the reset. Retry with the same request ID.' })
  }
})
