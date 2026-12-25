/**
 * # The settings registry
 *
 * `lib/bookingRules.ts` said it plainly: *"no settings-persistence layer exists
 * in this build"* — every `Switch` on `Settings.tsx` held its own `useState`,
 * 59 values rendered as spans dressed up as selects, and the whole 2,544-line
 * screen had four real inputs. So VAT, payment terms and the session timeout
 * could be read and not changed, and the modules that consume them read a
 * literal instead.
 *
 * This is that layer, built the way `bookingRules.ts` and `lib/collapse.ts`
 * already do it — `localStorage`, one namespaced key per setting, no invented
 * database column and no migration. Real enough that a changed VAT rate
 * survives a reload and the next screen to read it gets the new number;
 * honest about being local until a `settings` table exists.
 *
 * ## What is a setting, and what only looks like one
 *
 * Not every value on that screen belongs here. "Calendar mode: BS + AD",
 * "Number format: Lakh / crore" and "Default currency: NPR" are **product
 * laws** — Foundation fixes them, no other branch is implemented, and a select
 * offering the alternative would be a control that lies. Those keep rendering
 * as values, with the reason attached, and never gain an input.
 *
 * A key here means: the value is genuinely variable, and something reads it.
 */

import { toRupees } from './money'
import { captureError } from './monitoring'
import { FEE_PER_CREW_DAY_PAISA } from '../data/crew'

import { readLocal, writeLocal, removeLocal } from './safeStorage'
import { canEnable, NEPALI_UNAVAILABLE } from './languageReadiness'
import { getLanguagePreference } from './languagePreferenceStore'

export type SettingKey =
  | 'organisationName'
  | 'businessDescription'
  | 'vatNumber'
  | 'vatRatePercent'
  | 'crewPayoutTdsPercent'
  | 'crewPayoutTdsPercentStaff'
  | 'crewCoordinationFeeRupees'
  | 'lateNightDeliveryRupees'
  | 'paymentTermsDays'
  | 'overdueStopDays'
  | 'latePaymentPercentPerMonth'
  | 'staffDiscountPercent'
  | 'allowDepositSkipOnClose'
  | 'sessionTimeoutMinutes'
  | 'passwordPolicy'
  | 'density'
  | 'dateFormat'
  | 'decimalPlaces'
  | 'weekStarts'
  | 'language'
  | 'operationalDayStart'
  /* ── Operations rules, added 16 Aug 2026 ──────────────────────────────────
   * Each of these was a hardcoded constant carrying a PLAN.md ruling. They are
   * here because they are genuinely variable business rules rather than
   * arithmetic — the ruled answer becomes the `default`, so nothing changes
   * behaviour on the day this shipped, and the owner can change it without a
   * developer. See the doc comment on each spec for which ruling it carries. */
  | 'unitAvailabilityRule'
  | 'rentalTurnaround'
  | 'timeBetweenRentals'
  | 'packingTreeGrouping'
  | 'packingPhotosRequired'
  | 'evidenceRetentionDays'
  | 'resetNeededNextHours'
  /* ── WhatsApp deep links, added 1 Sep 2026 ───────────────────────────────
   * `docs/WHATSAPP_LINKS_SPEC_v1.0.md` §6.1 lists these as the spec's own OPEN
   * items. They are added here as FIELDS, not as answers: every default below
   * is empty, so this change asserts no pickup time, no business phone and no
   * owner number. Until the owner fills one in, the templates that need it are
   * offered disabled with the reason — which is the honest state, and is what
   * stops a session inventing "10:00 AM" to unblock itself (CLAUDE.md).
   */
  | 'businessPhone'
  | 'ownerWhatsappNumber'
  | 'defaultPickupTime'
  | 'defaultReturnTime'
  /* ── Manager approvals routing (R-22.1 / R-22.8 / O-33) ─────────────────── */
  | 'managerApprovalsToOwner'
  | 'paymentHoldEnabled'
  | 'bookingMinRentalDays'
  | 'bookingMaxRentalDays'
  | 'bookingMinNoticeHours'
  | 'bookingMaxAdvanceDays'
  | 'bookingRulesScope'
  /* ── Rental Intelligence pilot killswitch ──────────────────────────────── */
  | 'rentalIntelligenceEnabled'
  /* ── Delegated financial approval limits (R-1225.3 / DEC-UAT2-3) ───────── */
  | 'approvalLimitAdminPaisa'
  | 'approvalLimitManagerPaisa'
  | 'approvalLimitAccountsPaisa'
  | 'approvalLimitCoordinatorPaisa'

export type SettingValue = string | number

export interface SettingSpec {
  default: SettingValue
  kind: 'text' | 'number' | 'select'
  /** `select` only. The whole allowed set; anything else is refused on save. */
  options?: readonly string[]
  /** Rendered after the value in read mode — `%`, ` days`. Never stored. */
  suffix?: string
  /** Returns an error string, or null. Runs before the value is written. */
  validate?: (v: SettingValue) => string | null
  /**
   * How the value is stored in `settings.value` (jsonb). Default: as the string
   * or number it is here. `'boolean'`: the select's `'true'`/`'false'` is sent as
   * a JSON boolean, because a SQL reader compares with `'true'::jsonb` (0266).
   */
  wire?: 'boolean'
}

