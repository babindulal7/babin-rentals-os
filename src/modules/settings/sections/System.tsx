import type { Dest } from '../../../lib/queries/settings'
import type { Field, Section } from './shared'
import { canSwitchRentalIntelligencePilot, canViewAuditLogEntry, canViewBackupRestoreEntry, canViewNumberingEntry } from '../../../lib/rbac'
import { DevicePinControl } from './DevicePin'
import { PwaInstallControl } from '../../../components/ui/PwaInstallControl'
import { LegacyExportControl } from './LegacyExportControl'
import { BooqableMigrationControl } from './BooqableMigrationControl'
import { DeliveryZonesControl } from './DeliveryZonesControl'
import { CalendarFeedControl } from './CalendarFeedControl'
import { NotificationPreferencesControl } from './NotificationPreferencesControl'
import { OnlineBookingAwayControl } from './OnlineBookingAwayControl'
import { TwoStepAuthControl } from './TwoStepAuthControl'
import { RentalIntelligencePilotControl } from './RentalIntelligencePilotControl'

/**
 * **Settings ▸ System** — appearance, notifications, preferences, security and
 * the administration tools.
 *
 * ## 15 Aug 2026 — this tab absorbed Security, and lost seven doors
 *
 * Two changes, both cuts:
 *
 * **1. Security folded in here.** It was a tab of eight rows carrying two
 * editable settings. Its two cards are appended below unchanged; nothing moved
 * "under Security" that was not already there, and nothing from the parked
 * Communication or AI sections was re-pointed at it — `CONFLICTS.md` §11.3's
 * rule still holds: *a WhatsApp token alert filed under Security is worse than
 * no alert.*
 *
 * **2. Six administration links are gone because their screens are gone.**
 * Automation Center, Notification Center, SMS Center, Unified Inbox, AI
 * Assistant and System Monitor were ruled into the archive on 12 Aug. Their
 * Settings *sections* were removed then; their *screens* stayed routed and
 * stayed linked from this card, so the doors moved one level deeper instead of
 * closing. They are now closed: the files live under `src/archive/` (Law 3 —
 * nothing is deleted) and nothing in the running app points at them.
 *
 * The four that remain are the ones with a working screen behind them, joined
 * by Audit Log and Activity Log, which moved here from Tools when Tools became
 * calculators only.
 */

const R = (to: string): Dest => ({ kind: 'route', to })

/**
 * The administration tools, all under `/admin/*`.
 *
 * Each of these used to answer to two URLs — `/admin/audit-log` and
 * `/tools/audit-log` both resolved to the same screen, four pages behind eight
 * routes. `/admin/*` is now the only spelling.
 */
const ADMIN_LINKS: Field[] = [
  // 8 Dec 2026: each link is shown only to the roles its screen admits (see the
  // `canView…Entry` helpers in lib/rbac.ts). A hidden link is not a removed screen:
  // the URL still resolves and shows the restricted state.
  { label: 'Audit Log', note: 'Append-only — view-only for every role.', dest: R('/admin/audit-log'), visibleTo: canViewAuditLogEntry },
  { label: 'Activity Log', note: 'Who did what, where — newest first.', dest: R('/admin/activity-log'), visibleTo: canViewAuditLogEntry },
  { label: 'Audit Settings', note: 'What gets logged, and for how long.', dest: R('/admin/audit'), visibleTo: canViewAuditLogEntry },
  { label: 'Numbering Sequences', note: 'Booking, invoice and asset ID formats.', dest: R('/admin/numbering'), visibleTo: canViewNumberingEntry },
  { label: 'Backup & Restore', note: 'Scheduled backups and restore points.', dest: R('/admin/backup'), visibleTo: canViewBackupRestoreEntry },
  { label: 'Documents', note: 'Every generated invoice, quote and agreement.', dest: R('/documents') },
]

