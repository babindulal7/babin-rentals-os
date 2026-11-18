import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBooqableCutoverApi } from './check-booqable-cutover-api.mjs'

const env = { BOOQABLE_COMPANY_SLUG: 'fixture-company', BOOQABLE_ACCESS_TOKEN: 'fixture-token' }

test('checks only sparse, read-only collection access and omits the record data', async () => {
  const requests = []
  const results = await checkBooqableCutoverApi(env, async (url, options) => {
    requests.push(url.pathname)
    assert.equal(url.origin, 'https://fixture-company.booqable.com')
    assert.equal(url.searchParams.get('page[size]'), '1')
    assert.equal(url.searchParams.get(`fields[${url.pathname.split('/').at(-1)}]`), 'created_at')
    assert.equal(options.method, 'GET')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.Authorization, 'Bearer fixture-token')
    return new Response(JSON.stringify({ data: [{ id: 'fixture-record' }] }))
  })
  assert.equal(requests.length, 11)
  assert.equal(results.length, requests.length)
  assert.ok(results.every(row => row.outcome === 'readable' && Object.keys(row).length === 2))
})

test('refuses a missing token or invalid company slug before sending a request', async () => {
  const noRequest = async () => assert.fail('No network request expected')
  await assert.rejects(checkBooqableCutoverApi({ ...env, BOOQABLE_ACCESS_TOKEN: '' }, noRequest), /BOOQABLE_ACCESS_TOKEN/)
  await assert.rejects(checkBooqableCutoverApi({ ...env, BOOQABLE_COMPANY_SLUG: 'a.example.com' }, noRequest), /BOOQABLE_COMPANY_SLUG/)
})

test('stops on rejected authentication without logging the response body', async () => {
  let attempts = 0
  await assert.rejects(checkBooqableCutoverApi(env, async () => {
    attempts++
    return new Response('private response body', { status: 401 })
  }), { message: 'Booqable rejected the access token (HTTP 401).' })
  assert.equal(attempts, 1)
})
