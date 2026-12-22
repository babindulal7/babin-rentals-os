// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchDamagePhotos, type DamagePhoto } from '../../../lib/queries/damagePhotos'
import { getEvidenceSignedUrl } from '../../../lib/evidenceStorage'
import { DamagePhotos } from '../DamagePhotos'

vi.mock('../../../lib/queries/damagePhotos', () => ({ fetchDamagePhotos: vi.fn() }))
vi.mock('../../../lib/evidenceStorage', () => ({ getEvidenceSignedUrl: vi.fn() }))
;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const photo = (id: string, unitId: string): DamagePhoto =>
  ({ fileId: id, bookingId: 'b1', unitId, serial: `SN-${unitId}`, storagePath: `b1/direct/${id}.jpg`, savedAt: '2026-12-22T10:00:00Z' })

let host: HTMLDivElement
let root: Root
const mount = async (props: Partial<Parameters<typeof DamagePhotos>[0]> = {}) => {
  await act(async () => { root.render(<DamagePhotos bookingId="b1" {...props} />) })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}
beforeEach(() => {
  vi.mocked(getEvidenceSignedUrl).mockImplementation(async (path) => `https://files.test/${path}`)
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = '' })

describe('DamagePhotos', () => {
  it('shows every saved photo with the unit it belongs to', async () => {
    vi.mocked(fetchDamagePhotos).mockResolvedValue([photo('f1', 'u1'), photo('f2', 'u2')])
    await mount()
    expect([...host.querySelectorAll('img')].map((i) => i.alt)).toEqual(['Damage photo 1 of 2, serial SN-u1', 'Damage photo 2 of 2, serial SN-u2'])
    expect(host.querySelector('img')?.src).toBe('https://files.test/b1/direct/f1.jpg')
  })

  it('shows one unit only when asked for one', async () => {
    vi.mocked(fetchDamagePhotos).mockResolvedValue([photo('f1', 'u1'), photo('f2', 'u2')])
    await mount({ unitId: 'u2' })
    expect(host.querySelectorAll('img')).toHaveLength(1)
    expect(host.textContent).toContain('SN-u2')
  })

  it('opens a photo full size', async () => {
    vi.mocked(fetchDamagePhotos).mockResolvedValue([photo('f1', 'u1')])
    await mount()
    await act(async () => { host.querySelector<HTMLButtonElement>('button[aria-label^="Open damage photo 1"]')?.click() })
    expect(document.querySelector('[role="dialog"] img')).not.toBeNull()
  })

  it('says a photo cannot be opened instead of leaving it out', async () => {
    vi.mocked(fetchDamagePhotos).mockResolvedValue([photo('f1', 'u1')])
    vi.mocked(getEvidenceSignedUrl).mockResolvedValue(null)
    await mount()
    expect(host.querySelector('img')).toBeNull()
    expect(host.textContent).toContain('This photo could not be opened')
  })

  it('shows a failed load with Retry, never as no photos', async () => {
    vi.mocked(fetchDamagePhotos).mockRejectedValue(new Error('Damage photos could not be loaded.'))
    await mount()
    expect(host.textContent).toContain('Damage photos could not be loaded.')
    expect([...host.querySelectorAll('button')].some((b) => b.textContent?.includes('Retry'))).toBe(true)
    expect(host.textContent).not.toContain('No damage photos')
  })

  it('stays out of the way on a rental without damage when told to', async () => {
    vi.mocked(fetchDamagePhotos).mockResolvedValue([])
    await mount({ hideWhenEmpty: true })
    expect(host.textContent).toBe('')
  })
})
