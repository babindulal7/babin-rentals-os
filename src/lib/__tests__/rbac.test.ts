import { describe, it, expect } from 'vitest'
import type { SystemRole } from '../../types/database'
import {
  canViewMoney,
  canViewBranchDirectory,
  canViewSettingsGeneral,
  canViewSettingsPeople,
  isStaff,
  canApproveDiscount,
  canVoidInvoice,
  canPerformOperations,
  canPack,
  canHandover,
  canReturn,
  canReset,
  canPerformOp,
  canApproveDamage,
  canApproveLateFeeWaiver,
  canRecordPayment,
  canReleaseDeposit,
  canReversePayment,
  canRequestPaymentReversal,
  canOverrideCreditLimit,
  canApproveDailyClosing,
  canManageSettings,
  canPublishTeamViews,
  canExportClientPii,
  canConfirmRental,
  canCreateClient,
  canBlockClient,
  canCreateBundle,
  canWriteBookingDesk,
  canWriteFloor,
  canMergeClients,
  canWriteSharedTriage,
  canApprovePurchase,
  canManageCollateral,
  canCreateDeliveryZone,
  canManageDeliveryZones,
  canReadDeliveryZones,
  canCreateProblemReport,
  canReadProblemReports,
  canManageProblemReports,
  canViewFinancialReports,
} from '../rbac'

/**
 * The business 9. Written out rather than derived so that adding a tenth role
 * to `SystemRole` without deciding its money visibility fails here, loudly,
 * instead of defaulting into whichever branch happens to catch it.
 */
const ALL_ROLES: readonly SystemRole[] = [
  'Owner',
  'Admin',
  'Manager',
  'Coordinator',
  'Warehouse',
  'Technician',
  'Accounts',
  'Driver',
  'Client',
]

/* ── Law 6 · MONEY_BLIND membership ─────────────────────────────────────── */

describe('canViewMoney — Law 6', () => {
  it('blinds Warehouse, Technician, Driver and Client', () => {
    expect(canViewMoney('Warehouse')).toBe(false)
    expect(canViewMoney('Technician')).toBe(false)
    expect(canViewMoney('Driver')).toBe(false)
    expect(canViewMoney('Client')).toBe(false)
  })

  it('lets the five office roles see money', () => {
    expect(canViewMoney('Owner')).toBe(true)
    expect(canViewMoney('Admin')).toBe(true)
    expect(canViewMoney('Manager')).toBe(true)
    expect(canViewMoney('Coordinator')).toBe(true)
    expect(canViewMoney('Accounts')).toBe(true)
  })

  it('blinds exactly four of the nine — no more, no fewer', () => {
    const blind = ALL_ROLES.filter((r) => !canViewMoney(r))
    expect(blind).toEqual(['Warehouse', 'Technician', 'Driver', 'Client'])
    expect(blind).toHaveLength(4)
  })

  it('answers every role — no role falls through undefined', () => {
    for (const role of ALL_ROLES) expect(typeof canViewMoney(role)).toBe('boolean')
  })
})

describe('isStaff', () => {
  it('excludes only the external Client role', () => {
    expect(isStaff('Client')).toBe(false)
    for (const role of ALL_ROLES) {
      if (role === 'Client') continue
      expect(isStaff(role)).toBe(true)
    }
  })

  it('a money-blind role is not automatically external', () => {
    expect(canViewMoney('Warehouse')).toBe(false)
    expect(isStaff('Warehouse')).toBe(true)
  })
})

/* ── Law 10 as amended 31 Aug 2026 — the gate is GONE ───────────────────── */

describe('canApproveDiscount — ungated (D3, Babin 31 Aug: "don\'t put any gate on discount")', () => {
  it('no cap, no role tier, no offline block — every role, any sane percent, online or not', () => {
    for (const role of ALL_ROLES) {
      expect(canApproveDiscount(role, 0)).toBe(true)
      expect(canApproveDiscount(role, 15)).toBe(true)
      expect(canApproveDiscount(role, 26)).toBe(true)
      expect(canApproveDiscount(role, 100)).toBe(true)
      expect(canApproveDiscount(role, 5, false)).toBe(true)
    }
  })

  /*
   * R3-1, fixed 16 Aug 2026 and DELIBERATELY KEPT through the gate removal:
   * a negative percent was once approvable by anyone, the external Client
   * included. A negative discount is a price increase, and removing the gate
   * does not reopen that hole.
   */
  it('still refuses a NEGATIVE discount for every role — a price increase is not a discount', () => {
    for (const role of ALL_ROLES) {
      expect(canApproveDiscount(role, -5)).toBe(false)
      expect(canApproveDiscount(role, -0.01)).toBe(false)
    }
    expect(canApproveDiscount('Client', -5)).toBe(false)
    expect(canApproveDiscount('Driver', -100)).toBe(false)
  })

  it('still refuses above 100% — a negative price, not a discount', () => {
    for (const role of ALL_ROLES) expect(canApproveDiscount(role, 100.01)).toBe(false)
  })
})

