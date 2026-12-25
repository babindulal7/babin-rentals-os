/**
 * # Settings registry metadata — CFG-02
 *
 * `SETTING_SPECS` (settingsStore.ts) says what a value may be. This file says
 * what each setting MEANS to the platform: where it lives, who may see it,
 * whether the database reads it itself, and which code obeys it. The contract
 * is `docs/architecture/CONFIGURATION_FIRST.md` §3.1.
 *
 * Every field here is checked by a test against its real source, so this file
 * cannot drift into a description of what we wish were true:
 * - `money`        ⇔ `settings_is_money_key()` (latest: 0249)
 * - `scope`        ⇔ `settings_location_overridable()` (0158), `DEVICE_LOCAL_KEYS`, `isUserPreferenceKey`
 * - `serverRead`   ⇔ `SERVER_READ_KEYS`, and a migration that reads the key
 * - `consumers`    ⇔ each file exists and names the key (or its helper)
 * - `consumers: []` ⇔ the Settings row is read-only (`readOnlyWhy`)
 *
 * It changes no behaviour. CFG-03 generates the server allowlist from it.
 */
import type { SettingKey } from './settingsStore'

/** Brief §4 categories. A key belongs to exactly one. */
export type SettingCategory =
  | 'Company'
  | 'Rentals & bookings'
  | 'Pricing & discounts'
  | 'Payments & deposits'
  | 'Accounting & taxation'
  | 'Warehouse & operations'
  | 'Crew & staffing'
  | 'Users & permissions'
  | 'Appearance & devices'

/**
 * Where a value lives.
 * - `org`: one shared value for the business.
 * - `org+location`: shared, with a per-branch override (opt-in per key, 0158).
 * - `device`: this device only.
 * - `user`: the signed-in person's own preference.
 */
export type SettingScope = 'org' | 'org+location' | 'device' | 'user'

/**
 * What a reader does when the value is missing or invalid (contract §5).
 * Today every reader falls back to the default; `block` marks the keys CFG-03/17
 * must make fail-closed before a money or availability write proceeds.
 */
export type SettingFailMode = 'default' | 'block'

export interface SettingMeta {
  category: SettingCategory
  scope: SettingScope
  /** Law 6: hidden from Warehouse, Technician, Driver and Client by RLS. */
  money: boolean
  /** A database function reads the key itself (so the server default applies with no row). */
  serverRead: boolean
  /** Source files (from `src/`) that read the key. Empty: stored but not active. */
  consumers: readonly string[]
  failMode: SettingFailMode
  /** The ruling or decision the current value comes from, when there is one. */
  ruling?: string
  /** Other words people search for. */
  aliases?: readonly string[]
}