/** A percentage that a tax engine multiplies by cannot be a free-text field. */
function percent(v: SettingValue, label: string): string | null {
  const n = Number(v)
  if (!Number.isFinite(n)) return `${label} must be a number.`
  if (n < 0) return `${label} cannot be negative.`
  if (n > 100) return `${label} cannot exceed 100%.`
  return null
}

export const OPERATIONAL_DAY_START_CHOICES: readonly string[] = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, '0')
  const m = String((i % 4) * 15).padStart(2, '0')
  return `${h}:${m}`
})

export const SETTING_SPECS: Record<SettingKey, SettingSpec> = {
  organisationName: {
    default: 'Babin Rentals',
    kind: 'text',
    validate: (v) => (String(v).trim() ? null : 'The organisation name appears on every document — it cannot be blank.'),
  },
  businessDescription: { default: 'Film & Production Equipment Rental', kind: 'text' },
  vatNumber: {
    default: '623587106',
    kind: 'text',
    /* Nepali PAN/VAT is nine digits. Refusing the shape here is the difference
       between a wrong number on one invoice and a wrong number on all of them. */
    validate: (v) => {
      const s = String(v).trim()
      if (!s) return null
      return /^\d{9}$/.test(s) ? null : 'A Nepali VAT/PAN is nine digits.'
    },
  },

  /* `lib/seed.ts:83` hard-codes `VAT_PERCENT = 13` and `bookingQuery.ts:1017`
     says the figure is "A PERCENTAGE (13, not 0.13) from Settings ▸ Finance".
     This is the Settings ▸ Finance that comment was pointing at. */
  vatRatePercent: { default: 13, kind: 'number', suffix: '%', validate: (v) => percent(v, 'VAT rate') },
  /**
   * **Ruling D25 / Task T8-08 (O-5)** — TDS rate on crew payouts.
   * Rate set by the accountant. Blank ("Rate not set") by default — never coerced to zero.
   */
  crewPayoutTdsPercent: {
    default: '',
    kind: 'text',
    suffix: '%',
    validate: (v) => {
      const s = String(v ?? '').trim()
      if (s === '') return null
      const n = Number(s)
      if (!Number.isFinite(n)) return 'TDS rate must be a number, or leave blank if not set.'
      if (n < 0) return 'TDS rate cannot be negative.'
      if (n > 100) return 'TDS rate cannot exceed 100%.'
      return null
    },
  },
  /**
   * RULING 2026-12-22 R-1222.15 — the estimate rate for INTERNAL STAFF crew (O-5, 20 Nov: 1.5%).
   * `crewPayoutTdsPercent` is the freelance rate (O-5: 15%). Both stay blank until the
   * accountant confirms (2 Nov owner ruling); blank means "Rate not set", never zero.
   */
  crewPayoutTdsPercentStaff: {
    default: '',
    kind: 'text',
    suffix: '%',
    validate: (v) => {
      const s = String(v ?? '').trim()
      if (s === '') return null
      const n = Number(s)
      if (!Number.isFinite(n)) return 'TDS rate must be a number, or leave blank if not set.'
      if (n < 0) return 'TDS rate cannot be negative.'
      if (n > 100) return 'TDS rate cannot exceed 100%.'
      return null
    },
  },
  crewCoordinationFeeRupees: {
    /* Derived from `data/crew.ts`'s constant rather than retyped, so the
       default here and the figure the crew engine uses cannot disagree. Still
       a proposed default (§2.2), not a confirmed figure — PLAN.md §4. */
    default: toRupees(FEE_PER_CREW_DAY_PAISA),
    kind: 'number',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n < 0) return 'A fee cannot be negative.'
      return null
    },
  },
  /**
   * **RULING 2026-11-19 (S2 row 5)** — the flat extra charge for a late-night or emergency delivery,
   * in rupees, VAT exclusive. 0 means NOT SET: the booking then asks staff for an amount rather than
   * assuming a free late-night delivery. Babin types the real figure; none is invented here.
   * A money setting (migration 0249), so money-blind roles cannot read it (Law 6).
   */
  lateNightDeliveryRupees: {
    default: 0,
    kind: 'number',
    suffix: ' Rs (0 = not set)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n < 0) return 'A charge cannot be negative.'
      return null
    },
  },
  paymentTermsDays: {
    default: 14,
    kind: 'number',
    suffix: ' days',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return 'Credit terms are a whole number of days.'
      if (n > 365) return 'Credit terms beyond a year need a written agreement, not a default.'
      return null
    },
  },
  /**
   * **Rulings §11.2 — the On Stop threshold.**
   *
   * "On Stop" is not a `client_flag_type` and never will be: a client is on
   * stop when their outstanding exceeds their credit limit, **or** when they
   * hold an invoice more than this many days past its due date. The ruling puts
   * the number here, beside the payment terms, precisely so that no module
   * writes `30` into itself — §11.4: *"Every value here is read by a screen.
   * None is hardcoded."*
   *
   * Read by `data/clients.ts:readOverdueStopDays()`, which is the only reader;
   * the directory chip and the client record's credit box both go through the
   * one predicate that takes it.
   *
   * Deliberately NOT derived from `paymentTermsDays` (14). They answer
   * different questions — when an invoice falls due, versus how long a business
   * carries a late one before it stops trading with that client — and tying
   * them would move the second every time somebody edited the first.
   */
  overdueStopDays: {
    default: 30,
    kind: 'number',
    suffix: ' days',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 1) return 'A client goes on stop after a whole number of days — at least one.'
      if (n > 365) return 'Past a year this is a write-off decision, not a stop threshold.'
      return null
    },
  },
  /* W68 / Law 10 — T8-09 reads this in the New Rental pricing pipeline; 20 is the figure it already assumed.
     RULING 2026-11-01 (R-4): a money setting — migration 0202 adds it to `settings_is_money_key()`, so
     the database withholds it from Warehouse, Technician and Driver (Law 6). */
  staffDiscountPercent: {
    default: 20,
    kind: 'number',
    suffix: '%',
    validate: (v) => percent(v, 'Staff discount'),
  },
  latePaymentPercentPerMonth: {
    default: 1.5,
    kind: 'number',
    suffix: '% / month',
    validate: (v) => percent(v, 'Late payment interest'),
  },
  /**
   * **RULING 2026-10-06 (migration 0155)** — whether Close offers "Skip deposit
   * with a reason" to Manager and above. `Off` is the default: until an owner
   * turns it on, an unresolved deposit blocks Close exactly as before.
   *
   * ⚠ This only decides whether the BUTTON is offered, on this device. It is
   * not the enforcement — `apply_booking_stage_transition` accepts a skip only
   * with a reason of at least 10 characters from Manager or above, whatever
   * this says. Revert = delete this key; nothing else reads it but `closeRental`
   * and the Close control.
   */
  allowDepositSkipOnClose: { default: 'Off', kind: 'select', options: ['Off', 'On'] },
  /**
   * Global killswitch for the Rental Intelligence advisory drawer.
   * RULING 2026-12-18: R-1218.4 starts Off; R-1219.5: the Owner and Admin switch it on. RULING 2026-12-19: R-1219.1 pilot roles: Owner, Admin, Manager, Coordinator.
   */
  rentalIntelligenceEnabled: { default: 'Off', kind: 'select', options: ['Off', 'On'] },
  /**
   * The idle screen lock, in minutes. **`0` means off, and off is the default**
   * (ruled by the owner 25 Aug 2026).
   *
   * It was `default: 30` with a `n < 1` refusal, which made "off" unrepresentable
   * — every session got a 30-minute idle timer whether or not anyone asked for
   * one. Zero is admitted as a value rather than added as a second boolean
   * setting, so there is one number to read and no way for a flag and a duration
   * to disagree.
   *
   * `lib/auth.tsx` locks the screen when this elapses **and a PIN exists**; it
   * never signs anyone out. Read the ruling on that effect before widening this.
   */
  sessionTimeoutMinutes: {
    default: 0,
    kind: 'number',
    suffix: ' minutes (0 = off)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return 'Use 0 to switch the idle lock off, or a whole number of minutes.'
      if (n > 0 && n < 1) return 'A timeout is at least one minute.'
      if (n > 480) return 'A timeout beyond eight hours is not a timeout.'
      return null
    },
  },
  passwordPolicy: { default: 'Strict', kind: 'select', options: ['Strict', 'Standard'] },
  density: { default: 'Comfortable', kind: 'select', options: ['Comfortable', 'Compact'] },
  dateFormat: { default: 'D MMM YYYY', kind: 'select', options: ['D MMM YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'] },
  decimalPlaces: {
    default: '0 (2 when paise exist)',
    kind: 'select',
    options: ['0 (2 when paise exist)', '2 always'],
  },
  weekStarts: { default: 'Sunday', kind: 'select', options: ['Sunday', 'Monday'] },

  /**
   * Ruled 12 Aug 2026 — the EN/NE toggle is live.
   *
   * Options are the endonyms, which is what a language picker shows: a user
   * looking for Nepali is looking for "नेपाली", not for the English word for it.
   * `lib/i18n.ts` owns the coverage gate; this only stores the choice.
   */
  language: { default: 'English', kind: 'select', get options() { return canEnable('ne') ? ['English', 'नेपाली'] : ['English'] } },

  /**
   * **D4, ruled 30 Aug 2026** (`docs/booqable/REFERENCE_SPEC_v2.5.md`
   * Appendix A0) — the operational day runs 06:00 → 06:00, **as a setting**.
   *
   * The clock time (Kathmandu) at which the rental day begins. "Today's
   * pickups" and "today's returns" run from this time today to this time
   * tomorrow, so a 05:30 return belongs to yesterday's operational day when
   * this reads 06:00 — which is what stops the Dashboard disagreeing with the
   * floor at 5am. `00:00` is a legal value and restores plain calendar days.
   *
   * Read by `queries/bookings.ts`'s day-boundary helpers (per call, like every
   * other consumer), which every named filter set — Dashboard panels, the
   * Operations day scope, the pickups drill-down — builds on. The pure
   * arithmetic lives in `lib/operationalDay.ts`; this key only stores the
   * choice (Law 1).
   *
   * Deliberately NOT applied to finance, audit or BS-calendar day boundaries —
   * see the header of `lib/operationalDay.ts` for why those stay calendar days.
   */
  operationalDayStart: {
    default: '06:00',
    kind: 'select',
    options: OPERATIONAL_DAY_START_CHOICES,
    suffix: ' (HH:mm)',
    validate: (v) => {
      return /^([01]\d|2[0-3]):(00|15|30|45)$/.test(String(v).trim())
        ? null
        : 'The operational day starts at a quarter-hour clock time (HH:mm) — e.g. 06:00. Use 00:00 for midnight.'
    },
  },

  /* ── Operations rules ──────────────────────────────────────────────────────
   *
   * Five rulings that used to be constants. The rule each one carries is stated
   * on its spec; the *mapping* from the label to what the engine does lives in
   * `lib/availability.ts` (Law 1 — a page, and a settings registry, may not
   * hold business logic). This file stores a choice; it does not interpret one.
   *
   * Every default is the answer that was ruled on 16 Aug 2026, so introducing
   * these changed no behaviour on the day they shipped. That is deliberate: a
   * setting whose default differs from the ruling would silently re-rule it.
   */

  /**
   * **PLAN.md §4.30(c), closing §4.14** — which units are out of the pool.
   *
   * Offered as three named presets rather than ten tick-boxes over
   * `inventory_state`, because the question an owner is actually answering is
   * "how cautious should assignment be", not "is Returning a disqualifying
   * state". The three are the three that were reasoned about when it was ruled;
   * `lib/availability.ts` holds what each maps to.
   *
   * ⚠ The lifecycle states (Reserved / Packed / On Rent / Returning) are absent
   * from every preset by design — they are facts about *today*, and the
   * date-overlap check already answers per-window. A preset that disqualified
   * them would make a camera out on rent this week unassignable for a shoot
   * three months away.
   */
  unitAvailabilityRule: {
    default: 'Condition only',
    kind: 'select',
    options: ['Condition only', 'Condition and turnaround', 'Only In Stock'],
  },

  /**
   * **PLAN.md §4.30(b)** — whether a booking ending at 18:00 frees its unit for
   * one starting at 18:00.
   *
   * Labelled in warehouse terms rather than as `half-open` / `closed`, because
   * the person setting it is deciding whether gear needs time between jobs, not
   * picking a range convention. `lib/availability.ts` maps it back.
   *
   * Ruled *"Same-instant handover allowed"* against a recommendation for the
   * other one — which is exactly why it is a setting now: if same-instant
   * turnaround proves wrong on the floor, it is one dropdown rather than a
   * release.
   */
  rentalTurnaround: {
    default: 'Same-instant handover allowed',
    kind: 'select',
    options: ['Same-instant handover allowed', 'Turnaround required'],
  },

  /**
   * **B11 · Time between rentals: Account-wide · Per product**.
   *
   * Account-wide uses `rentalTurnaround` setting ('Same-instant handover allowed' vs 'Turnaround required').
   * Per product uses each product's prep_time_minutes and cleaning_time_minutes.
   */
  timeBetweenRentals: {
    default: 'Account-wide',
    kind: 'select',
    options: ['Account-wide', 'Per product'],
  },

  /** **PLAN.md §4.31(2)** — how the packing tree is grouped on the bench. */
  packingTreeGrouping: {
    default: 'Bundle, then category',
    kind: 'select',
    options: ['Bundle, then category', 'Category only'],
  },

  /**
   * **PLAN.md §4.31(1)** — Complete Packing's evidence gate.
   *
   * The ruling dissolved the per-case model: the gate is photos per BOOKING.
   * The count is a setting because "one" was ruled as a floor, not as a law —
   * a business wanting front-and-back of a loaded van sets two.
   *
   * Zero is allowed and means the gate is off. That is a real configuration
   * (a business that does not photograph packing), so it is permitted rather
   * than validated away — but it removes the evidence trail, which is why it
   * is not the default.
   */
  packingPhotosRequired: {
    default: 1,
    kind: 'number',
    suffix: ' per booking',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return 'A photo count is a whole number, zero or more.'
      if (n > 20) return 'More than twenty photos per booking is a workflow problem, not a setting.'
      return null
    },
  },

  /**
   * **PLAN.md §4.31(1b)** — how long a packing/evidence photo's IMAGE FILE is
   * kept after a booking completes. The `evidence_files` row is kept either
   * way; that is what keeps the ruling inside Law 0.
   *
   * **Zero means never expire, and is the default deliberately.** The ruling
   * said retention exists but *nobody stated a period*, and this is where a
   * period gets stated. Defaulting to any positive number would be inventing
   * the one part of that ruling that was never given — and it would start
   * destroying evidence on a schedule nobody chose.
   */
  evidenceRetentionDays: {
    default: 0,
    kind: 'number',
    suffix: ' days after completion (0 = keep)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0) return 'A retention period is a whole number of days, or 0 to keep them.'
      if (n > 0 && n < 30) {
        return 'Under 30 days risks deleting a photo before a damage dispute is raised. Use 0 to keep them.'
      }
      if (n > 3650) return 'Beyond ten years, use 0 (keep) rather than a number nobody will revisit.'
      return null
    },
  },

  /**
   * **CFG-04 booking rules** (migration 0296; benchmark §3 "Adopt" 1–2). Limits on
   * how long and how far ahead a booking may be, enforced by the database on online
   * requests and — when the scope says so — on staff bookings. Every default is
   * "off", so adding them changed no behaviour; the owner chooses each limit (B-5).
   * Minimum notice never applies to staff bookings (see 0296 header).
   */
  bookingMinRentalDays: {
    default: 1,
    kind: 'number',
    suffix: ' days (1 = no extra rule)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 1 || n > 365) return 'Minimum rental is a whole number of days from 1 to 365.'
      return null
    },
  },
  bookingMaxRentalDays: {
    default: 0,
    kind: 'number',
    suffix: ' days (0 = off)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0 || n > 3650) return 'Maximum rental is 0 (off) or a whole number of days up to 3650.'
      return null
    },
  },
  bookingMinNoticeHours: {
    default: 0,
    kind: 'number',
    suffix: ' hours (0 = off)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0 || n > 720) return 'Minimum notice is 0 (off) or a whole number of hours up to 720.'
      return null
    },
  },
  bookingMaxAdvanceDays: {
    default: 0,
    kind: 'number',
    suffix: ' days (0 = off)',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isInteger(n) || n < 0 || n > 1095) return 'Maximum advance booking is 0 (off) or a whole number of days up to 1095.'
      return null
    },
  },
  bookingRulesScope: {
    default: 'Online requests only',
    kind: 'select',
    options: ['Online requests only', 'Online requests and staff bookings'],
  },

  /**
   * **Ruling D5 (Task T2-07)** — how soon a unit's next reservation pickup must be
   * to show "Needed next" in the Reset queue and sort to the top.
   * Default 4 hours (Ruling D5).
   */
  resetNeededNextHours: {
    default: 4,
    kind: 'number',
    suffix: ' hours',
    validate: (v) => {
      const n = Number(v)
      if (!Number.isFinite(n) || n < 1) return 'The "Needed next" window must be at least 1 hour.'
      if (n > 72) return 'A window beyond 72 hours defeats priority sorting.'
      return null
    },
  },

  /**
   * **WHATSAPP_LINKS_SPEC v1.0 §6.1** — the number a client is told to ring in
   * the `overdue` template, and nowhere else.
   *
   * Empty by default and deliberately so: an overdue notice that names a wrong
   * number is worse than one the staff member cannot send, so while this is
   * blank the overdue template is offered DISABLED with that reason rather
   * than sent with a placeholder.
   */
  businessPhone: {
    default: '',
    kind: 'text',
    validate: (v) => {
      const s = String(v).trim()
      if (s === '') return null
      return s.replace(/\D/g, '').length >= 6
        ? null
        : 'A contact number clients can ring, or leave blank. Digits, spaces and dashes.'
    },
  },

  /**
   * **WHATSAPP_LINKS_SPEC v1.0 §2, §6.1** — the owner's OWN WhatsApp number,
   * the only recipient of the daily digest. It is not a client-facing field:
   * the digest carries takings and receivables (Law 6), so it goes to one
   * number the owner sets, never to a number derived from a booking.
   */
  ownerWhatsappNumber: {
    default: '',
    kind: 'text',
    validate: (v) => {
      const s = String(v).trim()
      if (s === '') return null
      return s.replace(/\D/g, '').length >= 8
        ? null
        : 'The full WhatsApp number, with or without +977. Leave blank to disable the digest.'
    },
  },

  /**
   * **WHATSAPP_LINKS_SPEC v1.0 §6.1** — the counter's usual pickup and return
   * times, written in the same `HH:mm` clock vocabulary as
   * `operationalDayStart`, which is what §6.1 means by *"read the D4
   * operationalDayStart world, not new literals"*.
   *
   * These are NOT derived from `operationalDayStart`: 06:00 is when the rental
   * DAY rolls over, not when a counter opens, and printing "Pickup from 06:00"
   * to a client because the two share a clock would be a fabricated fact. They
   * are separate, owner-set, and blank until then.
   */
  defaultPickupTime: { default: '', kind: 'text', suffix: ' (HH:mm)', validate: hhmmOrBlank },
  defaultReturnTime: { default: '', kind: 'text', suffix: ' (HH:mm)', validate: hhmmOrBlank },
  /**
   * R-22.8 (22 Nov 2026, owner answer O-33): Manager-level approvals go to the
   * Owner while this is on. Default ON. The database enforces the same key
   * (`auth_manager_approvals_to_owner()`, 0266), so the screen and the server
   * read ONE shared value. CFG-01 A032 replaced the device-local
   * `managerApprovalRouting` ('standard' by default), which the server never saw.
   */
  managerApprovalsToOwner: {
    default: 'false', // RULING 2026-12-23: standard ladder by default (was 'true', R-22.8 / O-33)
    kind: 'select',
    options: ['true', 'false'],
    wire: 'boolean',
  },
  paymentHoldEnabled: {
    default: 'true',
    kind: 'select',
    options: ['true', 'false'],
    wire: 'boolean',
  },
  approvalLimitAdminPaisa: {
    default: 5_000_000,
    kind: 'number',
    suffix: ' paisa',
    validate: (v) => {
      const n = Number(v)
      return Number.isInteger(n) && n >= 0 && n <= 10_000_000_000 ? null : 'Must be a non-negative whole number of paisa.'
    },
  },
  approvalLimitManagerPaisa: {
    default: 2_500_000,
    kind: 'number',
    suffix: ' paisa',
    validate: (v) => {
      const n = Number(v)
      return Number.isInteger(n) && n >= 0 && n <= 10_000_000_000 ? null : 'Must be a non-negative whole number of paisa.'
    },
  },
  approvalLimitAccountsPaisa: {
    default: 1_000_000,
    kind: 'number',
    suffix: ' paisa',
    validate: (v) => {
      const n = Number(v)
      return Number.isInteger(n) && n >= 0 && n <= 10_000_000_000 ? null : 'Must be a non-negative whole number of paisa.'
    },
  },
  approvalLimitCoordinatorPaisa: {
    default: 500_000,
    kind: 'number',
    suffix: ' paisa',
    validate: (v) => {
      const n = Number(v)
      return Number.isInteger(n) && n >= 0 && n <= 10_000_000_000 ? null : 'Must be a non-negative whole number of paisa.'
    },
  },
}

