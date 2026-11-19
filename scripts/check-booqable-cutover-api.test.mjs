import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkBooqableCutoverApi, countBooqableCutoverRecords } from './check-booqable-cutover-api.mjs'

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

test('counts through short pages and returns only collection counts', async () => {
  let requests = 0
  const result = await countBooqableCutoverRecords(env, async (url, options) => {
    requests++
    assert.equal(options.method, 'GET')
    const page = Number(url.searchParams.get('page[number]'))
    const data = page < 3 ? [{ id: `record-${page}`, attributes: { contact: 'fixture-only' } }] : []
    return new Response(JSON.stringify({ data }))
  })
  assert.equal(requests, 33)
  assert.equal(result.length, 11)
  assert.ok(result.every(row => row.count === 2 && Object.keys(row).length === 2))
})

test('aborts the census when a page repeats an ID or fails', async () => {
  await assert.rejects(countBooqableCutoverRecords(env, async () => (
    new Response(JSON.stringify({ data: [{ id: 'repeat' }] }))
  )), /repeated record ID in customers page 2/)
  await assert.rejects(countBooqableCutoverRecords(env, async (url) => (
    url.searchParams.get('page[number]') === '2'
      ? new Response('private response body', { status: 429 })
      : new Response(JSON.stringify({ data: [{ id: 'first' }] }))
  )), /customers page 2 \(HTTP 429\)/)
})