export const SETTING_META: Record<SettingKey, SettingMeta> = {
  organisationName: {
    category: 'Company', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/queries/invoiceCompany.ts', 'modules/finance/DailyClosing.tsx', 'components/ui/WhatsAppShareButton.tsx'],
    aliases: ['company name', 'business name'],
  },
  businessDescription: {
    category: 'Company', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/queries/invoiceCompany.ts'],
    aliases: ['tagline'],
  },
  vatNumber: {
    category: 'Accounting & taxation', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/queries/invoiceCompany.ts'],
    aliases: ['PAN', 'tax number'],
  },
  vatRatePercent: {
    category: 'Accounting & taxation', scope: 'org', money: true, serverRead: false, failMode: 'block',
    consumers: ['modules/rentals/booking/useNewRentalPricing.ts', 'modules/rentals/booking/newRentalUtils.ts', 'modules/rentals/actions/DuplicateRentalDialog.tsx'],
    ruling: 'R-24.2', aliases: ['VAT', 'tax rate'],
  },
  crewPayoutTdsPercent: {
    category: 'Accounting & taxation', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['modules/crew/CrewBooking.tsx', 'lib/queries/crewTdsReport.ts'],
    ruling: 'D25 / O-5', aliases: ['TDS', 'withholding'],
  },
  crewPayoutTdsPercentStaff: {
    category: 'Accounting & taxation', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/queries/crewTdsReport.ts'],
    ruling: 'R-1222.15 / O-5', aliases: ['staff TDS', 'withholding'],
  },
  crewCoordinationFeeRupees: {
    category: 'Crew & staffing', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)', aliases: ['crew fee'],
  },
  lateNightDeliveryRupees: {
    category: 'Pricing & discounts', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: ['modules/rentals/booking/LateNightDeliveryCharge.tsx'],
    aliases: ['emergency delivery'],
  },
  paymentTermsDays: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)', aliases: ['credit terms', 'due date'],
  },
  overdueStopDays: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: ['modules/clients/ClientsDirectory.tsx', 'modules/clients/ClientDetail.tsx'],
    aliases: ['on stop', 'credit stop'],
  },
  staffDiscountPercent: {
    category: 'Pricing & discounts', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: ['modules/rentals/booking/useNewRentalPricing.ts', 'lib/pricingPipeline.ts'],
    ruling: 'R-4 (1 Nov 2026)', aliases: ['staff price'],
  },
  latePaymentPercentPerMonth: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)', aliases: ['interest', 'penalty'],
  },
  allowDepositSkipOnClose: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: false, failMode: 'default',
    consumers: ['actions/rentals/closeRental.ts', 'modules/rentals/BookingDetail.tsx'],
    ruling: 'RULING 2026-10-06 (0155): offers the button; the database gate checks role and reason',
    aliases: ['deposit skip'],
  },
  sessionTimeoutMinutes: {
    category: 'Users & permissions', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/auth.tsx'], aliases: ['idle lock', 'screen lock'],
  },
  passwordPolicy: {
    category: 'Users & permissions', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active; sign-in follows the auth service)',
  },
  density: {
    category: 'Appearance & devices', scope: 'device', money: false, serverRead: false, failMode: 'default',
    consumers: ['modules/rentals/RentalsList.tsx'], ruling: 'RULING 2026-10-07 (G1)', aliases: ['compact'],
  },
  dateFormat: {
    category: 'Appearance & devices', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)',
  },
  decimalPlaces: {
    category: 'Appearance & devices', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)',
  },
  weekStarts: {
    category: 'Company', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['data/today.ts', 'modules/crew/CrewBooking.tsx'],
  },
  language: {
    category: 'Appearance & devices', scope: 'user', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/languagePreferences.ts'], ruling: 'T0-12 / T6-09', aliases: ['Nepali'],
  },
  operationalDayStart: {
    category: 'Rentals & bookings', scope: 'org+location', money: false, serverRead: true, failMode: 'block',
    consumers: ['actions/rentals/createRental.ts', 'modules/rentals/booking/newRentalUtils.ts', 'lib/rentalDayStart.ts'],
    ruling: 'B24, B25, K3 (T3-28)', aliases: ['rental day start', 'day boundary', '06:00'],
  },
  unitAvailabilityRule: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: false, failMode: 'block',
    consumers: ['lib/availability.ts', 'lib/queries/availability.ts'],
    aliases: ['availability', 'condition'],
  },
  rentalTurnaround: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'block',
    consumers: ['lib/availability.ts', 'lib/queries/availability.ts'],
    aliases: ['buffer', 'handover'],
  },
  timeBetweenRentals: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'block',
    consumers: ['lib/queries/availability.ts'],
    aliases: ['prep time', 'cleaning time', 'buffer'],
  },
  packingTreeGrouping: {
    category: 'Warehouse & operations', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)',
  },
  packingPhotosRequired: {
    category: 'Warehouse & operations', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['modules/rentals/PackingWorkspace.tsx'], ruling: 'PLAN.md §4.31(1)', aliases: ['evidence photo'],
  },
  evidenceRetentionDays: {
    category: 'Warehouse & operations', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: [], ruling: 'CFG-D6 (not active)',
  },
  resetNeededNextHours: {
    category: 'Warehouse & operations', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['modules/rentals/ResetWorkspace.tsx'], ruling: 'D5',
  },
  businessPhone: {
    category: 'Company', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/whatsappTemplates.ts', 'lib/whatsappActions.ts'], aliases: ['phone'],
  },
  ownerWhatsappNumber: {
    category: 'Company', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['modules/finance/DailyClosing.tsx'], aliases: ['WhatsApp', 'digest'],
  },
  defaultPickupTime: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/whatsappActions.ts', 'modules/rentals/BookingDetail.tsx'],
  },
  defaultReturnTime: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: false, failMode: 'default',
    consumers: ['lib/whatsappActions.ts', 'modules/rentals/BookingDetail.tsx'],
  },
  managerApprovalsToOwner: {
    category: 'Users & permissions', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['modules/rentals/modals/ExtendRentalModal.tsx', 'modules/approvals/ApprovalsInbox.tsx'],
    ruling: 'R-22.8 / O-33', aliases: ['approvals', 'owner only'],
  },
  paymentHoldEnabled: {
    category: 'Payments & deposits', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/settingsStore.ts'],
    ruling: 'SEC-F01 / #430: enforced server-side by payment_creation_allowed() (0298).', aliases: ['payment hold', 'online payment hold'],
  },
  rentalIntelligenceEnabled: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['modules/rentals/BookingDetail.tsx', 'modules/settings/sections/RentalIntelligencePilotControl.tsx'],
    ruling: 'R-1218.4: starts Off. R-1219.1: pilot roles Owner, Admin, Manager and Coordinator. R-1219.4: gate restored after the #666 revert. R-1219.5: Owner and Admin switch it on. R-1219.6 (O-74): read from the server only, so a device copy cannot turn it On.',
    aliases: ['rental intelligence'],
  },
  bookingMinRentalDays: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/bookingLimits.ts'], ruling: 'CFG-04 (0296); off by default',
    aliases: ['minimum duration', 'minimum days'],
  },
  bookingMaxRentalDays: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/bookingLimits.ts'], ruling: 'CFG-04 (0296); off by default',
    aliases: ['maximum duration', 'maximum days'],
  },
  bookingMinNoticeHours: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/bookingLimits.ts'], ruling: 'CFG-04 (0296); off by default; online requests only',
    aliases: ['lead time', 'advance notice'],
  },
  bookingMaxAdvanceDays: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/bookingLimits.ts'], ruling: 'CFG-04 (0296); off by default',
    aliases: ['booking window', 'book ahead'],
  },
  bookingRulesScope: {
    category: 'Rentals & bookings', scope: 'org', money: false, serverRead: true, failMode: 'default',
    consumers: ['lib/bookingLimits.ts'], ruling: 'CFG-04 (0296); default online requests only',
    aliases: ['booking rules', 'staff bookings'],
  },
  approvalLimitAdminPaisa: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: true, failMode: 'block',
    consumers: ['actions/finance/financialApprovals.ts'], ruling: 'R-1225.3 (DEC-UAT2-3); default 50,000 NPR',
    aliases: ['approval limit', 'admin limit', 'reversal limit', 'deposit release limit'],
  },
  approvalLimitManagerPaisa: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: true, failMode: 'block',
    consumers: ['actions/finance/financialApprovals.ts'], ruling: 'R-1225.3 (DEC-UAT2-3); default 25,000 NPR',
    aliases: ['approval limit', 'manager limit'],
  },
  approvalLimitAccountsPaisa: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: true, failMode: 'block',
    consumers: ['actions/finance/financialApprovals.ts'], ruling: 'R-1225.3 (DEC-UAT2-3); default 10,000 NPR',
    aliases: ['approval limit', 'accounts limit'],
  },
  approvalLimitCoordinatorPaisa: {
    category: 'Payments & deposits', scope: 'org', money: true, serverRead: true, failMode: 'block',
    consumers: ['actions/finance/financialApprovals.ts'], ruling: 'R-1225.3 (DEC-UAT2-3); default 5,000 NPR',
    aliases: ['approval limit', 'coordinator limit'],
  },
}

/** Keys read through a registry helper rather than by name at the call site. */
export const SETTING_HELPERS: Partial<Record<SettingKey, string>> = {
  crewPayoutTdsPercent: 'getCrewPayoutTdsPercent',
  crewPayoutTdsPercentStaff: 'getCrewPayoutTdsPercentStaff',
  managerApprovalsToOwner: 'readManagerApprovalRouting',
  paymentHoldEnabled: 'readPaymentHoldEnabled',
}

/** Keys stored but not read by anything yet (shown read-only in Settings). */
export function inactiveSettingKeys(): SettingKey[] {
  return (Object.keys(SETTING_META) as SettingKey[]).filter((k) => SETTING_META[k].consumers.length === 0)
}
