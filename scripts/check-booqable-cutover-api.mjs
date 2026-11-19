import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const collections = [
  'customers', 'product_groups', 'products', 'bundles', 'bundle_items',
  'price_structures', 'price_tiles', 'price_rulesets', 'stock_items', 'orders', 'plannings',
]

function booqableConnection(env) {
  const slug = env.BOOQABLE_COMPANY_SLUG?.trim()
  const token = env.BOOQABLE_ACCESS_TOKEN?.trim()
  if (!slug || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(slug)) {
    throw new Error('Set BOOQABLE_COMPANY_SLUG to the Booqable company slug.')
  }
  if (!token) throw new Error('Set BOOQABLE_ACCESS_TOKEN in the execution environment.')
  return {
    origin: `https://${slug}.booqable.com`,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' },
  }
}

async function readCollectionPage(connection, collection, page, size, fetchPage) {
  const url = new URL(`/api/4/${collection}`, connection.origin)
  url.searchParams.set('page[size]', String(size))
  url.searchParams.set(`fields[${collection}]`, 'created_at')
  if (page > 0) url.searchParams.set('page[number]', String(page))
  const response = await fetchPage(url, {
    method: 'GET',
    headers: connection.headers,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) return { status: response.status, rows: null }
  return { status: response.status, rows: (await response.json())?.data }
}

export async function checkBooqableCutoverApi(env = process.env, fetchPage = fetch) {
  const connection = booqableConnection(env)
  const results = []
  for (const collection of collections) {
    let result
    try {
      result = await readCollectionPage(connection, collection, 0, 1, fetchPage)
    } catch {
      results.push({ collection, outcome: 'request_failed' })
      continue
    }
    if (result.status === 401) throw new Error('Booqable rejected the access token (HTTP 401).')
    let outcome = 'unexpected_response'
    if (result.status < 200 || result.status >= 300) outcome = `http_${result.status}`
    else if (Array.isArray(result.rows)) outcome = result.rows.length ? 'readable' : 'empty_first_page'
    results.push({ collection, outcome })
  }
  return results
}

export async function countBooqableCutoverRecords(env = process.env, fetchPage = fetch) {
  const connection = booqableConnection(env)
  const results = []
  for (const collection of collections) {
    const ids = new Set()
    let complete = false
    // Request one more page after a short page because the server may cap page size.
    for (let page = 1; page <= 1000; page++) {
      let result
      try {
        result = await readCollectionPage(connection, collection, page, 100, fetchPage)
      } catch {
        throw new Error(`Could not read ${collection} page ${page}.`)
      }
      if (result.status < 200 || result.status >= 300) {
        throw new Error(`Booqable could not read ${collection} page ${page} (HTTP ${result.status}).`)
      }
      if (!Array.isArray(result.rows)) throw new Error(`Booqable returned an unexpected ${collection} response.`)
      if (result.rows.length === 0) {
        complete = true
        break
      }
      for (const row of result.rows) {
        if (typeof row?.id !== 'string' || !row.id.trim() || ids.has(row.id)) {
          throw new Error(`Booqable returned a missing or repeated record ID in ${collection} page ${page}.`)
        }
        ids.add(row.id)
      }
    }
    if (!complete) throw new Error(`Booqable did not return a final empty page for ${collection}.`)
    results.push({ collection, count: ids.size })
  }
  return results
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2)
    const census = args.length === 1 && args[0] === '--census'
    if (args.length && !census) throw new Error('Usage: node scripts/check-booqable-cutover-api.mjs [--census]')
    const results = census ? await countBooqableCutoverRecords() : await checkBooqableCutoverApi()
    console.log(JSON.stringify(results, null, 2))
    process.exitCode = census || results.every(({ outcome }) => ['readable', 'empty_first_page'].includes(outcome)) ? 0 : 1
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Booqable API preflight failed.')
    process.exitCode = 1
  }
}
