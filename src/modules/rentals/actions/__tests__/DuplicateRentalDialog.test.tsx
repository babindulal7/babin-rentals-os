// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'

const saveDraft = vi.hoisted(() => vi.fn(async (_input: unknown) => ({ id: 'draft-1' })))
vi.mock('../../../../actions/rentals/saveDraft', () => ({ saveDraft }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../../../../lib/auth', () => ({ useAuth: () => ({ user: { id: 'u-1', role: 'Coordinator' } }) }))
vi.mock('../../../../components/ui/Toast', () => ({ useToast: () => ({ showSuccessToast: () => {} }) }))
vi.mock('../../../../lib/queries/bookings', () => ({
  fetchFloorBooking: async () => ({ lines: [{ productId: 'p-1', productName: 'Camera', qty: 1, lineType: 'Equipment' }] }),
}))
vi.mock('../../../../lib/supabase', () => ({
  newClientUuid: () => 'uuid',
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [{ id: 'p-1', daily_rate: 4500 }], error: null }) }) }) },
}))

;(globalThis as Record<string, unknown>)['IS_REACT_ACT_ENVIRONMENT'] = true
const { DuplicateRentalDialog } = await import('../DuplicateRentalDialog')

afterEach(() => { document.body.innerHTML = '' })

describe('DuplicateRentalDialog', () => {
  it("copies today's price: Rs 4,500 a day in the catalogue is 450000 paisa in the draft", async () => {
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    const booking = { id: 'b-1', bookingNo: 'BK-2026-0001', clientId: 'c-1', clientName: 'DW' } as never
    await act(async () => { root.render(<DuplicateRentalDialog isOpen onClose={() => {}} booking={booking} onSuccess={() => {}} />) })
    const save = [...document.querySelectorAll('button')].find((b) => /duplicate|create/i.test(b.textContent ?? ''))
    await act(async () => { save!.click() })
    expect(saveDraft.mock.calls[0]![0]).toMatchObject({ data: { lines: [{ ratePaisa: 450000 }] } })
    await act(async () => { root.unmount() })
  })
})
