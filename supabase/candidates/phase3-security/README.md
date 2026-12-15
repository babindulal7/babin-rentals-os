# Phase 3 security review — HOLD

Source #652 @ f65581406d0b85c5c5b61b8b13122b512f1d1e0f; parent 068e58b41d5f6baefc95ffc22c2999efea5755ac. Exact SQL blobs preserved outside active migrations; filenames reserve new IDs, internal source headers retain original numbering as provenance. Never execute these review candidates against hosted or live data. No active migration count change. Existing 0293–0297 remain unchanged. 0301 pickup and 0302 QR are proposed only, not yet claimed here. #637's documented 0295 status requires reconciliation against prior receipts separately.

| Original | Reserved ID | Gate |
|---|---|---|
| 0296 payment | 0298 | Payment hold and ACL |
| 0297 cancellation | 0299 | Branch authorization and concurrency |
| 0298 identity | 0300 | Private storage and token controls |

## Promotion blockers

- Payment: source reads scalar JSON via an empty-key lookup and relies on current_user inside a security-definer call chain. Verify fail-closed hold and effective request identity; CFG registry does not currently recognize paymentHoldEnabled. Keep direct creation denied, existing link reads/manual payment intact, allocation service-only. Prefer minimal forward ACL closure until merchant reactivation is authorized; do not silently enable a new toggle.
- Cancellation: reproduce denial before state disclosure; prove both overloads, approved Manager scope, booking-first lock order with handover, idempotency, audit and inventory/financial invariance. Do not introduce unapproved role rules.
- Identity: enforce per-resource authorization on create/revoke/log, deny direct token-table writes, ensure atomic redemption and revoke, verify private storage and masked exports. Legal retention and collection policy require separate approval. No actual signed URL flow proven by source.

## Acceptance

Promote only after explicit semantic review, synthetic negative tests, disposable PostgreSQL 17 two-session behavior, combined migration replay and exact-head full CI. Preserve originals #647/#648/#651 until parity confirmed. No deployment, production/staging DB actions, customer data or additional spend.