/** `HH:mm`, or blank for "not set". Shared by the two WhatsApp time fields. */
function hhmmOrBlank(v: SettingValue): string | null {
  const s = String(v).trim()
  if (s === '') return null
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
    ? null
    : 'A clock time written HH:mm — e.g. 10:00. Leave blank if there is no usual time.'
}

/** Maps the stored label to the code `lib/i18n.ts` works in. */
export function languageCodeOf(value: SettingValue): 'en' | 'ne' {
  return String(value) === 'नेपाली' ? 'ne' : 'en'
}

export type SettingsRecord = Record<SettingKey, SettingValue>

export const SETTINGS_DEFAULTS: SettingsRecord = Object.fromEntries(
  (Object.keys(SETTING_SPECS) as SettingKey[]).map((k) => [k, SETTING_SPECS[k].default]),
) as SettingsRecord

const PREFIX = 'br.settings.'

/**
 * Validates a value against its own spec. Exported because the screen runs it
 * before writing and the store runs it again on read — a value that stopped
 * being valid (a spec tightened, a hand-edited localStorage) falls back to the
 * default rather than propagating into an invoice.
 */
export function validateSetting(key: SettingKey, value: SettingValue): string | null {
  if (key === 'language' && value === 'नेपाली' && !canEnable('ne')) return NEPALI_UNAVAILABLE
  const spec = SETTING_SPECS[key]
  if (spec.kind === 'select' && spec.options && !spec.options.includes(String(value))) {
    return `Must be one of: ${spec.options.join(', ')}.`
  }
  return spec.validate?.(value) ?? null
}

