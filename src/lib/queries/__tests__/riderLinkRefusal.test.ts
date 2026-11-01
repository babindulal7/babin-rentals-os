// @vitest-environment jsdom
/**
 * R4 (RULINGS-2026-11-01): a rider holding an unusable link gets one generic answer.
 *
 * `index.ts` runs under Deno and cannot be imported here, so its promises are pinned by reading the
 * source, as other suites do for SQL. The client half runs with IS_MOCK = false and a stubbed
 * `functions.invoke`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const invoke = vi.fn()
const rpc = vi.fn()

vi.mock('../../supabase', () => ({
  IS_MOCK: false,
  supabase: {
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    rpc: (...args: unknown[]) => rpc(...args),
    from: vi.fn(),
  },
}))

import {
  RIDER_LINK_INVALID_MESSAGE,
  fetchRiderJobByToken,
  riderCompleteJobDelivery,
  riderMarkJobPickedUp,
} from '../riderLink'

const edgeSource = readFileSync(
  resolve(__dirname, '../../../../supabase/functions/rider-link/index.ts'),
  'utf8',
)

/** A non-2xx answer the way supabase-js hands it back: `error.context` is the Response. */
function httpError(status: number, body: unknown) {
  return {
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify(body), { status }),
  }
}

describe('Edge Function refusal (R4)', () => {
  it('never puts the database message in a response body', () => {
    const serve = edgeSource.slice(edgeSource.indexOf('Deno.serve'))
    expect(serve).not.toMatch(/json\([^)]*(error|err)\.message/)
    expect(serve).not.toMatch(/JSON\.stringify\(\{ error: (error|err|message)/)
    expect(serve).not.toMatch(/\b410\b/)
  })

  it('answers get_job, pickup and deliver through the one refuseLink helper', () => {
    const serve = edgeSource.slice(edgeSource.indexOf('Deno.serve'))
    expect(serve.match(/refuseLink\(/g)).toHaveLength(3)
    const refuse = edgeSource.slice(edgeSource.indexOf('function refuseLink'), edgeSource.indexOf('async function sha256Hex'))
    expect(refuse).toContain('json(404, { error: RIDER_LINK_INVALID_MESSAGE })')
  })

  it('logs the reason but not the token or its hash', () => {
    expect(edgeSource).not.toMatch(/console\.\w+\([^)]*(token|tokenHash)\b/)
  })

  it('server faults say only that something went wrong', () => {
    expect(edgeSource).toContain("const RIDER_LINK_GENERIC_FAILURE = 'Something went wrong. Please try again.'")
    expect(edgeSource.match(/json\(500, \{ error: RIDER_LINK_GENERIC_FAILURE \}\)/g)).toHaveLength(2)
  })

  it('client and function use the same wording', () => {
    const m = edgeSource.match(/const RIDER_LINK_INVALID_MESSAGE = '([^']+)'/)
    expect(m?.[1]).toBe(RIDER_LINK_INVALID_MESSAGE)
  })
})

describe('browser client against a refused link (R4)', () => {
  beforeEach(() => {
    invoke.mockReset()
    rpc.mockReset()
  })

  it.each([
    ['fetch', () => fetchRiderJobByToken('tok')],
    ['pickup', () => riderMarkJobPickedUp('tok')],
    ['deliver', () => riderCompleteJobDelivery('tok', 'Suman Receiver')],
  ])('%s: shows the one generic message and never reaches rpc', async (_name, call) => {
    invoke.mockResolvedValue({ data: null, error: httpError(404, { error: RIDER_LINK_INVALID_MESSAGE }) })
    await expect(call()).rejects.toThrow(RIDER_LINK_INVALID_MESSAGE)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('an unreadable transport error shows the generic message, not transport wording', async () => {
    invoke.mockResolvedValue({ data: null, error: { message: 'Failed to send a request to the Edge Function' } })
    await expect(fetchRiderJobByToken('tok')).rejects.toThrow(RIDER_LINK_INVALID_MESSAGE)
  })

  it('an empty success body is treated as an unusable link', async () => {
    invoke.mockResolvedValue({ data: {}, error: null })
    await expect(fetchRiderJobByToken('tok')).rejects.toThrow(RIDER_LINK_INVALID_MESSAGE)
  })

  it('a blank token is still refused locally without a network call', async () => {
    await expect(fetchRiderJobByToken('   ')).rejects.toThrow('A valid rider delivery token is required.')
    expect(invoke).not.toHaveBeenCalled()
  })
})
