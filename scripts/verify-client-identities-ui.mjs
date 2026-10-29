// T2-12 browser acceptance against an isolated localhost mock preview only.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.T212_PLAYWRIGHT_PACKAGE || 'playwright')
const origin = 'http://127.0.0.1:3012'
const output = resolve('docs/verification/t2-12-20261028/browser')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({ headless: true, ...(process.platform === 'win32' ? { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' } : {}) })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await context.route('**/*', (route) => {
  const url = route.request().url()
  return url.startsWith(origin + '/') || /^(data:|blob:)/.test(url) ? route.continue() : route.abort()
})
await context.addInitScript(() => {
  localStorage.setItem('babin-onboarding-completed', 'true')
  localStorage.setItem('br-theme-mode', 'light')
})
const page = await context.newPage()
page.setDefaultTimeout(60_000)
page.setDefaultNavigationTimeout(90_000)
const errors = []
const pending = new Set()
page.on('request', (request) => pending.add(request.url()))
page.on('requestfinished', (request) => pending.delete(request.url()))
page.on('requestfailed', (request) => pending.delete(request.url()))
page.on('pageerror', (error) => errors.push(error.message))
const results = []
const check = (condition, message) => { if (!condition) throw new Error(message) }
async function go(path) {
  await page.goto(origin + path, { waitUntil: 'domcontentloaded' })
  await page.waitForLoadState('networkidle', { timeout: 90_000 })
  await page.evaluate(() => document.fonts.ready)
}
async function signIn(role) {
  await go('/login')
  await page.evaluate(async (wantedRole) => {
    const { mockSupabase, MOCK_LOGINS } = await import('/src/lib/__mocks__/client.ts')
    const login = MOCK_LOGINS.find((entry) => entry.role === wantedRole)
    if (!login) throw new Error('Unknown mock role')
    const result = await mockSupabase.auth.signInWithPassword({ email: login.email, password: 'mock-only' })
    if (result.error) throw new Error('Mock sign-in failed')
  }, role)
}
async function capture(name, role, width) {
  await page.setViewportSize({ width, height: 1000 })
  await page.waitForTimeout(120)
  const layout = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }))
  check(layout.scroll <= layout.viewport + 1, `${name}/${role}/${width}: horizontal overflow`)
  await page.screenshot({ path: resolve(output, `${name}-${role}-${width}.png`), fullPage: true })
  results.push({ name, role, width, ...layout, passed: true })
}
try {
  await signIn('Owner')
  const record = await page.evaluate(async () => {
    const { mockSupabase } = await import('/src/lib/__mocks__/client.ts')
    const bookings = await mockSupabase.from('bookings').select('id, booking_no, client_id, stage')
    const booking = bookings.data?.find((row) => row.stage === 'Packed')
    if (!booking) throw new Error('The explicit mock corpus has no Packed booking')
    const client = await mockSupabase.from('clients').select('id, client_code').eq('id', booking.client_id).single()
    const auth = await mockSupabase.auth.getSession()
    return { bookingId: booking.id, bookingNo: booking.booking_no, clientId: booking.client_id, clientCode: client.data.client_code, ownerId: auth.data.session.user.id }
  })
  await go(`/rentals/${record.bookingNo}/handover`)
  await page.getByText('Add a valid government ID with a photo on file before handover.', { exact: true }).waitFor()
  results.push({ name: 'first-client-proof-required', passed: true })
  await page.evaluate(async (data) => {
    const { uploadClientIdentityPhoto } = await import('/src/lib/clientIdentityStorage.ts')
    const { recordIdDocument } = await import('/src/actions/clients/recordIdDocument.ts')
    const { createClientCollector } = await import('/src/actions/clients/manageCollector.ts')
    const binary = atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ4sAAAAASUVORK5CYII=')
    const file = new Blob([Uint8Array.from(binary, (character) => character.charCodeAt(0))], { type: 'image/png' })
    const photo = await uploadClientIdentityPhoto({ file, clientId: data.clientId, userId: data.ownerId })
    const ctx = { userId: data.ownerId, role: 'Owner' }
    await recordIdDocument({ clientId: data.clientId, idType: 'citizenship_card', idNumber: 'MOCK-ID-582914', evidenceFileId: photo.id }, ctx)
    await createClientCollector({ clientId: data.clientId, name: 'Known mock collector', phone: '9801111111', evidenceFileId: photo.id }, ctx)
  }, record)
  for (const role of ['Owner', 'Warehouse']) {
    await signIn(role)
    await go(`/rentals/${record.bookingNo}/handover`)
    await page.getByText(/ID on file\s*✓/).waitFor()
    const collector = page.getByRole('button', { name: /Known mock collector/ })
    check(await collector.getAttribute('aria-pressed') === 'false', 'Receiver was automatically selected')
    await collector.click()
    check(await collector.getAttribute('aria-pressed') === 'true', 'One tap did not select the receiver')
    check(await page.getByRole('checkbox', { name: 'Government ID Verified' }).isChecked(), 'Stored ID was not reused')
    check(await page.getByRole('checkbox', { name: 'Booking Authorization Verified' }).isChecked(), 'Saved collector was not authorized')
    if (role === 'Warehouse') check(!(await page.locator('body').innerText()).includes('MOCK-ID-582914'), 'Warehouse DOM exposed an ID number')
    for (const width of [375, 820, 1440]) await capture('handover-known-receiver', role, width)
    await go(`/clients/${record.clientCode}?tab=documents`)
    await page.getByRole('tab', { name: 'Documents', exact: true }).click()
    await page.getByText(/ID on file$/).last().waitFor()
    if (role === 'Warehouse') {
      check(!(await page.locator('body').innerText()).includes('MOCK-ID-582914'), 'Client detail exposed an ID number')
      check(await page.getByRole('button', { name: 'View ID photo', exact: true }).count() === 0, 'Warehouse can open an ID photo')
    } else {
      await page.getByRole('button', { name: 'View ID photo', exact: true }).click()
      await page.getByAltText('Client identity document').waitFor()
      await page.keyboard.press('Escape')
      await page.getByAltText('Client identity document').waitFor({ state: 'hidden' })
    }
    for (const width of [375, 820, 1440]) await capture('client-documents', role, width)
    await go(`/rentals/${record.bookingNo}/handover`)
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false })
      dispatchEvent(new Event('offline'))
    })
    await page.getByText('Connect to the internet to add identity records or complete handover.', { exact: true }).waitFor()
    results.push({ name: 'offline-blocked', role, passed: true })
  }
  check(errors.length === 0, `Browser errors: ${errors.join('; ')}`)
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ passed: true, localMockOnly: true, results, errors }, null, 2))
  console.log(JSON.stringify({ passed: true, checks: results.length, errors: errors.length }))
} catch (error) {
  writeFileSync(resolve(output, 'results.json'), JSON.stringify({ passed: false, results, errors, pending: [...pending], error: String(error), url: page.url() }, null, 2))
  await page.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {})
  throw error
} finally {
  await browser.close()
}