/**
 * RULING 2026-10-07 (G1): settings are shared across devices through the `settings` table (0158).
 * Density stays per-device. Language is a self-owned account preference (T0-12/T6-09).
 */
export const DEVICE_LOCAL_KEYS: readonly SettingKey[] = ['density']
export function isUserPreferenceKey(key: SettingKey): boolean {
  return key === 'language'
}
export function isDeviceLocalKey(key: SettingKey): boolean {
  return DEVICE_LOCAL_KEYS.includes(key)
}

/**
 * Keys a database function reads itself, falling back to the SAME default as
 * the registry when no row exists:
 * - `operationalDayStart`: `create_booking` snapshots it (0238, default 360)
 * - `timeBetweenRentals`, `rentalTurnaround`: `get_effective_rental_window` (0240)
 * - `managerApprovalsToOwner`: `auth_manager_approvals_to_owner()` (0266, default on)
 *
 * For these, once the database has answered, a missing row means the default,
 * never this device's old localStorage copy: otherwise the screen would price or
 * gate under one value while the server enforces another (CFG-01 F-5; B-1, DB
 * over UI). Other shared keys keep the G1 rollout rule (local copy until a row
 * exists, RULING 2026-10-07).
 */
export const SERVER_READ_KEYS: readonly SettingKey[] = [
  'operationalDayStart',
  'timeBetweenRentals',
  'rentalTurnaround',
  'managerApprovalsToOwner',
  'paymentHoldEnabled',
  // R-1219.6 (O-74): the pilot switch is read from the server only, so a device copy cannot turn it On.
  'rentalIntelligenceEnabled',
  // CFG-04 booking rules: read by booking_rules_problem() and the 0296 triggers.
  'bookingMinRentalDays',
  'bookingMaxRentalDays',
  'bookingMinNoticeHours',
  'bookingMaxAdvanceDays',
  'bookingRulesScope',
  'approvalLimitAdminPaisa',
  'approvalLimitManagerPaisa',
  'approvalLimitAccountsPaisa',
  'approvalLimitCoordinatorPaisa',
]
export function isServerReadKey(key: SettingKey): boolean {
  return SERVER_READ_KEYS.includes(key)
}

