// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StickerCommand, StickerJob } from '../../lib/stickerPrintHistory'
import fixture from '../../lib/__tests__/fixtures/stickerRoundTrip.v1.json'

const mock = vi.hoisted(() => ({
  auth: { user: { id: 'staff', role: 'Warehouse' }, loading: false, isLocked: false },
  from: vi.fn(),
  rpc: vi.fn(),
  listInventory: vi.fn(),
  listUnits: vi.fn(),
}))
vi.mock('../../lib/auth', () => ({ useAuth: () => mock.auth }))
vi.mock('../../lib/supabase', () => ({ supabase: { from: mock.from, rpc: mock.rpc } }))
vi.mock('../../lib/queries/inventory', () => ({
  listInventory: mock.listInventory,
  listUnits: mock.listUnits,
  listInventoryCategories: vi.fn(),
}))
vi.mock('../../lib/exportAudit', () => ({ recordExport: vi.fn() }))
vi.mock('../../components/ui/Page', async () => ({
  Button: (await import('../../components/ui/Button')).Button,
  Card: (await import('../../components/ui/Card')).Card,
}))
import { CentralStickerQueue } from '../../modules/inventory/components/CentralStickerQueue'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const unit = fixture.unit_export.units[0]!
const firstReceipt = fixture.history_receipt.events[0]!
const firstJob: StickerJob = {
  id: 'job-1', unit_id: unit.unit_id, asset_tag: unit.asset_tag, attempt: 1,
  state: 'requested', revision: 1, requested_by: 'manager', requested_code: 'M1',
  assigned_to: null, assigned_code: null, local_job_id: null, updated_at: firstReceipt.reported_at,
}

let container: HTMLDivElement
let root: Root
let job: StickerJob

function button(label: string) {
  const hit = Array.from(container.querySelectorAll('button')).find(b => b.textContent?.trim() === label)
  if (!hit) throw new Error('Missing button: ' + label)
  return hit
}
function hasButton(label: string) {
  return Array.from(container.querySelectorAll('button')).some(b => b.textContent?.trim() === label)
}
async function render() {
  await act(async () => { root.render(<CentralStickerQueue />) })
}
async function click(label: string) {
  await act(async () => { button(label).click() })
}
async function upload(text: string) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: [{ size: text.length, text: async () => text }] })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
}

