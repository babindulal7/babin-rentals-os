import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('../../supabase', () => ({ supabase: { rpc } }))

import { hasHeldCollateral } from '../collateral'

// SEC-0322: floor roles cannot read collateral_documents_v, so the handover check must call
// the boolean RPC. Reading the view would always answer "not held" for Warehouse and Technician.
describe('hasHeldCollateral (SEC-0322)', () => {
  beforeEach(() => {
    rpc.mockReset()
  })

  it('asks the boolean RPC, not the collateral view', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    await expect(hasHeldCollateral('booking-1')).resolves.toBe(true)
    expect(rpc).toHaveBeenCalledWith('collateral_held_for_booking', { p_booking_id: 'booking-1' })
  })

  it('reads false when the database says nothing is held', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    await expect(hasHeldCollateral('booking-1')).resolves.toBe(false)
  })

  it('reads any refusal as not held (the database gate still decides at commit)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Role Driver is not permitted to check collateral.' } })
    await expect(hasHeldCollateral('booking-1')).resolves.toBe(false)
  })
})
