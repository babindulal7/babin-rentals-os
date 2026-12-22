// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { loadMockClient } from '../../../lib/supabase'
import { fetchStaffDirectory } from '../../../lib/queries/staff'
import {
  inferCategoryFromName,
  cleanTasksForCategory,
  resetTasksForCategory,
  allTasksForCategory,
  queueTimeTone,
  type Category,
} from '@/data/reset'

/*
 * F-RC17-29 render fixture: the per-unit shape the other ResetWorkspace suites
 * use. One serialised unit per line, so each unit is one queue row.
 */
const B_RESET = '33333333-3333-4333-8333-333333333333'

vi.mock('../../../lib/queries/staff', () => ({ fetchStaffDirectory: vi.fn() }))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', name: 'Babin Shrestha', role: 'Warehouse', isSharedDevice: false },
    loading: false,
    isLocked: false,
  }),
}))

vi.mock('../../../lib/queries/bookings', () => ({
  fetchFloorBooking: async (ref: string) => ({
    id: '33333333-3333-4333-8333-333333333333',
    bookingNo: ref,
    stage: 'Returned',
    clientName: 'Kathmandu Visuals',
    project: 'Feature Film',
    pickupAtAd: '2026-10-20T00:15:00.000Z',
    returnAtAd: '2026-10-25T00:15:00.000Z',
    actualReturnAtAd: '2026-10-25T04:00:00.000Z',
    deliveryType: 'Client Pickup',
    isCancelled: false,
    isClosed: false,
    linesPresence: 'present',
    lines: [
      {
        id: 'line-1',
        qty: 1,
        lineType: 'Equipment',
        description: 'Alpha Camera',
        productId: 'prod-1',
        productName: 'Alpha Camera',
        trackingMode: 'Serialised',
        parentLineId: null,
        sortOrder: 1,
        unitsPresence: 'present',
        units: [{ id: 'unit-1', assetId: 'asset-alpha', serialNumber: 'SN-ALPHA-01', barcode: 'BC-ALPHA-01' }],
      },
      {
        id: 'line-2',
        qty: 1,
        lineType: 'Equipment',
        description: 'Beta Camera',
        productId: 'prod-2',
        productName: 'Beta Camera',
        trackingMode: 'Serialised',
        parentLineId: null,
        sortOrder: 2,
        unitsPresence: 'present',
        units: [{ id: 'unit-2', assetId: 'asset-beta', serialNumber: 'SN-BETA-02', barcode: 'BC-BETA-02' }],
      },
    ],
  }),
}))

vi.mock('../../../lib/queries/reset', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../lib/queries/reset')>()
  return { ...actual, getNextReservationsForUnits: async () => ({}) }
})

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

