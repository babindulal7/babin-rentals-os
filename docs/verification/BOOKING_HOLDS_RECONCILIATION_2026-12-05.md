# Booking and external-hold integration review

Candidate base is #552 `77ad99932df77210480094cd0abee60273365732`. The two checkout paths from #563 were selected for the follow-on because a missing backend must refuse a hosted submission. The existing active-recipient migrations, tests and ledger remain in place.

The booking-intake guard, Turnstile helper and SQL in #563 are preparatory. The public booking RPC and OTP still bypass those helpers. The draft grant hold requires a verified-actor server entry point before it can preserve the current workflow. The open-request cap needs every creation and reopening path to share the same locking contract.

The external-hold SQL draft includes an invalid single-dollar function delimiter. Quantity-only incoming holds lack an aggregate check against existing OS reservations, and concurrent opposite-direction writes need a shared product lock and two-session tests. The proposed 24-hour freshness period is not an approved product decision. The provider adapter and scheduler are absent. The opt-in calendar projection and draft SQL are held pending correction and acceptance.

The staging preflight refresh reports 277 migration ledger entries, 187 public tables with RLS enabled, 391 public policies and 16 Storage policies. Nine role labels have Auth-linked rows, but synthetic ownership, outbound isolation and an approved installation manifest remain unverified. No staging sign-in or write was performed. Release remains HOLD.
