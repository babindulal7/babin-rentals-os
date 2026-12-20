// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CreatePurchaseRequestModal, resolveDraftCost } from '../modals/CreatePurchaseRequestModal'
import { DomainEvents, EVENT_TYPES } from '../../../events/eventBus'
import { rupees } from '../../../lib/money'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

// RULING 2026-12-20: O-71 (a) — the draft form is tested as a floor role and as a money role.
let currentRole = 'Owner'
vi.mock('../../../lib/auth', () => ({
  useAuth: () => ({ user: { id: 'user-1', name: 'Floor Operator', role: currentRole } }),
}))

const TITLE = 'Sony FE 70-200mm f/2.8 GM OSS II'
const JUSTIFICATION = 'Eliminates external vendor rental cost during peak season'

/** React-controlled inputs need the native setter, then an input event, to notice a change. */
function typeInto(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

/** The form's labels are not bound to their inputs, so the input is the label's sibling. */
function fieldByLabel(label: string): HTMLInputElement | null {
  const found = Array.from(document.querySelectorAll('label')).find((l) => l.textContent?.includes(label))
  return found?.parentElement?.querySelector('input') ?? null
}

function submitButton(): HTMLButtonElement | undefined {
  return Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.includes('Submit Purchase Request'))
}

type EmittedPr = {
  fleetItemName: string
  estimatedUnitCost: number
  totalEstimatedCost: number
}

describe('CreatePurchaseRequestModal — O-71 (a) floor drafts carry no cost', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    currentRole = 'Owner'
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  async function renderModal(onSuccess = vi.fn()) {
    await act(async () => {
      root.render(<CreatePurchaseRequestModal isOpen={true} onClose={vi.fn()} onSuccess={onSuccess} />)
    })
    return onSuccess
  }

  it('floor role (Warehouse): hides the unit cost input and the outlay line', async () => {
    currentRole = 'Warehouse'
    await renderModal()

    expect(document.body.textContent).toContain('Create Equipment Purchase Request')
    expect(document.body.textContent).not.toContain('Unit Est. Cost')
    expect(document.body.textContent).not.toContain('Total Estimated Outlay')
    expect(fieldByLabel('Unit Est. Cost')).toBeNull()
  })

  it('floor role (Technician): submits a draft whose cost fields are zero', async () => {
    currentRole = 'Technician'
    const onSuccess = await renderModal()
    const emit = vi.spyOn(DomainEvents, 'emit').mockResolvedValue(undefined)

    await act(async () => {
      typeInto(fieldByLabel('Equipment Name / Model') as HTMLInputElement, TITLE)
      typeInto(document.querySelector('textarea') as HTMLTextAreaElement, JUSTIFICATION)
    })
    await act(async () => {
      submitButton()?.click()
    })

    expect(emit).toHaveBeenCalledTimes(1)
    const [eventName, payload] = emit.mock.calls[0] as unknown as [string, EmittedPr]
    expect(eventName).toBe(EVENT_TYPES.PURCHASE_REQUEST_UPDATED)
    expect(payload.fleetItemName).toBe(TITLE)
    expect(payload.estimatedUnitCost).toBe(rupees(0))
    expect(payload.totalEstimatedCost).toBe(rupees(0))
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })

  it('money role (Owner): keeps the unit cost input and the outlay line, and records the typed cost', async () => {
    currentRole = 'Owner'
    const onSuccess = await renderModal()
    const emit = vi.spyOn(DomainEvents, 'emit').mockResolvedValue(undefined)

    expect(document.body.textContent).toContain('Unit Est. Cost (Rs)')
    expect(document.body.textContent).toContain('Total Estimated Outlay')

    await act(async () => {
      typeInto(fieldByLabel('Equipment Name / Model') as HTMLInputElement, TITLE)
      typeInto(fieldByLabel('Quantity') as HTMLInputElement, '2')
      typeInto(fieldByLabel('Unit Est. Cost') as HTMLInputElement, '1500')
      typeInto(document.querySelector('textarea') as HTMLTextAreaElement, JUSTIFICATION)
    })
    await act(async () => {
      submitButton()?.click()
    })

    expect(emit).toHaveBeenCalledTimes(1)
    const [eventName, payload] = emit.mock.calls[0] as unknown as [string, EmittedPr]
    expect(eventName).toBe(EVENT_TYPES.PURCHASE_REQUEST_UPDATED)
    expect(payload.estimatedUnitCost).toBe(rupees(1500))
    expect(payload.totalEstimatedCost).toBe(rupees(3000))
    expect(onSuccess).toHaveBeenCalledTimes(1)
  })
})

describe('resolveDraftCost — the save path for O-71 (a) and migration 0321', () => {
  it('refuses a non-zero unit cost from a floor session, with the floor-cost refusal sentence', () => {
    expect(() => resolveDraftCost(false, 1500, 2)).toThrow(/may not enter a purchase cost estimate/)
  })

  it('gives a floor draft zero in both cost fields', () => {
    expect(resolveDraftCost(false, 0, 3)).toEqual({ unitCost: rupees(0), totalCost: rupees(0) })
  })

  it('keeps the money-role arithmetic unchanged (unit x quantity)', () => {
    expect(resolveDraftCost(true, 1500, 2)).toEqual({ unitCost: rupees(1500), totalCost: rupees(3000) })
    expect(resolveDraftCost(true, 0, 2)).toEqual({ unitCost: rupees(0), totalCost: rupees(0) })
  })
})
