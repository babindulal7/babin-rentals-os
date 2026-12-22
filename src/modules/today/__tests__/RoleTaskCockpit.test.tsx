// @vitest-environment jsdom
// =============================================================================
// src/modules/today/__tests__/RoleTaskCockpit.test.tsx — UI Tests (T5-11, W61, W79)
// =============================================================================

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import RoleTaskCockpit from '../RoleTaskCockpit'
import type { SystemRole } from '../../../types/database'
import { DomainEvents, EVENT_TYPES } from '../../../events/eventBus'
import { fetchRoleTaskMetrics, type RoleTaskMetrics } from '../../../lib/queries/roleTasks'

const mockAuthUser = vi.hoisted(() => ({
  id: 'usr-wh-1',
  name: 'Raju Floor',
  role: 'Warehouse' as SystemRole,
}))

const mockNavigate = vi.fn()

vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: mockAuthUser, logout: vi.fn() }),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

// The real metrics read stays the default: the other cases depend on its mock figures.
vi.mock('../../../lib/queries/roleTasks', async () => {
  const actual = await vi.importActual<typeof import('../../../lib/queries/roleTasks')>('../../../lib/queries/roleTasks')
  return { ...actual, fetchRoleTaskMetrics: vi.fn(actual.fetchRoleTaskMetrics) }
})

function coordinatorMetrics(lateReturnsCount: number): RoleTaskMetrics {
  return {
    role: 'Coordinator',
    coordinator: {
      onlineRequestsCount: 3,
      quotesWaitingCount: 5,
      todayPickupsCount: 14,
      todayReturnsCount: 7,
      lateReturnsCount,
    },
  }
}

;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true