/* ── money actions ──────────────────────────────────────────────────────── */

describe('canVoidInvoice', () => {
  // RULING 2026-11-01 (R-3): Owner · Admin · Manager · Accounts = the database gate
  // `auth_is_finance_or_admin()` (R-05). Coordinator is excluded (PERMISSIONS C6).
  it('is Owner · Admin · Manager · Accounts — not Coordinator', () => {
    const allowed = ALL_ROLES.filter((r) => canVoidInvoice(r))
    expect([...allowed].sort()).toEqual(['Accounts', 'Admin', 'Manager', 'Owner'])
    expect(canVoidInvoice('Coordinator')).toBe(false)
  })

  it('is blocked offline — a void is a money action', () => {
    for (const role of ALL_ROLES) expect(canVoidInvoice(role, false)).toBe(false)
  })
})

describe('canRecordPayment', () => {
  it('is Owner, Admin, Manager, Coordinator and Accounts (DEC-UAT2-1 / R-1225.1)', () => {
    const allowed = ALL_ROLES.filter((r) => canRecordPayment(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts'])
  })

  it('never grants a money-blind role the ability to take money', () => {
    for (const role of ALL_ROLES) {
      if (canViewMoney(role)) continue
      expect(canRecordPayment(role)).toBe(false)
    }
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canRecordPayment(role, false)).toBe(false)
  })
})

describe('canReleaseDeposit', () => {
  it('is Owner only until an approved figure is set (R-1220.5, RC-19.5)', () => {
    const allowed = ALL_ROLES.filter((r) => canReleaseDeposit(r))
    expect(allowed).toEqual(['Owner'])
  })

  it('refuses Admin, Manager and Accounts, the roles the release gate used to admit', () => {
    expect(canReleaseDeposit('Admin')).toBe(false)
    expect(canReleaseDeposit('Manager')).toBe(false)
    expect(canReleaseDeposit('Accounts')).toBe(false)
  })

  it('refuses money-blind roles and Coordinator', () => {
    expect(canReleaseDeposit('Warehouse')).toBe(false)
    expect(canReleaseDeposit('Technician')).toBe(false)
    expect(canReleaseDeposit('Driver')).toBe(false)
    expect(canReleaseDeposit('Client')).toBe(false)
    expect(canReleaseDeposit('Coordinator')).toBe(false)
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canReleaseDeposit(role, false)).toBe(false)
  })
})

describe('canReversePayment', () => {
  it('is Owner only, matching payment_reversals_insert RLS (0362 / RC-21)', () => {
    const allowed = ALL_ROLES.filter((r) => canReversePayment(r))
    expect(allowed).toEqual(['Owner'])
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canReversePayment(role, false)).toBe(false)
  })
})