export const SYSTEM_SECTIONS: Section[] = [
  {
    key: 'appearance',
    title: 'Appearance',
    icon: 'sun',
    fields: [
      /* v4.1 §2 retired gold from every action and v4.2 keeps it there: the
         primary is blue in BOTH themes, and gold survives only on the external
         `--ext` outline and the brand mark. The old note ("dark uses gold")
         described a palette that has not existed since 25 Aug, and pointed a
         reader straight at the action colour the spec bans. */
      { label: 'Theme', note: 'Light is the default. Both themes use a blue primary.', value: '—' },
      {
        label: 'Text size',
        note: 'Scales the whole application. Additive to browser zoom, not a replacement for it.',
        value: '—',
      },
      { label: 'Density', note: 'Row height across tables.', settingKey: 'density' },
    ],
  },
  {
    key: 'notifications',
    title: 'Notification preferences',
    icon: 'bell',
    fields: [
      {
        label: 'My channel & type preferences',
        note: 'Configure in-app alerts and email notifications per category. Morning digest is on by default (21 Jul lock, T5-05).',
        custom: <NotificationPreferencesControl />,
      },
      /* T1-16: no toggle may claim that a notification has been enabled when
         there is no save handler or delivery service behind it. Each future
         capability owns the actual settings/persistence and can replace its
         read-only marker when shipped. */
      { label: 'Low stock alerts', note: 'Inventory minimum-stock warnings.', readOnlyWhy: 'Not built yet — arrives with T3-30.' },
    ],
  },
  {
    key: 'preferences',
    title: 'System preferences',
    icon: 'settings',
    fields: [
      // CFG-01 A018: neither key is read; dates and money use the fixed product format (CFG-D6).
      { label: 'Date format', note: 'AD line under every BS line.', settingKey: 'dateFormat', readOnlyWhy: 'Not active yet — dates always use the product format.' },
      { label: 'Decimal places', note: 'Whole rupees unless an amount carries paise.', settingKey: 'decimalPlaces', readOnlyWhy: 'Not active yet — money always uses the product format.' },
      {
        label: 'PWA Installation',
        note: 'Install Babin Rentals OS on this device for offline warehouse access and instant home screen launch.',
        custom: <PwaInstallControl />,
      },
      {
        label: 'Legacy data backup',
        note: 'Download old browser-stored data from this device before starting fresh.',
        custom: <LegacyExportControl />,
      },
      {
        label: 'Calendar feed',
        note: 'Add your jobs to your phone calendar (Google Calendar, Apple Calendar, etc.). Only booking number, time, and client name — no amounts, addresses, or phone numbers. Reset your link to revoke the old one.',
        custom: <CalendarFeedControl />,
      },
      /*
       * The idle lock used to sit here as "Session timeout", and moved to
       * Security ▸ Access on 25 Aug 2026 — it is the duration of the screen
       * lock declared in that card, two rows above the PIN that reopens it.
       *
       * It is NOT duplicated back into this card. The comment that stood here
       * described the row as living in both places deliberately ("one setting,
       * two places"), but by then only this copy existed, and two inputs bound
       * to one settingKey render two ids and two Save affordances for the same
       * value — the FinancialPane double-Save shape.
       */
    ],
  },
  /**
   * **Operations rules** — added 16 Aug 2026.
   *
   * Five rulings (PLAN.md §4.30, §4.31) that were constants in the engines
   * until now. They are here because each is a genuine business decision an
   * owner may need to change without a release — and two of them were ruled
   * close enough that they may well be revisited: the turnaround one was taken
   * *against* the recommendation put with it.
   *
   * Every default is the ruled answer, so surfacing these changed no behaviour.
   * `readBy` names the module that reads each one live, per §11.4 — *"Every
   * value here is read by a screen. None is hardcoded."*
   *
   * ⚠ This card is the one place in Settings where a change alters what the
   * **warehouse** can physically do with gear, not how a number is displayed.
   */
  {
    key: 'operations',
    title: 'Operations rules',
    icon: 'box',
    fields: [
      {
        label: 'Rental day starts at',
        note: 'Start of the 24-hour rental day (default 06:00, quarter hours). Decides billed days for new bookings and the operational day boundary.',
        settingKey: 'operationalDayStart',
        readBy: 'lib/rentalDays.ts, lib/operationalDay.ts, NewRental.tsx, Today',
      },
      /* CFG-04 booking limits (0296). The database enforces them; every default is off. */
      {
        label: 'Minimum rental',
        note: 'Shortest booking, in rental days. 1 means no extra rule (every booking is at least one day already).',
        settingKey: 'bookingMinRentalDays',
        readBy: 'Database (0296) on online requests; lib/bookingLimits.ts',
      },
      {
        label: 'Maximum rental',
        note: 'Longest booking, in rental days. 0 means no limit.',
        settingKey: 'bookingMaxRentalDays',
        readBy: 'Database (0296) on online requests; lib/bookingLimits.ts',
      },
      {
        label: 'Minimum notice for online requests',
        note: 'How long before pickup a client can still request online. 0 means no limit. Never applies to bookings staff make.',
        settingKey: 'bookingMinNoticeHours',
        readBy: 'Database (0296) on online requests',
      },
      {
        label: 'Furthest ahead a booking can start',
        note: 'How many days ahead a pickup may be. 0 means no limit.',
        settingKey: 'bookingMaxAdvanceDays',
        readBy: 'Database (0296) on online requests; lib/bookingLimits.ts',
      },
      {
        label: 'Apply these limits to',
        note: 'Online requests only, or also bookings staff create in New Rental. Imports and system writes are never refused.',
        settingKey: 'bookingRulesScope',
        readBy: 'Database (0296); actions/rentals/createRental.ts',
      },
      /* R-1219.5 (O-75) and R-1219.6 (O-74): a standalone control, shown only to the roles that may switch the pilot
         (Edit mode is Owner-only, so the switch is not a field in it). Off until switched On. */
      {
        label: 'Rental Intelligence pilot',
        note: 'Off until you switch it on. On shows the pilot item on a booking\'s More menu to Owner, Admin, Manager and Coordinator.',
        readBy: 'modules/rentals/BookingDetail.tsx (the More menu)',
        visibleTo: canSwitchRentalIntelligencePilot,
        custom: <RentalIntelligencePilotControl />,
      },
      {
        label: 'Unit availability',
        note: 'Which units Auto Assign Serials will not pick. Gear already booked for the dates is excluded either way — this is about condition.',
        settingKey: 'unitAvailabilityRule',
        readBy: 'lib/queries/availability.ts (every Confirm)',
      },
      {
        label: 'Time between rentals',
        note: 'Account-wide uses the turnaround setting below. Per product uses each product\'s prep minutes before pickup and cleaning minutes after return.',
        settingKey: 'timeBetweenRentals',
        readBy: 'lib/queries/availability.ts (every Confirm & reservation)',
      },
      {
        label: 'Turnaround between rentals',
        note: 'Whether gear returning at 18:00 can go out again at 18:00, or needs time in between.',
        settingKey: 'rentalTurnaround',
        readBy: 'lib/queries/availability.ts (every Confirm)',
      },
      {
        label: 'Packing tree grouping',
        note: 'How the packing bench groups a booking — by the bundle it was sold as, or by category.',
        settingKey: 'packingTreeGrouping',
        // CFG-01 A024: nothing reads this key yet. Read-only until wired (CFG-D6).
        readOnlyWhy: 'Not active yet — the packing bench always groups by bundle, then category.',
      },
      {
        label: 'Packing photos required',
        note: 'Photos of the packed booking before Complete Packing is allowed. Zero turns the gate off.',
        settingKey: 'packingPhotosRequired',
        readBy: 'modules/rentals/PackingWorkspace.tsx',
      },
      {
        label: 'Evidence photo retention',
        note: 'How long a photo file is kept after a booking completes. The record of who took it, and when, is always kept.',
        settingKey: 'evidenceRetentionDays',
        // CFG-01 A026: no retention job exists, so every file is kept. Read-only until ruled (CFG-D6).
        readOnlyWhy: 'Not active yet — no photo file is deleted; every file is kept.',
      },
      {
        label: 'Reset "Needed next" window',
        note: 'How soon a unit\'s next reservation pickup must be to show "Needed next" in the Reset queue and sort to the top. Default 4 hours (Ruling D5).',
        settingKey: 'resetNeededNextHours',
        readBy: 'modules/rentals/ResetWorkspace.tsx',
      },
      {
        label: 'Delivery zones',
        note: 'Zones and fees for delivery dispatch. Pickup at the shop is always Rs 0. Owner, Admin and Manager can create, edit, and deactivate zones.',
        custom: <DeliveryZonesControl />,
        readBy: 'lib/queries/delivery.ts, modules/operations/DeliveryWorkspace.tsx',
      },
    ],
  },
  {
    key: 'online_booking',
    title: 'Online booking',
    icon: 'activity',
    fields: [
      {
        label: 'Away mode',
        note: 'Pause online booking requests during holidays or stocktaking. Public catalogue and rates remain viewable; server refuses new requests (B6).',
        custom: <OnlineBookingAwayControl />,
      },
    ],
  },
  { key: 'admin', title: 'Administration', icon: 'activity', fields: ADMIN_LINKS },
  { key: 'booqable_migration', title: 'Booqable Migration Center', icon: 'box', fields: [{ label: 'Read-only reconciliation', note: 'Preview selected exports without changing inventory or bookings.', custom: <BooqableMigrationControl />, customFullWidth: true }] },
  {
    key: 'access',
    title: 'Access',
    icon: 'crew',
    fields: [
      {
        label: 'Two-factor authentication',
        note: 'Multi-factor sign-in for privileged money staff (Owner, Admin, Manager, Coordinator, Accounts).',
        custom: <TwoStepAuthControl />,
      },
      {
        label: 'Password policy',
        // RULING 2026-12-25 (DEC-UAT2-8): min 8 chars, upper+lower+digit+symbol, no periodic expiry, 5 failed attempts -> 30-min lockout.
        note: 'Rule: min 8 chars, uppercase, lowercase, number, symbol; no periodic expiry; 5 failed attempts trigger a 30-minute server lockout.',
        settingKey: 'passwordPolicy',
        // CFG-01 A016: the app never reads this key; sign-in follows the Supabase Auth configuration.
        readOnlyWhy: 'Not enforced by this setting — sign-in passwords follow the authentication service configuration.',
      },
      { label: 'Shared-device screen lock', note: 'Name-and-PIN switching on shared tablets.', readOnlyWhy: 'Not built yet — arrives with T1-15. The separate Idle screen lock setting below remains available.' },
      /*
       * How long that lock waits — moved here from System preferences on
       * 25 Aug 2026, by ruling. It reads as one idea in this order: the lock,
       * its delay, and the PIN that reopens it.
       *
       * **Off is the default and 0 spells it.** The old row said "Session
       * timeout / Signed out after this long idle", which was wrong twice
       * over: `lib/auth.tsx` locks the screen and never signs anyone out, and
       * the timer does nothing at all until someone puts a number here.
       *
       * The "if a PIN is set" clause is load-bearing rather than a caveat: with
       * no PIN there is nothing to unlock with, so the timer stands down
       * instead of stranding — or, as it used to, signing the operator out
       * mid-Handover.
       */
      {
        label: 'Idle screen lock',
        note: 'Locks the screen after this long idle, if a PIN is set. 0 = off. Never signs you out.',
        settingKey: 'sessionTimeoutMinutes',
      },
      /*
       * Device PIN — added 24 Aug 2026, deliberately as a row in THIS card and
       * not a card of its own. It belongs beside the screen-lock toggle because
       * it is the credential that toggle's lock consumes; separated, a reader
       * has to work out that the two are one feature.
       *
       * It is also the only row on this page whose control is live against the
       * database, which is why `Field.custom` exists. See its comment in
       * `shared.tsx`.
       *
       * ⚠ The password policy row above does NOT govern this PIN, and the note
       * says six digits so the two cannot be read as one rule. A 12-character
       * minimum would make a 6-digit PIN unsettable; they are different
       * credential classes — one is proof of identity, the other re-admits a
       * session that already proved it (migration 0066).
       */
      {
        label: 'Device PIN',
        note: 'Six digits, used only to re-open a session locked on this device. It cannot sign you in, and it is not governed by the password policy above.',
        custom: <DevicePinControl />,
      },
    ],
  },
  {
    key: 'controls',
    title: 'Controls & logs',
    icon: 'file',
    fields: [
      {
        label: 'Data access levels',
        note: 'Warehouse, Technician, Driver and Client see no money — enforced by RLS, not the UI.',
        dest: { kind: 'tab', tab: 'people' },
      },
      /* Dropped 15 Aug: "IP access control" and "Login history" both said only
         that they are not built. Twelve such rows across the eight tabs were
         the single largest contributor to Settings feeling heavy — a row that
         exists to report its own absence is a row the reader must process and
         then discard. */
      { label: 'Audit trail', note: 'Immutable record of every write.', dest: R('/admin/audit'), visibleTo: canViewAuditLogEntry },
    ],
  },
]
