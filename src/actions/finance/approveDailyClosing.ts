import { createAction, type ActionConfig, type ActionContext } from '../core'
import { EVENT_TYPES } from '../../events/eventBus'
import { idempotentInsert } from '../../lib/dataAccess'
import { supabase } from '../../lib/supabase'
import type { Paisa } from '../../lib/money'

/**
 * # APPROVE_DAILY_CLOSING — signing off one branch-day
 *
 * `WHATSAPP_LINKS_SPEC v1.0` §5.4's approve, writing the row migration **0078**
 * created (applied 1 Sep 2026, `20260901114821`).
 *
 * ## The figures are passed in, and that is the point
 *
 * This action does not read the day's position. `lib/queries/closing.ts` does,
 * the screen renders exactly what it read, and the operator signs THAT. Having
 * the action re-read would mean the row could record a different day than the
 * one on screen when a payment landed between the render and the press — the
 * approver would have signed one statement and stored another. So the numbers
 * travel with the press, and Law 2 is satisfied upstream: the screen never
 * computed them either.
 *
 * The only figure this action derives is nothing at all. `variance` is passed
 * and 0078's CHECK re-derives it (`variance = counted_cash - expected_cash`),
 * so a client that got the arithmetic wrong is refused by Postgres rather than
 * quietly stored.
 *
 * ## The capability — `closing.approve`, mirrored not invented
 *
 * §4.20's ruled method: the RLS policy on the table this writes.
 * `daily_closings_finance_insert` (0078) is `auth_is_finance_or_admin()` —
 * Owner, Admin, Manager, Accounts since 0117 (R-05; Coordinator excluded) — and
 * `rbac.canApproveDailyClosing` is that list. **PLAN.md §4.40(a) is open**: an
 * Owner/Manager reading is plausible, and if it is ruled the POLICY moves first.
 *
 * ## Branch comes from the approver's own row
 *
 * `daily_closings.branch_id` is NOT NULL and a closing is per branch. Unlike
 * `recordPayment`, which reads the branch off the invoice it settles, a closing
 * has no parent row to inherit from — so it is read from `users.branch_id`, the
 * approver's own operating branch. A user with no branch is refused by name
 * rather than defaulted to the first branch in the table, which would file one
 * branch's takings under another.
 */

export type ApproveDailyClosingInput = {
  /** The AD calendar day being closed, `YYYY-MM-DD`. */
  businessDate: string
  countedCash: Paisa
  expectedCash: Paisa
  variance: Paisa
  varianceReason?: string | undefined
  pickupsCount: number
  returnsCount: number
  newCount: number
  collectedCash: Paisa
  collectedBank: Paisa
  collectedCard: Paisa
  collectedOther: Paisa
  receivables: Paisa
  depositsHeld: Paisa
  /** Cash deposits taken and refunded, and cash payments given back, that day (0365). Never part of `collected`. */
  depositCashIn: Paisa
  depositCashOut: Paisa
  refundCashOut: Paisa
  /** **Law 8** — minted where the button was pressed, reused across retries. */
  clientUuid?: string | undefined
}

export type ApproveDailyClosingResult = {
  closingId: string
  businessDate: string
  approvedAt: string
}

/**
 * The closing an earlier try of this same press already stored, if any (Law 8). A read only.
 * Returns it when it holds exactly these figures; refuses when it does not, because reporting
 * success then would show figures as signed that were never stored.
 */
async function earlierAttempt(clientUuid: string, submitted: Record<string, string | number | null>) {
  const { data, error } = await supabase
    .from('daily_closings_v')
    .select('*')
    .eq('client_uuid', clientUuid)
    .maybeSingle()

  if (error) {
    throw new Error(`Could not check for an earlier attempt, so nothing was signed: ${error.message}`)
  }
  if (!data) return null

  const stored = data as unknown as Record<string, unknown>
  const same =
    stored['voided_at'] == null &&
    Object.entries(submitted).every(([column, value]) =>
      typeof value === 'number' ? Number(stored[column]) === value : (stored[column] ?? null) === value,
    )
  if (!same) {
    throw new Error(
      'This day was already saved by your earlier attempt, with different figures or since voided. ' +
        'Nothing new was signed. Reload and check the saved closing.',
    )
  }
  return stored as { id: string; approved_at?: string }
}