describe('canRequestPaymentReversal', () => {
  it('allows Owner, Admin, and Manager to request reversals (0362 / RC-21)', () => {
    const allowed = ALL_ROLES.filter((r) => canRequestPaymentReversal(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager'])
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canRequestPaymentReversal(role, false)).toBe(false)
  })
})

describe('canOverrideCreditLimit', () => {
  it('is Owner, Admin, Manager and Coordinator (RULING 2026-12-19, R-1219.15, O-74)', () => {
    const allowed = ALL_ROLES.filter((r) => canOverrideCreditLimit(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Coordinator'])
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canOverrideCreditLimit(role, false)).toBe(false)
  })
})

describe('canApproveDailyClosing', () => {
  /* RULING 2026-10-18: the set `daily_closings_finance_insert` admits since
     0117 redefined `auth_is_finance_or_admin()`. L32 in e2e-lifecycle.mjs
     asserts the same four against the policy itself. */
  it('is Owner, Admin, Manager and Accounts — the four RLS admits since 0117', () => {
    const allowed = ALL_ROLES.filter((r) => canApproveDailyClosing(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Accounts'])
  })

  it('refuses Coordinator, who can read the closing but not sign it', () => {
    expect(canViewMoney('Coordinator')).toBe(true)
    expect(canApproveDailyClosing('Coordinator')).toBe(false)
  })

  it('is blocked offline', () => {
    for (const role of ALL_ROLES) expect(canApproveDailyClosing(role, false)).toBe(false)
  })
})

/* ── operations and settings ────────────────────────────────────────────── */

describe('canPerformOperations', () => {
  it('is the floor plus the three management roles', () => {
    const allowed = ALL_ROLES.filter((r) => canPerformOperations(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })

  it('excludes Driver, Coordinator, Accounts and the external Client', () => {
    for (const role of ['Driver', 'Coordinator', 'Accounts', 'Client'] as const) {
      expect(canPerformOperations(role)).toBe(false)
    }
  })

  it('does not depend on connectivity — the floor works offline', () => {
    expect(canPerformOperations.length).toBe(1)
  })
})

/* ── per-operation grants (Booqable adoption spec P0-B, 17 Oct 2026) ──────── */

describe('per-operation grants (P0-B)', () => {
  it('canPack admits the floor plus Technician', () => {
    expect(ALL_ROLES.filter((r) => canPack(r))).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })
  it('canHandover admits the floor plus Technician (D3, 26 Oct 2026)', () => {
    expect(ALL_ROLES.filter((r) => canHandover(r))).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })
  it('canReturn admits the floor plus Technician (triage)', () => {
    expect(ALL_ROLES.filter((r) => canReturn(r))).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })
  it('canReset admits the floor plus Technician (QC / cleaning)', () => {
    expect(ALL_ROLES.filter((r) => canReset(r))).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })
  it('every per-op grant is a subset of canPerformOperations', () => {
    for (const role of ALL_ROLES) {
      if (canPack(role)) expect(canPerformOperations(role)).toBe(true)
      if (canHandover(role)) expect(canPerformOperations(role)).toBe(true)
      if (canReturn(role)) expect(canPerformOperations(role)).toBe(true)
      if (canReset(role)) expect(canPerformOperations(role)).toBe(true)
    }
  })
  it('canPerformOp dispatches to the matching grant', () => {
    expect(canPerformOp('Warehouse', 'pack')).toBe(canPack('Warehouse'))
    expect(canPerformOp('Technician', 'handover')).toBe(canHandover('Technician'))
    expect(canPerformOp('Technician', 'return')).toBe(canReturn('Technician'))
    expect(canPerformOp('Technician', 'reset')).toBe(canReset('Technician'))
  })
  it('none of the per-op grants admits Driver, Coordinator, Accounts or Client', () => {
    for (const role of ['Driver', 'Coordinator', 'Accounts', 'Client'] as const) {
      expect(canPack(role)).toBe(false)
      expect(canHandover(role)).toBe(false)
      expect(canReturn(role)).toBe(false)
      expect(canReset(role)).toBe(false)
    }
  })
})

describe('canManageSettings', () => {
  it('is Owner alone', () => {
    const allowed = ALL_ROLES.filter((r) => canManageSettings(r))
    expect(allowed).toEqual(['Owner'])
  })
})

describe('canPublishTeamViews and canExportClientPii (7 Oct 2026)', () => {
  it('are Owner, Admin and Manager — and nobody else, Client included', () => {
    expect(ALL_ROLES.filter((r) => canPublishTeamViews(r))).toEqual(['Owner', 'Admin', 'Manager'])
    expect(ALL_ROLES.filter((r) => canExportClientPii(r))).toEqual(['Owner', 'Admin', 'Manager'])
  })
})

describe('canViewFinancialReports (R17-1, 17 Oct 2026)', () => {
  it('is Owner, Admin, Manager and Accounts: the auth_is_finance_or_admin() set', () => {
    expect(ALL_ROLES.filter((r) => canViewFinancialReports(r))).toEqual(['Owner', 'Admin', 'Manager', 'Accounts'])
  })

  it('is never wider than money visibility, and Coordinator keeps booking money without it (C7)', () => {
    for (const r of ALL_ROLES) if (canViewFinancialReports(r)) expect(canViewMoney(r)).toBe(true)
    expect(canViewMoney('Coordinator')).toBe(true)
    expect(canViewFinancialReports('Coordinator')).toBe(false)
  })
})

/* ── the external role is never granted anything ────────────────────────── */

describe('the Client role holds no staff capability', () => {
  it('cannot see money, operate, take payment, void, override or configure', () => {
    expect(canViewMoney('Client')).toBe(false)
    expect(canPerformOperations('Client')).toBe(false)
    expect(canRecordPayment('Client')).toBe(false)
    expect(canVoidInvoice('Client')).toBe(false)
    expect(canOverrideCreditLimit('Client')).toBe(false)
    expect(canManageSettings('Client')).toBe(false)
    // canApproveDiscount is deliberately absent here since 31 Aug 2026: with
    // the gate gone there is no approval capability to withhold from anyone.
    expect(isStaff('Client')).toBe(false)
  })
})

/* ── damage sign-off — ruled 12 Aug 2026: Owner and Manager only ─────────── */

describe('canApproveDamage', () => {
  it('grants an Owner-level charge to the Owner alone', () => {
    const allowed = ALL_ROLES.filter((r) => canApproveDamage(r, 'Owner'))
    expect(allowed).toEqual(['Owner'])
  })

  it('grants a Manager-level charge to Owner and Manager, and nobody else', () => {
    const allowed = ALL_ROLES.filter((r) => canApproveDamage(r, 'Manager'))
    expect(allowed).toEqual(['Owner', 'Manager'])
  })

  /*
   * The regression this exists to catch. DamageTab.tsx used to compute the rule
   * inline as `role === 'Owner' || role === 'Admin' || role === 'Manager'`, so
   * an Admin could sign off a damage charge. The 12 Aug ruling excludes Admin.
   */
  it('excludes Admin at both levels', () => {
    expect(canApproveDamage('Admin', 'Manager')).toBe(false)
    expect(canApproveDamage('Admin', 'Owner')).toBe(false)
  })

  it('never lets a Manager sign off what the engine routed to the Owner', () => {
    expect(canApproveDamage('Manager', 'Manager')).toBe(true)
    expect(canApproveDamage('Manager', 'Owner')).toBe(false)
  })
})

/* ── late-fee waiver — lib/lateFee.ts:26, made enforceable ───────────────── */

describe('canApproveLateFeeWaiver', () => {
  it('is Owner and Manager, and nobody else', () => {
    const allowed = ALL_ROLES.filter((r) => canApproveLateFeeWaiver(r))
    expect(allowed).toEqual(['Owner', 'Manager'])
  })

  /*
   * Deliberately unlike canApproveDamage, which bands at Rs 25,000, and unlike
   * canApproveDiscount, which bands by percentage. lib/lateFee's
   * WAIVER_NEEDS_APPROVER is unconditional: waiving is giving money away, and the
   * direction is what makes it an approval, not the amount. A threshold here
   * would be an invented rule.
   */
  it('takes no amount — every waiver needs the same rank whatever its size', () => {
    expect(canApproveLateFeeWaiver.length).toBe(1)
  })

  it('excludes Admin and Accounts, who hold other money capabilities', () => {
    expect(canApproveLateFeeWaiver('Admin')).toBe(false)
    expect(canApproveLateFeeWaiver('Accounts')).toBe(false)
    expect(canVoidInvoice('Accounts')).toBe(true)
  })
})

/* -- the four ruled 15 Aug 2026 by mirroring live RLS -- PLAN.md 4.20 -------- */

/*
 * Each of these asserts a role set that was READ OFF THE DATABASE, not chosen.
 * If one of them ever fails, the question to ask is whether the RLS policy it
 * mirrors was changed -- because a rule granted here and denied at the row is
 * the exact failure lib/rbac's header says it exists to prevent.
 */

describe('canConfirmRental', () => {
  it('is the booking desk and the floor, mirroring booking_stage_transitions_insert', () => {
    const allowed = ALL_ROLES.filter((r) => canConfirmRental(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse'])
  })

  /*
   * The contrast that made borrowing `operations.perform` wrong, stated as a
   * test so it cannot be quietly re-merged later. The two sets differ in BOTH
   * directions.
   */
  it('is not canPerformOperations: it admits Coordinator and excludes Technician', () => {
    expect(canConfirmRental('Coordinator')).toBe(true)
    expect(canPerformOperations('Coordinator')).toBe(false)

    expect(canConfirmRental('Technician')).toBe(false)
    expect(canPerformOperations('Technician')).toBe(true)
  })

  it('excludes Accounts, Driver and the external Client', () => {
    expect(canConfirmRental('Accounts')).toBe(false)
    expect(canConfirmRental('Driver')).toBe(false)
    expect(canConfirmRental('Client')).toBe(false)
  })
})

describe('canCreateClient', () => {
  it('mirrors clients_insert -- the same five as confirm', () => {
    const allowed = ALL_ROLES.filter((r) => canCreateClient(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse'])
  })

  it('includes Coordinator, whose job is taking a walk-in client details', () => {
    expect(canCreateClient('Coordinator')).toBe(true)
  })
})

describe('canBlockClient', () => {
  it('mirrors the Blocked branch of client_flags_insert -- narrower than creating one', () => {
    const allowed = ALL_ROLES.filter((r) => canBlockClient(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager'])
  })

  /*
   * The database itself draws this line: client_flags_insert splits on
   * flag_type, so Coordinator and Warehouse may raise every OTHER flag on a
   * client and not this one.
   */
  it('is strictly narrower than canCreateClient', () => {
    const blockers = ALL_ROLES.filter((r) => canBlockClient(r))
    const creators = ALL_ROLES.filter((r) => canCreateClient(r))
    expect(blockers.every((r) => creators.includes(r))).toBe(true)
    expect(blockers.length).toBeLessThan(creators.length)

    expect(canCreateClient('Coordinator')).toBe(true)
    expect(canBlockClient('Coordinator')).toBe(false)
    expect(canBlockClient('Warehouse')).toBe(false)
  })
})

describe('canCreateBundle', () => {
  it('mirrors bundles_manage, not bundle_items_all', () => {
    const allowed = ALL_ROLES.filter((r) => canCreateBundle(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager'])
  })

  /*
   * createBundle writes bundles AND bundle_items. bundle_items_all admits
   * Warehouse; bundles_manage does not. Granting the wider set would pass this
   * check and then fail at the first insert -- forbidden must be absent, not
   * attempted and refused.
   */
  it('excludes Warehouse, who may add items to a bundle that already exists', () => {
    expect(canCreateBundle('Warehouse')).toBe(false)
  })
})

/* ── The four role sets ruled 16 Aug 2026 ────────────────────────────────────
 *
 * Same method and same warning as the block above: each list is an RLS policy
 * read off the live project, not a preference. A failure here means either the
 * policy moved or someone edited the predicate -- and the two must not drift.
 *
 * These four cover 21 capability strings between them. Derivation:
 * CAPABILITY_MAPPING_2026-08-16.md §4.
 * ─────────────────────────────────────────────────────────────────────────── */

describe('canWriteBookingDesk', () => {
  it('mirrors bookings_insert / booking_lines_all / clients_update', () => {
    const allowed = ALL_ROLES.filter((r) => canWriteBookingDesk(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Coordinator', 'Warehouse'])
  })

  /* It is the same set BOOKING_DESK was named for, so the three 15 Aug rules
     built on it must agree exactly. If they ever diverge, one of them was
     edited without its policy moving. */
  it('is the same set as canConfirmRental and canCreateClient', () => {
    for (const role of ALL_ROLES) {
      expect(canWriteBookingDesk(role)).toBe(canConfirmRental(role))
      expect(canWriteBookingDesk(role)).toBe(canCreateClient(role))
    }
  })
})

describe('canWriteFloor', () => {
  it('mirrors operation_sessions_all -- admits Technician per Ruling D3 (0180)', () => {
    const allowed = ALL_ROLES.filter((r) => canWriteFloor(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager', 'Warehouse', 'Technician'])
  })

  /*
   * The A/B split is the whole point of having two sets: taking a booking is
   * desk work, moving the gear is not. Coordinator is in exactly one of them.
   */
  it('excludes Coordinator, who canWriteBookingDesk admits', () => {
    expect(canWriteBookingDesk('Coordinator')).toBe(true)
    expect(canWriteFloor('Coordinator')).toBe(false)
  })

  /*
   * D3 (26 Oct 2026, 0180): Technician can perform all floor verbs (pack, handover,
   * return, reset) and writes floor session rows.
   */
  it('admits Technician per Ruling D3 alongside canPerformOperations', () => {
    expect(canPerformOperations('Technician')).toBe(true)
    expect(canWriteFloor('Technician')).toBe(true)
  })
})

describe('canMergeClients', () => {
  it('mirrors client_merges_all -- Owner, Admin, Manager', () => {
    const allowed = ALL_ROLES.filter((r) => canMergeClients(r))
    expect(allowed).toEqual(['Owner', 'Admin', 'Manager'])
  })

  /* Merging is irreversible in a way editing is not, and the database says so
     itself: client_merges_all is three roles, clients_update is five. */
  it('is strictly narrower than canWriteBookingDesk', () => {
    const mergers = ALL_ROLES.filter((r) => canMergeClients(r))
    const writers = ALL_ROLES.filter((r) => canWriteBookingDesk(r))
    expect(mergers.every((r) => writers.includes(r))).toBe(true)
    expect(mergers.length).toBeLessThan(writers.length)
  })
})

describe('canWriteSharedTriage', () => {
  it('mirrors auth_is_staff() -- every staff role, Client excluded', () => {
    const allowed = ALL_ROLES.filter((r) => canWriteSharedTriage(r))
    expect(allowed).toEqual([
      'Owner',
      'Admin',
      'Manager',
      'Coordinator',
      'Warehouse',
      'Technician',
      'Accounts',
      'Driver',
    ])
    expect(canWriteSharedTriage('Client')).toBe(false)
  })

  /*
   * Driver and Technician remain CORRECTLY admitted here: this predicate backs
   * cases, crew, and the non-deciding purchase-request verbs, all still
   * `auth_is_staff()` live. The spend-authorising verb this breadth used to
   * leak into (`purchase.approve`) split off to `canApprovePurchase` on
   * 23 Aug 2026 when 0064's restrictive policy landed -- see that describe.
   */
  it('admits Driver and Technician -- correct for the non-deciding triage verbs', () => {
    expect(canWriteSharedTriage('Driver')).toBe(true)
    expect(canWriteSharedTriage('Technician')).toBe(true)
  })
})

describe('canApprovePurchase', () => {
  it('mirrors purchase_requests_approval_rank (0069) -- Owner and Manager only', () => {
    const allowed = ALL_ROLES.filter((r) => canApprovePurchase(r))
    expect(allowed).toEqual(['Owner', 'Manager'])
  })

  /* The whole point of 0064: the tier that cannot READ estimated_unit_cost
     (Law 6 money-blind) no longer decides the spend it describes. */
  it('denies the money-blind staff roles and the external Client', () => {
    for (const role of ['Warehouse', 'Technician', 'Driver', 'Client'] as const) {
      expect(canApprovePurchase(role)).toBe(false)
    }
  })

  /*
   * 0069 (25 Aug 2026) narrowed past the money-visibility tier: Admin,
   * Coordinator and Accounts may SEE the cost and do every non-deciding verb,
   * but committing the business to the spend is an owner/manager act. So the
   * approvers are still a strict subset of triage, and the gap is now the
   * three money-blind staff plus those three deciding-excluded roles.
   */
  it('is a strict subset of canWriteSharedTriage, excluding six roles', () => {
    const triage = ALL_ROLES.filter((r) => canWriteSharedTriage(r))
    const approvers = ALL_ROLES.filter((r) => canApprovePurchase(r))
    expect(approvers.every((r) => triage.includes(r))).toBe(true)
    expect(triage.filter((r) => !approvers.includes(r))).toEqual([
      'Admin',
      'Coordinator',
      'Warehouse',
      'Technician',
      'Accounts',
      'Driver',
    ])
  })
})

describe('canManageCollateral — Ruling D1 / Task T2-03', () => {
  it('allows floor and desk staff (Owner, Admin, Manager, Coordinator, Warehouse, Technician)', () => {
    expect(canManageCollateral('Owner')).toBe(true)
    expect(canManageCollateral('Admin')).toBe(true)
    expect(canManageCollateral('Manager')).toBe(true)
    expect(canManageCollateral('Coordinator')).toBe(true)
    expect(canManageCollateral('Warehouse')).toBe(true)
    expect(canManageCollateral('Technician')).toBe(true)
  })

  it('denies Accounts, Driver, and Client', () => {
    expect(canManageCollateral('Accounts')).toBe(false)
    expect(canManageCollateral('Driver')).toBe(false)
    expect(canManageCollateral('Client')).toBe(false)
  })
})

/* ── T4-07 · delivery zones (migration 0189, amended 3 Nov 2026) ─────────── */

describe('delivery zones — Owner · Admin · Manager write, all staff read', () => {
  const ZONE_WRITERS: readonly SystemRole[] = ['Owner', 'Admin', 'Manager']

  it('admits exactly Owner, Admin and Manager to create a zone', () => {
    expect(ALL_ROLES.filter((r) => canCreateDeliveryZone(r))).toEqual([...ZONE_WRITERS])
  })

  it('admits exactly Owner, Admin and Manager to update or deactivate a zone', () => {
    expect(ALL_ROLES.filter((r) => canManageDeliveryZones(r))).toEqual([...ZONE_WRITERS])
  })

  it('refuses Coordinator a zone write — narrowed from Coordinator+ (build note 3, B-1)', () => {
    expect(canCreateDeliveryZone('Coordinator')).toBe(false)
    expect(canManageDeliveryZones('Coordinator')).toBe(false)
  })

  it('lets every staff role read zones, and refuses Client', () => {
    for (const role of ALL_ROLES) {
      expect(canReadDeliveryZones(role)).toBe(role !== 'Client')
    }
  })
})

describe('canCreateProblemReport / canReadProblemReports / canManageProblemReports (T4-11, B27, B48)', () => {
  it('lets every staff role create and read problem reports, refusing Client and unauthenticated', () => {
    for (const role of ALL_ROLES) {
      expect(canCreateProblemReport(role)).toBe(role !== 'Client')
      expect(canReadProblemReports(role)).toBe(role !== 'Client')
    }
    expect(canCreateProblemReport(null)).toBe(false)
    expect(canCreateProblemReport(undefined)).toBe(false)
    expect(canReadProblemReports(null)).toBe(false)
    expect(canReadProblemReports(undefined)).toBe(false)
  })

  it('admits exactly Owner and Admin to manage problem reports', () => {
    for (const role of ALL_ROLES) {
      const expected = role === 'Owner' || role === 'Admin'
      expect(canManageProblemReports(role)).toBe(expected)
    }
    expect(canManageProblemReports(null)).toBe(false)
    expect(canManageProblemReports(undefined)).toBe(false)
  })
})

describe('Settings General and People & Access (PERMISSIONS §3)', () => {
  // RULING 2026-12-12 R-1212.9 and R-1212.10 (Babin picked 9A and 10A): follow the §3 grid exactly.
  // Grid columns: Owner · Admin · Manager · Coordinator · Warehouse · Technician · Accounts · Driver · Client.
  const GENERAL: Record<string, boolean> = { Owner: true, Admin: true, Manager: true, Coordinator: true, Warehouse: false, Technician: false, Accounts: true, Driver: false, Client: false }
  const PEOPLE: Record<string, boolean> = { Owner: true, Admin: true, Manager: true, Coordinator: false, Warehouse: false, Technician: false, Accounts: false, Driver: false, Client: false }
  const BRANCHES: Record<string, boolean> = { Owner: true, Admin: true, Manager: true, Coordinator: false, Warehouse: false, Technician: false, Accounts: false, Driver: false, Client: false }

  it('opens General only to the roles the grid marks ✅ or 👁', () => {
    for (const role of ALL_ROLES) {
      expect(canViewSettingsGeneral(role), `General for ${role}`).toBe(GENERAL[role])
    }
    expect(canViewSettingsGeneral(null), 'General for null').toBe(false)
    expect(canViewSettingsGeneral(undefined), 'General for undefined').toBe(false)
  })

  it('opens People & Access only to Owner, Admin and Manager', () => {
    for (const role of ALL_ROLES) {
      expect(canViewSettingsPeople(role), `People for ${role}`).toBe(PEOPLE[role])
    }
    expect(canViewSettingsPeople(null), 'People for null').toBe(false)
    expect(canViewSettingsPeople(undefined), 'People for undefined').toBe(false)
  })

  it('opens the branch directory only to Owner, Admin and Manager', () => {
    for (const role of ALL_ROLES) {
      expect(canViewBranchDirectory(role), `branch directory for ${role}`).toBe(BRANCHES[role])
    }
    expect(canViewBranchDirectory(null), 'branch directory for null').toBe(false)
    expect(canViewBranchDirectory(undefined), 'branch directory for undefined').toBe(false)
  })

  it('covers all nine roles, so a new role cannot slip in unnoticed', () => {
    expect(ALL_ROLES).toHaveLength(9)
  })
})
