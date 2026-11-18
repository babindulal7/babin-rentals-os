import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const collections = [
  'customers', 'product_groups', 'products', 'bundles', 'bundle_items',
  'price_structures', 'price_tiles', 'price_rulesets', 'stock_items', 'orders', 'plannings',
]

export async function checkBooqableCutoverApi(env = process.env, fetchPage = fetch) {
  const slug = env.BOOQABLE_COMPANY_SLUG?.trim()
  const token = env.BOOQABLE_ACCESS_TOKEN?.trim()
  if (!slug || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(slug)) {
    throw new Error('Set BOOQABLE_COMPANY_SLUG to the Booqable company slug.')
  }
  if (!token) throw new Error('Set BOOQABLE_ACCESS_TOKEN in the execution environment.')

  const results = []
  for (const collection of collections) {
    const url = new URL(`/api/4/${collection}`, `https://${slug}.booqable.com`)
    url.searchParams.set('page[size]', '1')
    url.searchParams.set(`fields[${collection}]`, 'created_at')
    let outcome = 'request_failed'
    try {
      const response = await fetchPage(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.api+json' },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      })
      if (response.status === 401) throw new Error('authentication_failed')
      if (!response.ok) {
        outcome = `http_${response.status}`
      } else {
        const payload = await response.json()
        if (Array.isArray(payload?.data)) outcome = payload.data.length ? 'readable' : 'empty_first_page'
        else outcome = 'unexpected_response'
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'authentication_failed') {
        throw new Error('Booqable rejected the access token (HTTP 401).')
      }
    }
    results.push({ collection, outcome })
  }
  return results
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const results = await checkBooqableCutoverApi()
    console.log(JSON.stringify(results, null, 2))
    process.exitCode = results.every(({ outcome }) => ['readable', 'empty_first_page'].includes(outcome)) ? 0 : 1
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Booqable API preflight failed.')
    process.exitCode = 1
  }
}