beforeEach(() => {
  vi.stubEnv('VITE_STICKER_CENTRAL_HISTORY', 'true')
  mock.auth = { user: { id: 'staff', role: 'Warehouse' }, loading: false, isLocked: false }
  job = { ...firstJob }
  mock.from.mockReset().mockImplementation((table: string) => {
    // Explicitly synthetic, no live Supabase or actual authorization emulation.
    const chain: Record<string, unknown> = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(async () => ({ data: table === 'sticker_print_jobs' ? [job] : table === 'product_units_v' ? [{ id: unit.unit_id, product_id: unit.product_id, asset_tag: unit.asset_tag }] : [], error: null })),
    }
    return chain
  })
  mock.listInventory.mockReset().mockResolvedValue({ total: 1, rows: [{
    id: unit.product_id, assetCode: unit.asset_code, name: unit.name, category: unit.category, shortName: null,
  }] })
  mock.listUnits.mockReset().mockResolvedValue({ total: 1, rows: [{
    id: unit.unit_id, productId: unit.product_id, assetTag: unit.asset_tag, serialNo: null, state: unit.status, retiredAtAd: null,
  }] })
  mock.rpc.mockReset().mockImplementation(async (_name: string, { p_payload }: { p_payload: StickerCommand }) => {
    job = {
      ...job, state: p_payload.action, revision: job.revision + 1,
      assigned_to: 'staff', assigned_code: 'W1',
      local_job_id: p_payload.source?.source_job_id ?? job.local_job_id,
    }
    return { data: {}, error: null }
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.unstubAllEnvs()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Central sticker queue — synthetic staff interaction', () => {
  it('defaults off and does not query when disabled, locked or loading', async () => {
    vi.stubEnv('VITE_STICKER_CENTRAL_HISTORY', '')
    await render()
    expect(container.textContent).toBe('')
    vi.stubEnv('VITE_STICKER_CENTRAL_HISTORY', 'true')
    mock.auth.isLocked = true
    await render()
    expect(container.textContent).toBe('')
    mock.auth.isLocked = false
    mock.auth.loading = true
    await render()
    expect(container.textContent).toBe('')
    expect(mock.from).not.toHaveBeenCalled()
    expect(mock.rpc).not.toHaveBeenCalled()
  })

  it.each(['Technician', 'Driver', 'Accountant'])('hides central queue from %s', async role => {
    mock.auth.user.role = role
    await render()
    expect(container.textContent).toBe('')
    expect(mock.from).not.toHaveBeenCalled()
    expect(mock.rpc).not.toHaveBeenCalled()
  })

  it('claims, previews and records only the explicitly selected receipt outcome', async () => {
    await render()
    expect(hasButton('Download claimed unit')).toBe(false)
    await click('Claim for myself')
    expect(mock.rpc).toHaveBeenCalledTimes(1)
    expect(mock.rpc.mock.calls[0]?.[1]).toMatchObject({
      p_payload: { action: 'claimed', expected_actor: 'staff', expected_revision: 1, unit_id: unit.unit_id, source: null },
    })
    expect(hasButton('Download claimed unit')).toBe(true)
    await click('Select for receipt review')
    // Only the first local submission, not the failed outcome or a later attempt.
    await upload(JSON.stringify({ ...fixture.history_receipt, events: fixture.history_receipt.events.slice(0, 2) }))
    expect(mock.rpc).toHaveBeenCalledTimes(1)
    expect(container.textContent).toContain('2 reports loaded.')
    await click('I checked this outcome — record')
    expect(mock.rpc).toHaveBeenCalledTimes(2)
    expect(mock.rpc.mock.calls[1]?.[1]).toMatchObject({
      p_payload: { action: 'submitted', expected_revision: 2, asset_tag: unit.asset_tag, source: firstReceipt },
    })
    expect(hasButton('Download claimed unit')).toBe(false)
    expect(hasButton('Applied')).toBe(false)
    expect(container.textContent).toContain('Physical outcome is operator-attested.')
  })

  it('downloads the exact claimed synthetic unit without finance fields or a stage write', async () => {
    job = { ...firstJob, state: 'claimed', revision: 2, assigned_to: 'staff', assigned_code: 'W1' }
    const capture = vi.fn((_blob: Blob) => 'blob:synthetic')
    const revoke = vi.fn()
    vi.useFakeTimers()
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: capture, revokeObjectURL: revoke }))
    const anchor = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    await render()
    await click('Download claimed unit')
    expect(anchor).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledTimes(1)
    await act(async () => { vi.advanceTimersByTime(1000) })
    expect(revoke).toHaveBeenCalledWith('blob:synthetic')
    vi.useRealTimers()
    const blob = capture.mock.calls[0]![0]
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
    expect(JSON.parse(text)).toEqual({ schema: fixture.unit_export.schema, units: fixture.unit_export.units })
    expect(mock.listInventory.mock.calls[0]?.[0]).toMatchObject({ withMoney: false })
    expect(mock.listUnits.mock.calls[0]?.[1]).toMatchObject({ withMoney: false })
    expect(mock.rpc).not.toHaveBeenCalled()
    expect(container.textContent).toContain('Nothing has been submitted or printed')
  })

  it('keeps a failed RPC pending and retries the identical command', async () => {
    await render()
    mock.rpc.mockResolvedValueOnce({ data: null, error: { message: 'synthetic failure' } })
    await click('Claim for myself')
    const original = mock.rpc.mock.calls[0]?.[1]
    expect(container.textContent).toContain('Not confirmed.')
    expect(button('Claim for myself').disabled).toBe(true)
    await click('Retry unchanged request')
    expect(mock.rpc).toHaveBeenCalledTimes(2)
    expect(mock.rpc.mock.calls[1]?.[1]).toEqual(original)
    expect(hasButton('Retry unchanged request')).toBe(false)
  })

  it('clears the receipt preview on account switch and denies handoff to other staff', async () => {
    job = { ...firstJob, state: 'claimed', revision: 2, assigned_to: 'staff', assigned_code: 'W1' }
    await render()
    await click('Select for receipt review')
    await upload(JSON.stringify({ ...fixture.history_receipt, events: [firstReceipt] }))
    expect(hasButton('I checked this outcome — record')).toBe(true)
    mock.auth.user = { id: 'another-staff', role: 'Warehouse' }
    await render()
    expect(hasButton('Download claimed unit')).toBe(false)
    expect(hasButton('I checked this outcome — record')).toBe(false)
    expect(container.textContent).toContain('0 reports loaded.')
    expect(mock.rpc).not.toHaveBeenCalled()
  })

  it('clears stale receipt evidence after an invalid upload and never writes on preview', async () => {
    job = { ...firstJob, state: 'claimed', revision: 2, assigned_to: 'staff', assigned_code: 'W1' }
    await render()
    await click('Select for receipt review')
    await upload(JSON.stringify({ ...fixture.history_receipt, events: [firstReceipt] }))
    expect(hasButton('I checked this outcome — record')).toBe(true)
    await upload('not-json')
    expect(container.textContent).toContain('Invalid receipt file.')
    expect(hasButton('I checked this outcome — record')).toBe(false)
    expect(mock.rpc).not.toHaveBeenCalled()
  })

  it('uses wrapping-safe job rows, file input and 44px action targets', async () => {
    job = { ...firstJob, asset_tag: 'X'.repeat(118) }
    await render()
    const row = Array.from(container.querySelectorAll('li')).find(el => el.textContent?.includes(job.asset_tag))!
    expect(row.style.overflowWrap).toBe('anywhere')
    expect(row.style.minWidth).toBe('0px')
    expect(container.querySelector<HTMLInputElement>('input[type="file"]')?.style.maxWidth).toBe('100%')
    expect(button('Claim for myself').style.minHeight).toBe('44px')
    // jsdom does not measure real viewport layout; browser acceptance remains required.
  })
})
