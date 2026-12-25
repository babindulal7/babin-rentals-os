import type { SystemRole } from '../types/database'

/** The actions 0355 can switch off. The keys match the database check constraint. */
export const SWITCHABLE_ACTIONS = [
  { key: 'booking.create', label: 'Create a booking' },
  { key: 'booking.cancel', label: 'Cancel a booking' },
  { key: 'booking.discount', label: 'Give a discount' },
  { key: 'payment.record', label: 'Take a payment' },
  { key: 'equipment.write', label: 'Add or edit equipment' },
  { key: 'client.write', label: 'Add or edit a client' },
] as const

export type SwitchableAction = (typeof SWITCHABLE_ACTIONS)[number]['key']

/** The Owner cannot be limited, and a client login has no staff actions. */
export const SWITCHABLE_ROLES: readonly SystemRole[] = [
  'Admin', 'Manager', 'Coordinator', 'Warehouse', 'Technician', 'Accounts', 'Driver',
]

export interface SwitchRow {
  action: SwitchableAction
  role: SystemRole | null
  userId: string | null
  off: boolean
}
