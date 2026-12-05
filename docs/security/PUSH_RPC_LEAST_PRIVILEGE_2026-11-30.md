# Push dispatch RPC least-privilege repair — 30 November 2026

Base: notification repair PR #534, commit eaf35097. CI evidence: run 46445448941.
Source finding: 0220 defines get_push_notifications_for_event as SECURITY DEFINER and grants authenticated EXECUTE. Its result includes device endpoint, p256dh and auth values for multiple recipients; application role restrictions on the Edge Function cannot close direct SQL access.

This candidate removes browser access from the unused live dispatch-target helper, preserving mock tests and registration flows. The attached SQL is a REVIEW DRAFT, not an executable migration in the migration directory. The new PGlite suite applies the draft only in an ephemeral database, verifies effective grants and denial, and preserves device registration/view access. No provider calls.

Promotion steps: use the existing approved Windows local Supabase CLI (`supabase migration new` after checking help/version), reconcile migration numbering and ledger, copy reviewed SQL into the generated file, rerun complete CI and disposable API tests with nonempty synthetic fixtures. Require independent review and owner staging approval. Do not apply to production or use actual push endpoints.

Remaining separate work: subscription registration currently permits endpoint reassignment on conflict; review device ownership and service-only dead-endpoint deactivation; verify active-staff recipient scope, authoritative event source, replay/idempotency, actual encrypted Web Push transport and provider-safe tests. Do not claim full notification acceptance based on this grant candidate.
