// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { BookingClientSection } from '../BookingClientSection'
import type { ClientRecord } from '../../../../lib/queries/clients'
import { rupees } from '../../../../lib/money'
import { gateContext } from '../../../../lib/fieldGating'
import { clientHealth } from '../clientHealth'

const sampleClient: ClientRecord = {
  id: 'client-1',
  name: 'Paramount Studios Nepal',
  email: 'paramount@ktm.np',
  phone: '9851000000',
  pan: '123456789',
  address: 'Kathmandu',
  clientType: 'Organisation',
  membership: 'Creator',
  isBlocked: false,
  outstandingPaisa: rupees(0),
  depositHeldPaisa: rupees(0),
  creditLimitPaisa: rupees(50000),
  creditUsedPaisa: rupees(0),
  currentRentalsCount: 0,
  activeBookings: [],
  lastRentalAd: '18 Jul 2026',
  lastRentalBs: '2083/04/03',
  contactPerson: {
    name: 'Anil',
    designation: 'Manager',
    phone: '9851000000',
  },
  kycStatus: 'Verified',
  kycDocsCount: 1,
  totalRentalsCount: 10,
  totalSpentPaisa: rupees(100000),
}

describe('BookingClientSection', () => {
  it('renders client section with selected client name and project fields', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const setProject = vi.fn()
    const onOpenHistory = vi.fn()

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <BookingClientSection
              open={true}
              onToggle={vi.fn()}
              client={sampleClient}
              clientPool={[sampleClient]}
              selectedClientId={sampleClient.id}
              clientFieldTouched={false}
              setClientFieldTouched={vi.fn()}
              addClientOpen={false}
              selectClient={vi.fn()}
              openAddClient={vi.fn()}
              quickViewOpen={false}
              setQuickViewOpen={vi.fn()}
              health={null}
              days={2}
              dayWord="days"
              canClientBalance={true}
              canBookingMoney={true}
              gctx={gateContext('Owner')}
              user={{ id: 'usr-1', name: 'Babin', role: 'Owner', isSharedDevice: false }}
              onOpenHistory={onOpenHistory}
              suppressClientListOnFocus={{ current: false }}
              clientFieldRef={{ current: null }}
              navigate={vi.fn()}
              isPhone={false}
              project="Feature Film A"
              setProject={setProject}
              kind="Commercial"
              setKind={vi.fn()}
              kindOther=""
              setKindOther={vi.fn()}
              govId="123456789"
              setGovId={vi.fn()}
            />
          </MemoryRouter>,
        )
      })

      expect(host.textContent).toContain('Paramount Studios Nepal')
      expect(host.textContent).toContain('Project')
      expect(host.textContent).toContain('Project Type')
      expect(host.textContent).not.toContain('Government ID / PAN')
      expect(host.textContent).not.toContain('New client')
      const history = host.querySelector<HTMLButtonElement>('[aria-label="Client History"]')!
      expect(history.textContent?.trim()).toBe('')
      expect(history.parentElement?.parentElement?.querySelector('input[role="combobox"]')).not.toBeNull()
      await act(async () => history.click())
      expect(onOpenHistory).toHaveBeenCalledOnce()
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })

  it.each(['Owner', 'Warehouse'] as const)('protects the client health warning for %s', async role => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const owingClient: ClientRecord = {
      ...sampleClient,
      outstandingPaisa: rupees(15000),
    }

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <BookingClientSection
              open={true}
              onToggle={vi.fn()}
              client={owingClient}
              clientPool={[owingClient]}
              selectedClientId={owingClient.id}
              clientFieldTouched={false}
              setClientFieldTouched={vi.fn()}
              addClientOpen={false}
              selectClient={vi.fn()}
              openAddClient={vi.fn()}
              quickViewOpen={false}
              setQuickViewOpen={vi.fn()}
              health={clientHealth(owingClient)}
              days={2}
              dayWord="days"
              canClientBalance={role === 'Owner'}
              canBookingMoney={role === 'Owner'}
              gctx={gateContext(role)}
              user={{ id: 'usr-1', name: 'Babin', role, isSharedDevice: false }}
              onOpenHistory={vi.fn()}
              suppressClientListOnFocus={{ current: false }}
              clientFieldRef={{ current: null }}
              navigate={vi.fn()}
              isPhone={false}
              project=""
              setProject={vi.fn()}
              kind=""
              setKind={vi.fn()}
              kindOther=""
              setKindOther={vi.fn()}
              govId=""
              setGovId={vi.fn()}
            />
          </MemoryRouter>,
        )
      })

      const warning = host.querySelector('[data-testid="client-credit-warning"]')
      expect(warning).not.toBeNull()
      expect(warning?.textContent).toContain('Client Credit Warning')
      if (role === 'Owner') {
        expect(warning?.textContent).toContain('15,000')
      } else {
        expect(host.innerHTML).not.toMatch(/Rs |15,000|50,000|Credit limit Rs/i)
      }
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })

  it.each(['Owner', 'Warehouse'] as const)('gates membership and priority badges for %s', async (role) => {
    const visible = role === 'Owner'
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    const mockMembership = {
      level: 'Creator' as const,
      label: 'Creator Pass',
      individualDiscountPct: 15,
      bundleDiscountPct: 7,
      monthlyBookingLimit: 4,
      simultaneousRentalLimit: 2,
      perks: ['Priority Booking', 'Zero-deposit privilege'],
      status: 'Active' as const,
      benefitsActive: true,
    }

    try {
      await act(async () => {
        root.render(
          <MemoryRouter>
            <BookingClientSection
              open={true}
              onToggle={vi.fn()}
              client={sampleClient}
              clientMembership={mockMembership}
              clientPool={[sampleClient]}
              selectedClientId={sampleClient.id}
              clientFieldTouched={false}
              setClientFieldTouched={vi.fn()}
              addClientOpen={false}
              selectClient={vi.fn()}
              openAddClient={vi.fn()}
              quickViewOpen={false}
              setQuickViewOpen={vi.fn()}
              health={null}
              days={2}
              dayWord="days"
              canClientBalance={visible}
              canBookingMoney={visible}
              gctx={gateContext(role)}
              user={{ id: 'usr-1', name: 'Babin', role, isSharedDevice: false }}
              onOpenHistory={vi.fn()}
              suppressClientListOnFocus={{ current: false }}
              clientFieldRef={{ current: null }}
              navigate={vi.fn()}
              isPhone={false}
              project=""
              setProject={vi.fn()}
              kind="Commercial"
              setKind={vi.fn()}
              kindOther=""
              setKindOther={vi.fn()}
              govId=""
              setGovId={vi.fn()}
            />
          </MemoryRouter>,
        )
      })

      const tierBadge = host.querySelector('[data-testid="client-membership-badge"]')
      expect(Boolean(tierBadge)).toBe(visible)
      if (visible) expect(tierBadge?.textContent).toContain('Creator')

      const priorityBadge = host.querySelector('[data-testid="priority-booking-badge"]')
      expect(Boolean(priorityBadge)).toBe(visible)
      if (visible) expect(priorityBadge?.textContent).toContain('Priority Booking')
    } finally {
      await act(async () => root.unmount())
      host.remove()
    }
  })
})