/** R-1219.6 (O-74): keys that never fall back to a device copy, not even before the server answers. */
export const SERVER_ONLY_KEYS: readonly SettingKey[] = [
  'rentalIntelligenceEnabled',
  'approvalLimitAdminPaisa',
  'approvalLimitManagerPaisa',
  'approvalLimitAccountsPaisa',
  'approvalLimitCoordinatorPaisa',
]
export function isServerOnlyKey(key: SettingKey): boolean {
  return SERVER_ONLY_KEYS.includes(key)
}

/* The last values read from the database. `org` is the business-wide value; `byLocation` carries
   per-branch overrides (only operationalDayStart may have one — enforced by set_setting()). */
let remoteOrg: Partial<Record<SettingKey, SettingValue>> = {}
let remoteByLocation: Record<string, Partial<Record<SettingKey, SettingValue>>> = {}
/** True once the database has answered at least once (hydrateSharedSettings). */
let remoteHydrated = false
const listeners = new Set<() => void>()

export interface RemoteSettingRow {
  key: string
  value: unknown
  scope: 'org' | 'location'
  location_id: string | null
  /** Row revision (0297). Absent on a database without 0297. */
  revision?: number | null
}

/* CFG-03: the revision of each org-scope row as last read, so a save can say
   which version it is replacing. `revisionsKnown` is true only when the
   database returned revisions (0297 applied); otherwise saves send none and
   behave exactly as before. */
