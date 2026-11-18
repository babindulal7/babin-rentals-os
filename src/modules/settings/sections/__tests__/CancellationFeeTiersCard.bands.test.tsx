// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CancellationFeeTiersCard, parseBandHours, parseBandPercent } from '../CancellationFeeTiersCard'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const calls = vi.hoisted(() => ({
  bands: [] as unknown[],
  inserts: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{ patch: Record<string, unknown>; id: string }>,
}))

vi.mock('../../../../lib/supabase', () => {
  const readBuilder = () => {
    const builder: Record<string, unknown> = {}
    for (const method of ['select', 'is', 'order', 'eq']) builder[method] = () => builder
    builder.then = (resolve: (value: { data: unknown; error: null }) => unknown) =>
      Promise.resolve({ data: calls.bands, error: null }).then(resolve)
    return builder
  }
  return {
    supabase: {
      from: () => ({
        select: () => readBuilder(),
        insert: (row: Record<string, unknown>) => {
          calls.inserts.push(row)
          return Promise.resolve({ error: null })
        },
        update: (patch: Record<string, unknown>) => ({
          eq: (_column: string, id: string) => {
            calls.updates.push({ patch, id })
            return Promise.resolve({ error: null })
          },
        }),
      }),
    },
  }
})

function setNativeValue(element: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('parseBandHours (R-9.6 band entry)', () => {
  it('accepts whole hours and refuses decimals, negatives and words', () => {
    expect(parseBandHours('48')).toEqual({ ok: true, hours: 48 })
    expect(parseBandHours('0')).toEqual({ ok: true, hours: 0 })
    for (const bad of ['-1', '2.5', 'two days', '']) {
      expect(parseBandHours(bad).ok).toBe(false)
    }
  })
})

describe('parseBandPercent (R-9.6 band entry)', () => {
  it('accepts 0 to 100 with up to two decimals', () => {
    expect(parseBandPercent('50')).toEqual({ ok: true, percent: 50 })
    expect(parseBandPercent('12.5')).toEqual({ ok: true, percent: 12.5 })
  })

  it('refuses anything above 100 or with a percent sign and says why', () => {
    for (const bad of ['101', '50%', 'abc', '']) {
      const result = parseBandPercent(bad)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.error).toContain('from 0 to 100')
    }
  })
})

describe('CancellationFeeTiersCard band entry (R-9.6, O-31)', () => {
  let container: HTMLDivElement
  let root: Root

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<CancellationFeeTiersCard />)
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }

  function submitForm(): void {
    const form = container.querySelector('form') as HTMLFormElement
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }

  beforeEach(() => {
    calls.bands = []
    calls.inserts = []
    calls.updates = []
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('says no fee applies while no band is entered', async () => {
    await mount()
    expect(container.textContent).toContain('No bands entered. No cancellation fee applies.')
  })

  it('states a saved band in words, with its own retire control', async () => {
    calls.bands = [{ id: 'band-1', notice_hours: 48, fee_percent: 50, retired_at: null, created_at: '2026-11-18T00:00:00Z' }]
    await mount()
    expect(container.textContent).toContain('48h notice — 50% fee')
    expect(container.querySelector('button')?.textContent).toContain('Retire 48h band')
  })

  it('shows the refusal inline and writes nothing when the percentage is out of range', async () => {
    await mount()
    const [hours, percent] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
      setNativeValue(hours!, '24')
      setNativeValue(percent!, '150')
    })
    await act(async () => {
      submitForm()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(container.textContent).toContain('Enter a percentage from 0 to 100')
    expect(calls.inserts).toHaveLength(0)
  })

  it('adds a band with a client key, the hours and the percentage', async () => {
    await mount()
    const [hours, percent] = Array.from(container.querySelectorAll('input')) as HTMLInputElement[]
    await act(async () => {
      setNativeValue(hours!, '48')
      setNativeValue(percent!, '50')
    })
    await act(async () => {
      submitForm()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(calls.inserts).toHaveLength(1)
    expect(calls.inserts[0]).toMatchObject({ notice_hours: 48, fee_percent: 50 })
    expect(typeof calls.inserts[0]!['client_uuid']).toBe('string')
  })

  it('retires a band by setting retired_at, never by deleting it (Law 3)', async () => {
    calls.bands = [{ id: 'band-1', notice_hours: 48, fee_percent: 50, retired_at: null, created_at: '2026-11-18T00:00:00Z' }]
    await mount()
    const retire = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retire 48h band'),
    ) as HTMLButtonElement
    await act(async () => {
      retire.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(calls.updates).toHaveLength(1)
    expect(calls.updates[0]!.id).toBe('band-1')
    expect(calls.updates[0]!.patch['retired_at']).toEqual(expect.any(String))
  })
})
