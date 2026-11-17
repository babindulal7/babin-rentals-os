// @vitest-environment jsdom
// @ts-expect-error global IS_REACT_ACT_ENVIRONMENT for test environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true
import { act } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot, type Root } from 'react-dom/client'
import DepositSetup from '../DepositSetup'

const auth = vi.hoisted(() => ({ role: 'Owner' as string }))

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'USR-TEST', name: 'Tester', role: auth.role } }),
}))

const mockProducts = [
  {
    id: 'prod-1',
    name: 'Sony FX3 Cinema Camera',
    brand: 'Sony',
    model: 'FX3',
    asset_code: 'EQ-001',
    deposit_fixed: 10000,
    deposit_percent: null,
    replacement_value: 450000,
    status: 'Active',
    inventory_categories: { name: 'Cameras' },
  },
  {
    id: 'prod-2',
    name: 'Sony FE 24-70mm GM II',
    brand: 'Sony',
    model: '24-70 GM II',
    asset_code: 'EQ-002',
    deposit_fixed: null,
    deposit_percent: 15,
    replacement_value: 280000,
    status: 'Active',
    inventory_categories: { name: 'Lenses' },
  },
  {
    id: 'prod-3',
    name: 'Aputure 600d Pro',
    brand: 'Aputure',
    model: '600d',
    asset_code: 'EQ-003',
    deposit_fixed: null,
    deposit_percent: null,
    replacement_value: 220000,
    status: 'Active',
    inventory_categories: { name: 'Lighting' },
  },
]

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          order: vi.fn().mockResolvedValue({ data: mockProducts, error: null }),
        })),
      })),
    })),
  },
}))

vi.mock('../../../actions/inventory/bulkUpdateProducts', () => ({
  bulkUpdateProducts: vi.fn().mockResolvedValue({
    batch_id: 'batch-1',
    field: 'deposit_fixed',
    total_requested: 1,
    updated_count: 1,
    results: [{ id: 'prod-3', success: true }],
  }),
}))

describe('DepositSetup — T3-02 bulk editor and Law 6 role gating', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.clearAllMocks()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('restricts money-blind roles (Warehouse) under Law 6', async () => {
    auth.role = 'Warehouse'

    await act(async () => {
      root.render(<DepositSetup />)
    })

    expect(container.textContent).toMatch(/Deposit setup is a money role action/i)
    expect(container.textContent).not.toMatch(/Sony FX3/i)
  })

  it('renders products and calculates progress counter for money roles (Owner)', async () => {
    auth.role = 'Owner'

    await act(async () => {
      root.render(<DepositSetup />)
    })

    // Allow promise resolution
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(container.textContent).toContain('Sony FX3 Cinema Camera')
    expect(container.textContent).toMatch(/2 \/ 3 set \(67%\)/i)
    expect(container.textContent).toMatch(/Fixed Rs 10,000/i)
    expect(container.textContent).toMatch(/15% \(Rs 42,000\)/i)
    expect(container.textContent).toContain('None')
  })

  it('filters by "No deposit set" showing only unset products', async () => {
    auth.role = 'Coordinator'

    await act(async () => {
      root.render(<DepositSetup />)
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20))
    })

    expect(container.textContent).toContain('Sony FX3 Cinema Camera')

    // Find segmented control button for unset
    const unsetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('No deposit set'),
    )
    expect(unsetBtn).toBeDefined()

    await act(async () => {
      unsetBtn!.click()
    })

    expect(container.textContent).toContain('Aputure 600d Pro')
    expect(container.textContent).not.toContain('Sony FX3 Cinema Camera')
    expect(container.textContent).not.toContain('Sony FE 24-70mm GM II')
  })
})