let remoteRevisions: Partial<Record<SettingKey, number>> = {}
let revisionsKnown = false

/**
 * The revision a save of `key` should expect: the row's revision, 0 when the
 * database has no row yet, or undefined when revisions are not available
 * (no 0297, or not hydrated) — then no check is made.
 */
export function getSettingRevision(key: SettingKey): number | undefined {
  if (!revisionsKnown) return undefined
  return remoteRevisions[key] ?? 0
}

/** Record the revision the database returned after a successful save. */
export function noteSettingRevision(key: SettingKey, revision: number | null | undefined): void {
  if (typeof revision === 'number' && Number.isFinite(revision)) remoteRevisions = { ...remoteRevisions, [key]: revision }
}

function coerce(key: SettingKey, raw: unknown): SettingValue | null {
  const spec = SETTING_SPECS[key]
  const v: SettingValue | null =
    spec.kind === 'number' ? (typeof raw === 'number' || typeof raw === 'string' ? Number(raw) : null) : raw == null ? null : String(raw)
  if (v === null || (typeof v === 'number' && !Number.isFinite(v))) return null
  return validateSetting(key, v) === null ? v : null
}

/** Replace the in-memory copy with what the database returned. A row that no longer validates is ignored. */
export function applyRemoteSettings(rows: readonly RemoteSettingRow[], options: { revisions?: boolean } = {}): void {
  const org: Partial<Record<SettingKey, SettingValue>> = {}
  const loc: Record<string, Partial<Record<SettingKey, SettingValue>>> = {}
  const revisions: Partial<Record<SettingKey, number>> = {}
  for (const r of rows) {
    if (!(r.key in SETTING_SPECS) || isDeviceLocalKey(r.key as SettingKey) || isUserPreferenceKey(r.key as SettingKey)) continue
    const key = r.key as SettingKey
    if (r.scope === 'org' && typeof r.revision === 'number') revisions[key] = r.revision
    const v = coerce(key, r.value)
    if (v === null) {
      /* CFG-01 F-6: a database row that no longer validates used to vanish in
         silence and the default took over. It still cannot be used, but it is
         now reported, the same way a rejected local value is. */
      console.warn(`[settings] Database value for "${key}" was rejected and is not applied. Stored: ${JSON.stringify(r.value)}.`)
      captureError(new Error('Database setting rejected'), { where: 'settingsStore.applyRemote', key })
      // RULING 2026-12-23: an invalid routing row fails closed to owner-only, never to the standard default.
      if (key === 'managerApprovalsToOwner' && r.scope === 'org') org[key] = 'true'
      continue
    }
    if (r.scope === 'location' && r.location_id) (loc[r.location_id] ??= {})[key] = v
    else if (r.scope === 'org') org[key] = v
  }
  remoteOrg = org
  remoteByLocation = loc
  remoteHydrated = true
  remoteRevisions = revisions
  revisionsKnown = options.revisions === true
  listeners.forEach((fn) => fn())
}

