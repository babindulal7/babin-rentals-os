// @vitest-environment jsdom
/**
 * # FB-03-D3 — booking detail promised an assignment control that does not exist
 *
 * Reproduced defect: `assignmentLabel` in `LineItemTree.tsx` told staff
 * "Assign during packing" for a serialised line with no units. The Packing
 * screen has no assignment control, and after the FB-03-D1 repair it points
 * back to this screen. The two screens sent the operator in a circle.
 *
 * The label now states the fact only. It does not name a control that is not
 * there. The final wording follows the owner's decision on the assignment path.
 */
import { describe, it, expect } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { LineItemTree } from '../LineItemTree'
import type { FloorLine } from '../../../lib/queries/bookings'

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true

const unassignedSerialisedLine: FloorLine = {
  id: 'line-unassigned-1',
  qty: 2,
  lineType: 'Equipment',
  description: null,
  productId: 'prod-fx3',
  productName: 'Sony FX3',
  trackingMode: 'Serialised',
  parentLineId: null,
  sortOrder: 1,
  unitsPresence: 'present',
  units: [],
}

describe('LineItemTree — unassigned serialised line copy (FB-03-D3)', () => {
  it('states that no unit is assigned and does not promise an assignment control', () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    act(() => {
      root.render(
        <MemoryRouter>
          <LineItemTree lines={[unassignedSerialisedLine]} bookingStage="Booked" />
        </MemoryRouter>,
      )
    })

    const bodyText = document.body.textContent || ''
    expect(bodyText).toContain('No unit assigned')
    expect(bodyText).not.toContain('Assign during packing')

    act(() => root.unmount())
    container.remove()
  })
})
