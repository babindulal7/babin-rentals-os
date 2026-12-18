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

  // Main's CFG-04 (0296_booking_rules): evaluates the four org booking-limit
  // settings (min/max rental days, minimum notice, maximum advance) against the
  // caller's own arguments and returns the refusal text, the same text the
  // booking_requests / bookings insert triggers already show the caller.
  // Reads no booking, client or money row and writes nothing.
  'booking_rules_problem(integer,timestamp with time zone,timestamp with time zone,boolean)':
    'booking-limit rule evaluator on its arguments; returns only the limit message, no row data, no writes',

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

  // Public by design (main's 0302 dual-purpose QR, also allowed for anon in
  // check-pglite): the caller must hold an opaque 8-24 character token printed
  // on the label; the result is limited to status, type, SKU, name, brand,
  // category and image. Racks, shelves and locations answer internal_only.
  'resolve_public_qr_token(text)':
    'token-gated public QR label lookup; returns only public catalogue fields',

  // Public by design: website availability, capped at 30 products and 60 days.
  'public_availability(uuid[],date,date)':
    'public website availability with argument caps; no private data',
}