/** Optimistic update after a successful set_setting(). */
export function applyRemoteSettingPatch(patch: Partial<SettingsRecord>): void {
  remoteOrg = { ...remoteOrg, ...patch }
  listeners.forEach((fn) => fn())
}

export function subscribeSettings(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Test seam. */
export function clearRemoteSettings(): void {
  remoteOrg = {}
  remoteByLocation = {}
  remoteHydrated = false
  remoteRevisions = {}
  revisionsKnown = false
}

/**
 * location → org → default. A branch override (D-1: operationalDayStart only) wins for that branch;
 * everything else is the business-wide value.
 */
export function getSettingForLocation(key: SettingKey, locationId: string | null | undefined): SettingValue {
  const override = locationId ? remoteByLocation[locationId]?.[key] : undefined
  return override ?? getSetting(key)
}

export function readSettings(): SettingsRecord {
  const preferredLanguage = getLanguagePreference().language
  const language = preferredLanguage === 'ne' && canEnable('ne') ? 'नेपाली' : 'English'
  if (typeof window === 'undefined') return { ...SETTINGS_DEFAULTS, ...remoteOrg, language }
  const out = { ...SETTINGS_DEFAULTS }
  for (const key of Object.keys(SETTING_SPECS) as SettingKey[]) {
    if (isUserPreferenceKey(key)) {
      out[key] = language
      continue
    }
    /* R-1219.6 (O-74): read from the server only. Until the server answers, and when no row exists, the
       default applies; a device copy is never read, so no device can turn the pilot On. */
    if (isServerOnlyKey(key)) {
      out[key] = remoteOrg[key] ?? SETTING_SPECS[key].default
      continue
    }
    /* A shared value wins over this device's old localStorage copy. A key the database has no row for
       yet falls through to the local value, so nothing reverts the day this ships. */
    const shared = isDeviceLocalKey(key) ? undefined : remoteOrg[key]
    if (shared !== undefined) {
      out[key] = shared
      continue
    }
    // A server-read key with no row: the server uses the default, so do we.
    if (remoteHydrated && isServerReadKey(key)) continue
    /* Guarded — this sweep runs on the load path and WebKit can throw. */
    const raw = readLocal(PREFIX + key)
    if (raw === null) continue
    // 7 Oct owner audit: correct the former built-in company PAN only.
    // Preserve every other explicit organisation override.
    if (key === 'vatNumber' && raw === '601928473') continue
    const spec = SETTING_SPECS[key]
    const parsed: SettingValue = spec.kind === 'number' ? Number(raw) : raw
    /*
     * ⚠ A stored value that no longer validates is DISCARDED and the default
     * substituted. That is the right call — a hand-edited localStorage must not
     * reach an invoice — but until 16 Aug 2026 it happened in total silence,
     * and the operations rules made that dangerous rather than merely untidy.
     *
     * The case: an owner sets `unitAvailabilityRule` to 'Only In Stock'; a
     * later build renames that option; the stored value stops validating and
     * this loop quietly restores 'Condition only'. Availability LOOSENS, gear
     * that was being held back becomes bookable again, and nothing anywhere
     * says so. A VAT rate reverting is visible on the next invoice; a
     * disqualifying-state set reverting is visible nowhere.
     *
     * Warning rather than throwing, because refusing to load settings at all
     * would take the app down over one bad key. This does not make it safe — it
     * makes it observable, which is the difference between a bug someone can
     * find and one nobody can.
     */
    const invalid = spec.kind === 'number' && !Number.isFinite(parsed as number) ? 'not a number' : validateSetting(key, parsed)
    if (invalid !== null) {
      console.warn(
        `[settings] Stored value for "${key}" was rejected (${invalid}) and the default ` +
          `${JSON.stringify(spec.default)} is being used instead. Stored: ${JSON.stringify(raw)}. ` +
          'If this is an operations rule, the behaviour it governs has just reverted to its default.',
      )
      captureError(new Error('Stored setting rejected'), { where: 'settingsStore.load', key, reason: invalid })
      continue
    }
    out[key] = parsed
  }
  return out
}

/** Writes only the keys in the patch. Refuses an invalid value rather than storing it. */
export function writeSettings(patch: Partial<SettingsRecord>): void {
  if ('language' in patch) throw new Error('Save language through your account preferences.')
  if (typeof window === 'undefined') return
  for (const [k, v] of Object.entries(patch) as Array<[SettingKey, SettingValue]>) {
    const problem = validateSetting(k, v)
    if (problem) throw new Error(problem)
    writeLocal(PREFIX + k, String(v))
  }
  listeners.forEach((fn) => fn())
}

/** One setting, read fresh. For modules that need a value without the whole record. */
export function getSetting(key: SettingKey): SettingValue {
  return readSettings()[key]
}

/** Read-mode rendering: the stored value plus its spec's suffix. */
export function formatSetting(key: SettingKey, value: SettingValue): string {
  if (key === 'crewPayoutTdsPercent' || key === 'crewPayoutTdsPercentStaff') {
    const s = String(value ?? '').trim()
    return s ? `${s}%` : 'Rate not set'
  }
  if (value === '' || value === null || value === undefined) {
    return '—'
  }
  return `${value}${SETTING_SPECS[key].suffix ?? ''}`
}

/** Helper for crew payout calculations (Ruling D25, Task T8-08). */
export function getCrewPayoutTdsPercent(): number | null {
  return tdsPercentOf('crewPayoutTdsPercent')
}

/** RULING 2026-12-22 R-1222.15: internal-staff estimate rate. null = rate not set (never the freelance rate). */
export function getCrewPayoutTdsPercentStaff(): number | null {
  return tdsPercentOf('crewPayoutTdsPercentStaff')
}

function tdsPercentOf(key: 'crewPayoutTdsPercent' | 'crewPayoutTdsPercentStaff'): number | null {
  const v = getSetting(key)
  if (v === '' || v === null || v === undefined) return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null
}

/**
 * Helper for Manager-level approval routing (R-22.1 / R-22.8 / O-33).
 * - 'owner_only' (default, setting on): only Owner can decide.
 * - 'standard' (setting off): Manager/Admin/Owner can decide (threshold rule).
 */
export function readManagerApprovalRouting(): 'standard' | 'owner_only' {
  // Stricter wins (B-1): only an explicit 'false' opens the standard ladder,
  // matching the server, where a missing row means on (0266).
  // RULING 2026-12-23: standard by default, because a missing row reads as the registry default ('false').
  // Only an explicit 'true' keeps owner-only; any other stored value fails closed to owner-only.
  return getSetting('managerApprovalsToOwner') === 'false' ? 'standard' : 'owner_only'
}

export function readPaymentHoldEnabled(): boolean {
  // Fail-closed (SEC-F01 / 0298): only an explicit 'false' lifts the payment hold.
  return getSetting('paymentHoldEnabled') !== 'false'
}

/** Clears every stored override. Used by the screen's Reset and by tests. */
export function resetSettings(): void {
  if (typeof window === 'undefined') return
  for (const key of Object.keys(SETTING_SPECS) as SettingKey[]) {
    removeLocal(PREFIX + key)
  }
  listeners.forEach((fn) => fn())
}