describe('RoleTaskCockpit Component (T5-11, W61, W79, W31)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    mockNavigate.mockClear()
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('renders Warehouse floor queues with 4 floor verbs and W31 early morning priority (Law 6)', async () => {
    mockAuthUser.role = 'Warehouse'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    // Allow async state resolution
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    // Verify 4 floor task cards rendered
    expect(container.textContent).toContain('Floor Work Queues')
    expect(container.textContent).toContain('Pack Queue')
    expect(container.textContent).toContain('Handover Queue')
    expect(container.textContent).toContain('Return Queue')
    expect(container.textContent).toContain('Reset & QC Queue')

    // W31: Verify early return badge rendered
    expect(container.textContent).toContain('Early (<6 AM)')

    // Law 6: Verify zero monetary figures (no Rs, NPR, Paisa)
    expect(container.textContent).not.toContain('Rs')
    expect(container.textContent).not.toContain('NPR')
    expect(container.textContent).not.toContain('paisa')

    // Verify floor verbs have ≥ 56px touch target
    const buttons = container.querySelectorAll<HTMLButtonElement>('button')
    expect(buttons.length).toBe(4)
    buttons.forEach((btn) => {
      expect(btn.style.minHeight).toBe('56px')
    })

    // All four floor verbs must land on the actual Operations queue selector.
    // The Operations screen reads ?queue=, not the legacy ?tab= parameter.
    for (const [label, expectedPath] of [
      ['Pack Gear', '/operations?queue=packing'],
      ['Start Handover', '/operations?queue=handover'],
      ['Intake Return', '/operations?queue=return'],
      ['Reset Gear', '/operations?queue=reset'],
    ] as const) {
      const button = Array.from(buttons).find((b) => b.textContent?.includes(label))
      expect(button, `Missing ${label} shortcut`).toBeDefined()
      await act(async () => {
        button?.click()
      })
      expect(mockNavigate).toHaveBeenLastCalledWith(expectedPath)
    }
  })

  it('renders Coordinator booking desk tasks (online requests, quotes waiting, movements)', async () => {
    mockAuthUser.role = 'Coordinator'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Booking Desk & Coordination')
    expect(container.textContent).toContain('Online Requests')
    expect(container.textContent).toContain('Quotes Waiting')
    expect(container.textContent).toContain('Late Returns')

    const reviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Review Requests')
    )
    expect(reviewBtn).toBeDefined()
    await act(async () => {
      reviewBtn?.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/rentals')

    const overdueBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Manage Overdue')
    )
    expect(overdueBtn).toBeDefined()
    await act(async () => {
      overdueBtn?.click()
    })
    expect(mockNavigate).toHaveBeenLastCalledWith('/operations?queue=return')
  })

  it('renders Accounts cockpit with financial cards and closing status', async () => {
    mockAuthUser.role = 'Accounts'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Financial Settlement & Invoices')
    expect(container.textContent).toContain('Outstanding Invoices')
    expect(container.textContent).toContain('Who Owes')
    expect(container.textContent).toContain('Daily Closing')

    // Accounts has money permissions: check that formatted figures appear
    expect(container.textContent).toContain('Rs')
  })

  it('renders Manager cockpit with approvals waiting, blocked gear, and movements (W57)', async () => {
    mockAuthUser.role = 'Manager'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Operations & Approvals Control')
    expect(container.textContent).toContain('Approvals Inbox')
    expect(container.textContent).toContain('Late & Blocked')
    expect(container.textContent).toContain("Today's Movements")

    const approvalsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open Approvals')
    )
    expect(approvalsBtn).toBeDefined()
    await act(async () => {
      approvalsBtn?.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/approvals')
  })

  it('renders Owner executive cockpit with all four W79 blocks', async () => {
    mockAuthUser.role = 'Owner'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Executive Cockpit (W79)')
    // 1. Approvals waiting
    expect(container.textContent).toContain('Approvals Waiting')
    // 2. Today's money (collected, owed, deposits held)
    expect(container.textContent).toContain("Today's Money")
    // 3. Late / blocked / damaged
    expect(container.textContent).toContain('Fleet Alerts')
    // 4. Business pulse (revenue, utilisation)
    expect(container.textContent).toContain('Business Pulse')

    const pulseBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open Pulse Report')
    )
    expect(pulseBtn).toBeDefined()
    await act(async () => {
      pulseBtn?.click()
    })
    expect(mockNavigate).toHaveBeenCalledWith('/reports/pulse')
  })

  it('renders Technician with identical floor task queues and zero money (Law 6)', async () => {
    mockAuthUser.role = 'Technician'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Floor Work Queues')
    expect(container.textContent).toContain('Pack Queue')
    expect(container.textContent).not.toContain('Rs')
  })

  it('renders Driver transport tasks with delivery and pickup counts and zero money (Law 6)', async () => {
    mockAuthUser.role = 'Driver'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('Delivery Dispatch Board')
    expect(container.textContent).toContain("Today's Deliveries")
    expect(container.textContent).toContain('Pending Pickups')
    expect(container.textContent).not.toContain('Rs')
  })

  it('labels unsourced live Driver counts instead of showing mock figures', async () => {
    mockAuthUser.role = 'Driver'
    vi.stubEnv('VITE_DATA_SOURCE', 'live')
    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <RoleTaskCockpit />
          </MemoryRouter>
        )
      })

      await act(async () => {
        await new Promise((r) => setTimeout(r, 50))
      })

      expect(container.textContent).toContain('Not tracked')
      expect(container.textContent).not.toContain('Today\'s Deliveries4')
      expect(container.textContent).not.toContain('Pending Pickups2')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('renders Client portal deck with active rentals and zero money figures (Law 6)', async () => {
    mockAuthUser.role = 'Client'

    await act(async () => {
      root.render(
        <MemoryRouter>
          <RoleTaskCockpit />
        </MemoryRouter>
      )
    })

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50))
    })

    expect(container.textContent).toContain('My Equipment & Bookings')
    expect(container.textContent).toContain('Active Rentals')
    expect(container.textContent).not.toContain('Rs')
  })

  it('refetches the Late Returns card when a rental returns, so it agrees with the overdue link on Today', async () => {
    mockAuthUser.role = 'Coordinator'
    const fetchMock = vi.mocked(fetchRoleTaskMetrics)
    const actual = await vi.importActual<typeof import('../../../lib/queries/roleTasks')>('../../../lib/queries/roleTasks')
    fetchMock.mockClear()
    let reads = 0
    fetchMock.mockImplementation(async () => {
      reads += 1
      return coordinatorMetrics(reads === 1 ? 2 : 0)
    })
    /** The number printed on the Late Returns card: its only all-digit span. */
    const lateReturnsCount = () => {
      const card = Array.from(container.querySelectorAll<HTMLElement>('.task-cockpit-card')).find((el) =>
        el.textContent?.includes('Late Returns')
      )
      return Array.from(card?.querySelectorAll('span') ?? []).find((span) => /^\d+$/.test(span.textContent ?? ''))?.textContent
    }

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <RoleTaskCockpit />
          </MemoryRouter>
        )
      })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50))
      })
      expect(lateReturnsCount()).toBe('2')

      await act(async () => {
        await DomainEvents.emit(EVENT_TYPES.RENTAL_RETURNED, { bookingNo: 'BK-2026-0001' })
      })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50))
      })

      expect(lateReturnsCount()).toBe('0')
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      fetchMock.mockImplementation(actual.fetchRoleTaskMetrics)
    }
  })
})
