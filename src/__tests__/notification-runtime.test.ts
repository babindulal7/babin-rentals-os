import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }))
vi.mock('@supabase/supabase-js', () => ({ createClient }))

const serviceKey = 'synthetic-service-key'
const staffId = '00000000-0000-4000-8000-000000000001'
const activeStaff = { id: staffId, email: 'staff@example.invalid', full_name: 'Kit <Desk>', primary_role: 'Owner', is_active: true, deactivated_at: null as string | null }
const receive = vi.fn()
const fetchMock = vi.fn()
const rpc = vi.fn()
const from = vi.fn()
const env = new Map<string, string>()

function request(body: unknown, token = serviceKey, method = 'POST') {
  return new Request('https://edge.example.invalid/', {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  })
}

async function handler(name: 'morning-digest' | 'push-send'): Promise<(request: Request) => Promise<Response>> {
  if (name === 'morning-digest') await import('@edge-test/morning-digest')
  else await import('@edge-test/push-send')
  return receive.mock.calls[0]![0]
}

function digestQueries(preference: { data: { email_enabled: boolean } | null; error: unknown } = { data: null, error: null }) {
  const candidates = [
    activeStaff,
    { ...activeStaff, id: 'inactive', is_active: false },
    { ...activeStaff, id: 'inactive-with-activity-flag', deactivated_at: '2026-11-30T00:00:00Z' },
    ...['Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver', 'Client'].map(role => ({ ...activeStaff, id: 'scoped-' + role, primary_role: role })),
  ]
  let members = candidates
  const staff = {
    eq: vi.fn((column: 'id' | 'is_active', value: string | boolean) => {
      members = members.filter(member => member[column] === value)
      return staff
    }),
    is: vi.fn((column: 'deactivated_at', value: null) => {
      members = members.filter(member => member[column] === value)
      return staff
    }),
    then: (resolve: (result: { data: typeof candidates; error: null }) => unknown) =>
      Promise.resolve({ data: members, error: null }).then(resolve),
    in: vi.fn((column: 'primary_role', values: string[]) => {
      members = members.filter(member => values.includes(member[column]))
      return staff
    }),
    not: vi.fn(() => Promise.resolve({ data: null, error: { message: 'invalid input value for enum system_role' } })),
  }
  const prefs = {
    eq: vi.fn(() => prefs),
    maybeSingle: vi.fn().mockResolvedValue(preference),
  }
  from.mockImplementation((table: string) => ({ select: () => table === 'users' ? staff : prefs }))
  rpc.mockImplementation((name: string) => Promise.resolve({
    error: null,
    data: name === 'get_morning_digest'
      ? { target_date: '2026-12-01', has_scheduled_items: true, can_view_money: false, payments_due: [{ outstanding_paisa: 98765 }] }
      : name === 'claim_notification_dispatch' ? true : 'synthetic-receipt',
  }))
  return staff
}

beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  env.clear()
  env.set('SUPABASE_URL', 'https://database.example.invalid')
  env.set('SUPABASE_SERVICE_ROLE_KEY', serviceKey)
  env.set('RESEND_API_KEY', 'synthetic-resend-key')
  vi.stubGlobal('Deno', { serve: receive, env: { get: (name: string) => env.get(name) } })
  vi.stubGlobal('fetch', fetchMock)
  createClient.mockReturnValue({ from, rpc })
})

afterEach(() => vi.unstubAllGlobals())

