/**
 * SECURITY DEFINER functions that `authenticated` may execute even though their
 * own body has no role or ownership check. Read by
 * `scripts/check-null-role-guards.mjs` (bug-review 2026-12-15 #34).
 *
 * Every entry needs a reason a reviewer can check. An entry the gate no longer
 * needs (the function is gone, no longer executable by authenticated, or now
 * checks its caller) fails the gate as stale, so remove it then.
 *
 * Keys are `regprocedure` text without the schema, exactly as the gate prints.
 */
export const ALLOWED_UNGUARDED_DEFINER_FUNCTIONS = {
  // Reads one org setting (managerApprovalsToOwner) as a boolean for RLS and
  // approval routing; returns no row data and writes nothing.
  'auth_manager_approvals_to_owner()':
    'boolean org-setting helper used by policies; no row data, no writes',

  // Thin wrapper: forwards every argument to close_maintenance_job, whose body
  // carries the role and branch check.
  'complete_maintenance_job(uuid,text,text,numeric,unit_condition,uuid)':
    'forwards to close_maintenance_job, which checks the caller',

  // Thin wrappers: forward to change_client_membership, whose body carries the
  // role check.
  'enroll_client_membership(uuid,uuid,date,numeric,text,uuid)':
    'forwards to change_client_membership, which checks the caller',
  'renew_client_membership(jsonb)':
    'forwards to change_client_membership, which checks the caller',

  // Pure date arithmetic on its arguments; reads no table.
  'get_effective_rental_window(timestamp with time zone,timestamp with time zone,integer,integer)':
    'pure calculation on its arguments; reads no table',

  // Public by design: the website shows whether online booking is paused.
  'get_online_booking_away_status()':
    'public away-mode banner text for the website; no private data',

  // Public by design: the caller proves access with the payment-link token,
  // which is hashed and matched; the client name is masked.
  'get_payment_link_details(text)':
    'token-gated public payment page; token hash is the access check',

  // Forwards to record_sign_in_event, which requires a signed-in caller.
  'log_sign_in_event(jsonb)':
    'forwards to record_sign_in_event, which checks the caller',

  // Public by design: website availability, capped at 30 products and 60 days.
  'public_availability(uuid[],date,date)':
    'public website availability with argument caps; no private data',
}
