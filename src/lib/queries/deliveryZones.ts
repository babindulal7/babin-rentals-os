import { supabase, IS_MOCK } from '../supabase'
import { type Paisa } from '../money'
import { canViewMoney, type Role } from '../rbac'

export type DeliveryZoneCode =
  | 'inside_ring_road'
  | 'outside_ring_road'
  | 'far_valley'
  | 'outside_valley'

export interface DeliveryZone {
  id: string
  code: DeliveryZoneCode
  name: string
  description: string
  feePaisa: Paisa | null
  isCustomQuote: boolean
  displayOrder: number
  isActive: boolean
  updatedAt: string
}

export const DEFAULT_DELIVERY_ZONES: readonly DeliveryZone[] = [
  {
    id: 'zone-inside-ring-road',
    code: 'inside_ring_road',
    name: 'Inside Ring Road',
    description: 'Core Kathmandu & Lalitpur inside the ring road',
    feePaisa: 350000 as Paisa, // Rs 3,500
    isCustomQuote: false,
    displayOrder: 1,
    isActive: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'zone-outside-ring-road',
    code: 'outside_ring_road',
    name: 'Outside Ring Road, inside the valley',
    description: 'Kathmandu valley outside the ring road (e.g. Kirtipur, Budhanilkantha, Dhapakhel)',
    feePaisa: 350000 as Paisa, // Rs 3,500
    isCustomQuote: false,
    displayOrder: 2,
    isActive: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'zone-far-valley',
    code: 'far_valley',
    name: 'Far valley (Bhaktapur town, Godawari, valley edges)',
    description: 'Valley perimeter and outer towns (Bhaktapur, Godawari, Lele, Sankhu)',
    feePaisa: 350000 as Paisa, // Rs 3,500
    isCustomQuote: false,
    displayOrder: 3,
    isActive: true,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'zone-outside-valley',
    code: 'outside_valley',
    name: 'Outside the valley (quoted per trip)',
    description: 'Long distance shoots outside Kathmandu valley (custom transport quote)',
    feePaisa: 0 as Paisa,
    isCustomQuote: true,
    displayOrder: 4,
    isActive: true,
    updatedAt: new Date().toISOString(),
  },
] as const

// Local mock store for test and development modes
let mockZones: DeliveryZone[] = [...DEFAULT_DELIVERY_ZONES]

interface DeliveryZoneDbRow {
  id: string
  code: string
  name: string
  description: string | null
  fee_paisa: number | null
  is_custom_quote: boolean
  display_order: number | null
  is_active: boolean
  updated_at: string
}

/**
 * Fetches active delivery zones ordered by displayOrder.
 * Money-blind roles receive NULL for feePaisa (Law 6).
 */
export async function fetchDeliveryZones(options?: { role?: Role; canViewMoney?: boolean }): Promise<DeliveryZone[]> {
  const canMoney = options?.canViewMoney ?? (options?.role ? canViewMoney(options.role) : true)

  if (IS_MOCK) {
    return mockZones
      .filter((z) => z.isActive)
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((z) => ({
        ...z,
        feePaisa: canMoney ? z.feePaisa : null,
      }))
  }

  const { data, error } = await supabase
    .from('delivery_zones_v')
    .select('*')
    .order('display_order', { ascending: true })

  if (error) {
    console.warn('Failed to fetch delivery_zones_v:', error.message)
    return mockZones.map((z) => ({
      ...z,
      feePaisa: canMoney ? z.feePaisa : null,
    }))
  }

  return ((data ?? []) as unknown as DeliveryZoneDbRow[]).map((row) => ({
    id: row.id,
    code: row.code as DeliveryZoneCode,
    name: row.name,
    description: row.description ?? '',
    feePaisa: row.fee_paisa !== null && row.fee_paisa !== undefined ? (Number(row.fee_paisa) as Paisa) : null,
    isCustomQuote: Boolean(row.is_custom_quote),
    displayOrder: row.display_order ?? 0,
    isActive: Boolean(row.is_active),
    updatedAt: row.updated_at,
  }))
}

/**
 * Updates a delivery zone's fee or active status via secure stored procedure.
 * Only Owner, Admin, Manager allowed.
 */
export async function updateDeliveryZone(
  code: DeliveryZoneCode,
  feePaisa: number,
  isActive: boolean = true,
): Promise<DeliveryZone> {
  if (IS_MOCK) {
    const idx = mockZones.findIndex((z) => z.code === code)
    if (idx === -1) throw new Error(`Delivery zone ${code} not found`)
    mockZones[idx] = {
      ...mockZones[idx]!,
      feePaisa: feePaisa as Paisa,
      isActive,
      updatedAt: new Date().toISOString(),
    }
    const updated = mockZones[idx]!
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('babin:delivery-zones-updated', { detail: updated }))
    }
    return updated
  }

  const { data, error } = await supabase.rpc('update_delivery_zone', {
    p_code: code,
    p_fee_paisa: feePaisa,
    p_is_active: isActive,
  })

  if (error) {
    throw new Error(`Failed to update delivery zone: ${error.message}`)
  }

  const res: DeliveryZone = {
    id: data.id,
    code: data.code as DeliveryZoneCode,
    name: data.name,
    description: data.description ?? '',
    feePaisa: data.fee_paisa !== null && data.fee_paisa !== undefined ? (Number(data.fee_paisa) as Paisa) : null,
    isCustomQuote: Boolean(data.is_custom_quote),
    displayOrder: data.display_order ?? 0,
    isActive: Boolean(data.is_active),
    updatedAt: data.updated_at,
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('babin:delivery-zones-updated', { detail: res }))
  }
  return res
}

/**
 * Helper to get the fee for a selected zone from loaded zone list or default catalog.
 */
export function getZoneFee(code: DeliveryZoneCode, zones?: readonly DeliveryZone[]): Paisa | null {
  const pool = zones && zones.length > 0 ? zones : DEFAULT_DELIVERY_ZONES
  const zone = pool.find((z) => z.code === code)
  return zone ? zone.feePaisa : null
}

/**
 * Resets mock zones for test isolation.
 */
export function _resetMockDeliveryZones(): void {
  mockZones = [...DEFAULT_DELIVERY_ZONES]
}