window.matchMedia = ((q: string) => ({
  matches: false,
  media: q,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

const ResetWorkspace = (await import('../ResetWorkspace')).default

describe('Reset Workspace Expansion (Phase 4)', () => {
  describe('inferCategoryFromName', () => {
    it('accurately classifies cinema cameras', () => {
      expect(inferCategoryFromName('Sony FX6 Full-Frame Cinema Camera')).toBe('Camera')
      expect(inferCategoryFromName('RED Komodo 6K Body')).toBe('Camera')
      expect(inferCategoryFromName('ARRI Alexa Mini LF')).toBe('Camera')
      expect(inferCategoryFromName('Blackmagic Pocket 6K Pro')).toBe('Camera')
    })

    it('accurately classifies cinema lenses', () => {
      expect(inferCategoryFromName('Canon CN-E 50mm T1.3 L F Cinema Prime')).toBe('Lens')
      expect(inferCategoryFromName('DZOFilm Pictor 20-55mm T2.8 Zoom')).toBe('Lens')
      expect(inferCategoryFromName('Sony FE 24-70mm f/2.8 GM II')).toBe('Lens')
    })

    it('accurately classifies power and battery accessories', () => {
      expect(inferCategoryFromName('Core SWX Hypercore NEO 98Wh V-Mount Battery')).toBe('Battery')
      expect(inferCategoryFromName('Anton Bauer Titon 150 V-Mount')).toBe('Battery')
    })

    it('accurately classifies monitors and transmission', () => {
      expect(inferCategoryFromName('SmallHD Indie 7 Touchscreen Monitor')).toBe('Monitor')
      expect(inferCategoryFromName('Atomos Ninja V+ 5.2" 8K HDMI Recorder')).toBe('Monitor')
    })

    it('accurately classifies media and storage', () => {
      expect(inferCategoryFromName('Angelbird 512GB AV PRO CFexpress Type B')).toBe('Media')
      expect(inferCategoryFromName('SanDisk 128GB Extreme PRO CFast Card')).toBe('Media')
    })

    it('accurately classifies support rigs and stabilization', () => {
      expect(inferCategoryFromName('DJI RS3 Pro Gimbal Stabilizer Combo')).toBe('Rig')
      expect(inferCategoryFromName('Sachtler Ace M Fluid Head Tripod')).toBe('Rig')
      expect(inferCategoryFromName('Tilta Mirage Matte Box')).toBe('Rig')
    })

    it('accurately classifies audio equipment', () => {
      expect(inferCategoryFromName('Sennheiser MKH 416 Shotgun Microphone')).toBe('Audio')
      expect(inferCategoryFromName('Rode Wireless GO II Dual Wireless System')).toBe('Audio')
    })

    it('falls back to Accessory for unknown items', () => {
      expect(inferCategoryFromName('Bongo Ties 10-pack Standard')).toBe('Accessory')
      expect(inferCategoryFromName('Generic Pelican 1510 Hard Case')).toBe('Accessory')
    })
  })

  describe('category-specific cleaning & reset task checklists', () => {
    const categories: Category[] = [
      'Camera',
      'Lens',
      'Battery',
      'Media',
      'Monitor',
      'Rig',
      'Audio',
      'Accessory',
    ]

    it('provides non-empty cleaning and reset task lists for every cinema category', () => {
      for (const cat of categories) {
        const cleanTasks = cleanTasksForCategory(cat)
        const resetTasks = resetTasksForCategory(cat)
        const allTasks = allTasksForCategory(cat)

        expect(cleanTasks.length).toBeGreaterThan(0)
        expect(resetTasks.length).toBeGreaterThan(0)
        expect(allTasks.length).toBe(cleanTasks.length + resetTasks.length)
      }
    })

    it('includes sensor & optical safety tasks specifically for camera and lenses', () => {
      const cameraTasks = allTasksForCategory('Camera')
      const lensTasks = allTasksForCategory('Lens')

      expect(cameraTasks.some((t) => t.toLowerCase().includes('sensor'))).toBe(true)
      expect(lensTasks.some((t) => t.toLowerCase().includes('element'))).toBe(true)
    })

    it('includes storage wipe / media format tasks for media category', () => {
      const mediaTasks = allTasksForCategory('Media')
      expect(mediaTasks.some((t) => t.toLowerCase().includes('format'))).toBe(true)
    })
  })

  describe('queue turnaround time indicators (queueTimeTone)', () => {
    it('returns danger tone when waiting minutes exceed 240m (4 hours)', () => {
      expect(queueTimeTone(241)).toBe('danger')
      expect(queueTimeTone(500)).toBe('danger')
    })

    it('returns progress tone when waiting minutes are between 121m and 240m', () => {
      expect(queueTimeTone(121)).toBe('progress')
      expect(queueTimeTone(240)).toBe('progress')
    })

    it('returns neutral tone for items under 120m (2 hours)', () => {
      expect(queueTimeTone(30)).toBe('neutral')
      expect(queueTimeTone(120)).toBe('neutral')
    })
  })
})

describe('ResetWorkspace Overall Progress (F-RC17-29)', () => {
  let container: HTMLDivElement
  let root: Root

  const flush = async (n = 4) => {
    for (let i = 0; i < n; i++) {
      await act(async () => {
        await Promise.resolve()
      })
    }
  }

  const overallProgress = (): string | undefined => {
    const label = [...container.querySelectorAll('span')].find((s) => s.textContent === 'Overall Progress')
    return label?.nextElementSibling?.textContent ?? undefined
  }

  const check = async (input: HTMLInputElement) => {
    await act(async () => {
      input.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await flush(1)
  }

  beforeAll(async () => {
    await loadMockClient()
  })

  beforeEach(() => {
    vi.mocked(fetchStaffDirectory).mockResolvedValue({ kind: 'ok', rows: [] })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await flush(4)
    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('F-RC17-29: Overall Progress counts only the row checklist, not category-only tasks', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={[`/rentals/${B_RESET}/reset`]}>
          <Routes>
            <Route path="/rentals/:id/reset" element={<ResetWorkspace />} />
          </Routes>
        </MemoryRouter>,
      )
    })
    await flush(6)

    // Select one unit: Alpha Camera is a Camera, so it also has Camera-only tasks.
    const pick = container.querySelector<HTMLInputElement>('input[type="checkbox"][aria-label="Select Alpha Camera"]')
    expect(pick).toBeInstanceOf(HTMLInputElement)
    await check(pick!)
    expect(overallProgress()).toBe('0 / 4')

    // One shared task from the row checklist (ROW_TASKS).
    const shared = [...container.querySelectorAll('label')]
      .find((l) => l.querySelector('span')?.textContent === 'Clean exterior body')
      ?.querySelector<HTMLInputElement>('input')
    expect(shared).toBeInstanceOf(HTMLInputElement)
    await check(shared!)

    // One category-only task: 'Clean sensor' is a Camera extra, not in ROW_TASKS.
    const categoryOnly = [...container.querySelectorAll('label')]
      .find((l) => l.textContent === 'Clean sensor')
      ?.querySelector<HTMLInputElement>('input')
    expect(categoryOnly).toBeInstanceOf(HTMLInputElement)
    await check(categoryOnly!)

    // Two ticks were recorded, but only one of them is on the four-task row checklist.
    expect(overallProgress()).toBe('1 / 4')
  })
})