describe('notification Edge handler runtime with synthetic recipients', () => {
  it('accepts the scheduled digest POST and sends only to active global-scope recipients through fake transport', async () => {
    const staff = digestQueries()
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: '00000000-0000-4000-8000-0000000000ab' }), { status: 200 }))
    const respond = await handler('morning-digest')
    const response = await respond(request({}))

    expect(response.status).toBe(200)
    expect(staff.eq).toHaveBeenCalledWith('is_active', true)
    expect(staff.is).toHaveBeenCalledWith('deactivated_at', null)
    expect(staff.in).toHaveBeenCalledWith('primary_role', ['Owner', 'Admin'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [, options] = fetchMock.mock.calls[0]!
    const message = JSON.parse(options.body)
    expect(message.to).toEqual([activeStaff.email])
    expect(options.redirect).toBe('error')
    expect(options.headers['Idempotency-Key']).toBe('morning-digest/2026-12-01/'+staffId)
    expect(message.html).toContain('Kit &lt;Desk&gt;')
    expect(message.html).not.toContain('Payments Due Today')
    expect(rpc).toHaveBeenCalledWith('get_morning_digest', { p_user_id: staffId, p_target_date: null })
    expect(rpc).toHaveBeenCalledWith('claim_notification_dispatch', { p_channel: 'morning_digest', p_event_key: '2026-12-01', p_recipient_id: staffId })
    expect(rpc).toHaveBeenCalledWith('record_email_send', expect.objectContaining({ p_status: 'sent', p_error: null }))
    expect(await response.json()).toMatchObject({ success: true, processed: 1, results: [{ status: 'sent' }] })
  })

  it.each([
    { data: null, error: { message: 'synthetic backend detail' }, status: 'error' },
    { data: { email_enabled: false }, error: null, status: 'skipped_opted_out' },
  ])('does not dispatch when preferences return $status', async preference => {
    digestQueries(preference)
    const respond = await handler('morning-digest')
    const response = await respond(request({ userId: staffId }))
    expect(await response.json()).toMatchObject({ results: [{ status: preference.status }] })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('never fetches a global digest for a scoped recipient requested explicitly', async () => {
    digestQueries()
    const respond = await handler('morning-digest')
    // A valid UUID not present among the eligible recipient rows.
    const response = await respond(request({ userId: '00000000-0000-4000-8000-000000000099' }))
    expect(await response.json()).toMatchObject({ success: true, processed: 0 })
    expect(rpc).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('previews without a provider and records no delivery', async () => {
    env.delete('RESEND_API_KEY')
    digestQueries()
    const respond = await handler('morning-digest')
    const response = await respond(request({ dryRun: true }))
    expect(await response.json()).toMatchObject({ success: true, results: [{ status: 'dry_run' }] })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('refuses scheduled delivery when the provider is unconfigured', async () => {
    env.delete('RESEND_API_KEY')
    digestQueries()
    const respond = await handler('morning-digest')
    expect((await respond(request({}))).status).toBe(503)
    expect(from).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('reports a provider refusal without keeping its response body', async () => {
    digestQueries()
    fetchMock.mockResolvedValue(new Response('synthetic provider detail', { status: 429 }))
    const respond = await handler('morning-digest')
    const response = await respond(request({}))
    expect(await response.json()).toMatchObject({
      success: false,
      errors: ['Email provider returned HTTP 429'],
      results: [{ status: 'failed' }],
    })
    expect(rpc).toHaveBeenCalledWith('record_email_send', expect.objectContaining({
      p_status: 'failed',
      p_error: 'Email provider returned HTTP 429',
    }))
  })

  it('records uncertain acceptance without false sent or automatic retry', async () => {
    digestQueries()
    fetchMock.mockResolvedValue(new Response('{}', { status: 200 }))
    const respond = await handler('morning-digest')
    expect(await (await respond(request({}))).json()).toMatchObject({
      success: false, errors: ['Email provider acceptance receipt unavailable'], results: [{ status: 'uncertain' }],
    })
    expect(rpc).toHaveBeenCalledWith('record_email_send', expect.objectContaining({ p_status: 'pending' }))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports an audit failure without dispatching twice', async () => {
    digestQueries()
    rpc.mockResolvedValueOnce({ data: { target_date: '2026-12-01' }, error: null })
    rpc.mockResolvedValueOnce({ data: true, error: null })
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'synthetic audit detail' } })
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: '00000000-0000-4000-8000-0000000000ab' })))
    const respond = await handler('morning-digest')
    const response = await respond(request({}))
    expect(await response.json()).toMatchObject({
      success: false,
      errors: ['Digest audit receipt unavailable'],
      results: [{ status: 'sent', logId: null }],
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed digest options before recipient lookup', async () => {
    const respond = await handler('morning-digest')
    expect((await respond(request({ dryRun: 'false' }))).status).toBe(400)
    expect(from).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects unauthorised and malformed push requests before any privileged calls', async () => {
    const respond = await handler('push-send')
    expect((await respond(request({}, 'synthetic-user-token'))).status).toBe(403)
    expect((await respond(request({}, serviceKey, 'GET'))).status).toBe(405)
    expect((await respond(request({ eventType: 'late_return', payload: [] }))).status).toBe(400)
    expect(createClient).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('holds authorised push delivery without privileged lookup or network calls', async () => {
    const respond = await handler('push-send')
    const response = await respond(request({ eventType: 'late_return', payload: { booking_id: staffId } }))
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ success: false })
    expect(rpc).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('suppresses duplicate claims and fails closed on unavailable claims', async () => {
    digestQueries()
    rpc.mockResolvedValueOnce({ data: { target_date: '2026-12-01' }, error: null })
    rpc.mockResolvedValueOnce({ data: false, error: null })
    rpc.mockResolvedValueOnce({ data: { target_date: '2026-12-01' }, error: null })
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'synthetic backend detail' } })
    const respond = await handler('morning-digest')
    expect(await (await respond(request({}))).json()).toMatchObject({ success: true, results: [{ status: 'skipped_duplicate' }] })
    expect(await (await respond(request({}))).json()).toMatchObject({ success: false, errors: ['Dispatch claim unavailable'] })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalledWith('record_email_send', expect.anything())
  })
})