export const approveDailyClosingConfig: ActionConfig<ApproveDailyClosingInput, ApproveDailyClosingResult> = {
  name: 'APPROVE_DAILY_CLOSING',
  permissions: ['closing.approve'],

  /** `true` — inserts into `daily_closings` and verifies the row Postgres kept. */
  implemented: true,

  validate: (input) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.businessDate)) {
      throw new Error('A closing names one day, written YYYY-MM-DD. Nothing was sent.')
    }
    if (!input.clientUuid || input.clientUuid.trim() === '') {
      throw new Error(
        'This closing carries no idempotency key, so a retry could not be told from a second press. Nothing was sent.',
      )
    }
    if (input.countedCash < 0) {
      throw new Error('A cash count may be zero, never negative. Nothing was sent.')
    }
    // RULING 2026-12-23 (R-1223.5, O-108). Below zero is possible: a refund paid from cash of an earlier day.
    if (input.expectedCash !== input.collectedCash + input.depositCashIn - input.depositCashOut - input.refundCashOut) {
      throw new Error('The expected cash does not match the figures it is made of, so the closing would contradict itself. Nothing was sent.')
    }
    /* Re-checked here only so the operator gets a sentence instead of a
       constraint name; 0078's CHECK is the actual guarantee. */
    if (input.variance !== input.countedCash - input.expectedCash) {
      throw new Error(
        'The variance does not match the counted and expected figures it sits between, so the closing would contradict itself. Nothing was sent.',
      )
    }
  },

  execute: async (input, ctx: ActionContext) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'This device is offline. The closing was not queued — a signed record must not exist before the database has confirmed it.',
      )
    }

    /* ── the approver's branch ─────────────────────────────────────────────
       Read, not assumed. A closing filed under the wrong branch is worse than
       one not filed at all, because it silently moves a day's takings. */
    const { data: userRow, error: userErr } = await supabase
      .from('users')
      .select('branch_id')
      .eq('id', ctx.userId)
      .maybeSingle()

    if (userErr) {
      throw new Error(`The approver's branch could not be read, so nothing was signed: ${userErr.message}`)
    }
    const branchId = (userRow as { branch_id?: string | null } | null)?.branch_id
    if (!branchId) {
      throw new Error(
        'Your staff record carries no branch, and a closing is filed per branch. Nothing was signed — ask an Owner to set your branch first.',
      )
    }

    /* Money is paisa (0078_daily_closings.sql:75-78).
       Unlike payments or invoices where Postgres numeric(14,2) columns store rupees
       and require toRupees(), daily_closings explicitly defines counted_cash,
       expected_cash, variance, collected_cash, collected_bank, collected_card,
       collected_other, receivables, and deposits_held as bigint (paisa).
       Passing raw integer Paisa here is mandatory; wrapping in toRupees() would be a
       100x unit discrepancy dividing figures by 100. */
    const clientUuid = input.clientUuid?.trim()
    if (!clientUuid) {
      throw new Error(
        'This closing carries no idempotency key, so a retry could not be told from a second press. Nothing was sent.',
      )
    }

    const figures = {
      branch_id: branchId,
      business_date: input.businessDate,
      counted_cash: input.countedCash,
      expected_cash: input.expectedCash,
      variance: input.variance,
      variance_reason: input.varianceReason?.trim() || null,
      pickups_count: input.pickupsCount,
      returns_count: input.returnsCount,
      new_count: input.newCount,
      collected_cash: input.collectedCash,
      collected_bank: input.collectedBank,
      collected_card: input.collectedCard,
      collected_other: input.collectedOther,
      receivables: input.receivables,
      deposits_held: input.depositsHeld,
      deposit_cash_in: input.depositCashIn,
      deposit_cash_out: input.depositCashOut,
      refund_cash_out: input.refundCashOut,
    }

    const earlier = await earlierAttempt(clientUuid, figures)
    if (earlier) return signed(earlier.id, earlier.approved_at, input.businessDate, ctx.userId)

    let inserted
    try {
      inserted = await idempotentInsert(
        'daily_closings',
        {
          client_uuid: clientUuid,
          ...figures,
          approved_by: ctx.userId,
        },
        /* Name the columns. 0078 revoked table-level SELECT and granted back
           only the non-money 13, so an unqualified RETURNING * would be denied
           on counted_cash and the write would LOOK like a failure while the row
           committed — the exact two-permissions trap InsertOptions documents
           against audit_events. Both columns below are inside the grant. */
        /* 22 Dec 2026: never queued. A signature the operator was told had failed
           must not land later from the offline queue. */
        { returningColumns: 'id, approved_at', queueOnFailure: false },
      )
    } catch (err) {
      throw new Error(translate(err, input.businessDate))
    }

    if (inserted.error) {
      throw new Error(translate(inserted.error, input.businessDate))
    }

    /* Only a row carrying a server-minted `id` proves Postgres kept it. */
    const persisted = inserted.data as unknown as { id?: string; approved_at?: string } | null
    if (!persisted || typeof persisted.id !== 'string') {
      throw new Error(
        'The closing was not confirmed as written, so the day is NOT signed off. Check the connection and try again.',
      )
    }

    return signed(persisted.id, persisted.approved_at, input.businessDate, ctx.userId)
  },
}

function signed(closingId: string, approvedAt: string | undefined, businessDate: string, userId: string) {
  return {
    result: { closingId, businessDate, approvedAt: approvedAt ?? new Date().toISOString() },
    events: [{ type: EVENT_TYPES.DAILY_CLOSING_APPROVED, payload: { closingId, businessDate, userId } }],
  }
}

/**
 * Postgres refusals a person can act on.
 *
 * Each maps a real 0078 guard. The fallback passes the message through rather
 * than replacing it with a generic sentence — an unrecognised database error is
 * information, and swallowing it is how "it didn't save" becomes unfixable.
 */
function translate(err: unknown, businessDate: string): string {
  const message = err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err)

  if (message.includes('could not be confirmed')) {
    return 'The closing could not be confirmed. Nothing is waiting to be sent later. Check whether the day is already closed before signing again.'
  }
  if (message.includes('daily_closings_one_live_per_branch_day') || message.includes('duplicate key')) {
    if (message.includes('client_uuid')) {
      return 'This closing was already recorded — the same press reached the database twice. Nothing was written a second time.'
    }
    return `${businessDate} is already closed for this branch. Void that closing before approving a corrected one.`
  }
  if (message.includes('daily_closings_variance_agrees')) {
    return 'The database refused the variance because it does not match the counted and expected figures. Nothing was signed.'
  }
  if (message.includes('daily_closings_counts_sane')) {
    return 'A figure in this closing is negative, which no count or total can be. Nothing was signed.'
  }
  if (message.includes('row-level security') || message.includes('42501')) {
    return 'Your role may not approve a closing. Nothing was signed.'
  }
  return `The closing was not saved: ${message}`
}

export const approveDailyClosing = createAction(approveDailyClosingConfig)
