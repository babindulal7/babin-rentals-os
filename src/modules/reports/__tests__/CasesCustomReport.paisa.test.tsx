// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Paisa } from '../../../lib/money'
import type { Case } from '../../../data/cases'

const { MOCK_CASES } = vi.hoisted(() => ({
  MOCK_CASES: [
    {
      id: 'CS-2026-001',
      type: 'Damage',
      title: 'Cracked matte box filter',
      counterpartyType: 'Client',
      counterpartyName: 'Himalayan Lens Co.',
      openedAd: new Date('2026-08-01T00:00:00Z'),
      priority: 'High',
      status: 'Open',
      assessedPaisa: 1_000_000 as Paisa, // Rs 10,000
      chargedToClientPaisa: 400_000 as Paisa, // Rs 4,000
      depositAppliedPaisa: 200_000 as Paisa, // Rs 2,000
      insuranceClaimedPaisa: 150_000 as Paisa, // Rs 1,500
      warrantyCoveredPaisa: 0 as Paisa,
      recoveredFromPartnerPaisa: 50_000 as Paisa, // Rs 500
      absorbedPaisa: 200_000 as Paisa, // Rs 2,000
    } as unknown as Case,
  ],
}))

vi.mock('../../../lib/moneyVisibility', () => ({
  useCanViewMoney: () => true,
  useCanViewFinancialReports: () => true,
}))

vi.mock('../../../lib/device', () => ({
  useViewport: () => 'desktop',
}))

vi.mock('../../../lib/supabase', () => ({
  IS_MOCK: true,
  supabase: {},
}))

vi.mock('../../../lib/queries/cases', () => ({
  listCases: vi.fn(async () => ({ rows: MOCK_CASES, total: MOCK_CASES.length })),
}))

vi.mock('../../../data/rentals', () => ({
  ROWS: [
    {
      bookingNo: 'B-9001',
      client: 'Kathmandu Film House',
      project: 'Commercial Shoot',
      status: 'Confirmed',
      pickup: { ad: new Date('2026-08-10T00:00:00Z') },
      ret: { ad: new Date('2026-08-12T00:00:00Z') },
      amount: 5_000_000 as Paisa, // Rs 50,000
      due: 2_000_000 as Paisa, // Rs 20,000
    },
  ],
}))

vi.mock('../../../data/clients', () => ({
  CLIENTS_DATA: [],
}))

vi.mock('../../../data/cases', () => ({
  CASES: MOCK_CASES,
}))

import CasesReport from '../CasesReport'
import CustomReport from '../CustomReport'

let root: Root | undefined
let host: HTMLDivElement | undefined

async function mount(node: React.ReactElement) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(<MemoryRouter>{node}</MemoryRouter>)
  })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

afterEach(async () => {
  if (root) await act(async () => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
})

describe('CasesReport and CustomReport paisa formatting regressions', () => {
  it('CasesReport formats KPI totals and Insurance/Partner column without 100x multiplication', async () => {
    await mount(<CasesReport />)
    const text = host?.textContent ?? ''

    // Assessed = Rs 10,000; Recovered = 4,000 + 2,000 + 1,500 + 500 = Rs 8,000; Absorbed = Rs 2,000
    expect(text).toContain('Rs 10,000')
    expect(text).toContain('Rs 8,000')
    expect(text).toContain('Rs 2,000')
    expect(text).not.toContain('Rs 10,00,000')
    expect(text).not.toContain('Rs 8,00,000')
    expect(text).not.toContain('Rs 2,00,000')

    // Switch to Financial Settlement tab and verify Insurance / Partner = 1,500 + 500 = Rs 2,000 (not Rs 2,00,000)
    const finTab = Array.from(host?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Financial'),
    )
    expect(finTab).toBeDefined()
    await act(async () => {
      finTab?.click()
    })
    const finText = host?.textContent ?? ''
    expect(finText).toContain('Rs 2,000')
    expect(finText).not.toContain('Rs 2,00,000')
  })

  it('CustomReport formats paid amount and Aggregated Volume KPI without 100x multiplication', async () => {
    await mount(<CustomReport />)

    // Enable the "Paid Amount" column if present to assert row-level paid value too
    const paidCheckbox = Array.from(host?.querySelectorAll('label') ?? []).find((l) =>
      l.textContent?.includes('Paid'),
    )?.querySelector('input[type="checkbox"]') as HTMLInputElement | null | undefined
    if (paidCheckbox && !paidCheckbox.checked) {
      await act(async () => {
        paidCheckbox.click()
      })
    }

    const text = host?.textContent ?? ''

    // Booking total = Rs 50,000 (5,000,000 paisa); paid = Rs 30,000 (3,000,000 paisa)
    expect(text).toContain('Rs 50,000')
    expect(text).not.toContain('Rs 50,00,000')
    expect(text).not.toContain('Rs 30,00,000')
  })
})
