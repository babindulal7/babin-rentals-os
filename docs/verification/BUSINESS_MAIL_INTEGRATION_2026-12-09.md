# Business Mail integration receipt — 2026-12-09
Status: review candidate; no activation, no full completion.

## Exact verification
Node 22.16.0, TypeScript 5.8.3. Isolated local copies matched Git blob hashes:
- mailDeliveryEvent.ts: 382ae069cbdf3e243b46623026acb8007835c5e1
- mailDeliveryWebhook.ts: 1c99de4a7d03caf043d52ee21258a2f518fe5e44
- mailInboundEvent.ts: 4129b6d0e3277152417dbddb9ffbba8a0a3b271e

Strict standalone tsc (ES2022, DOM, strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noUnusedLocals, noUnusedParameters, bundler module resolution, allowImportingTsExtensions) passed. Node test harness ran 14/14 passing smoke checks on these exact copies with injected verifier and store: delivery normalization, accepted versus delivered, invalid events, suppression, raw-body verification order, absent/stale/future headers, bad signature rejection, size and method limits, ignoring unsupported events, retry on store error, duplicate/quarantine acknowledgment, inbound metadata-only normalization, alias validation, routing verified inbound events. These are NOT real SDK cryptographic verification tests or full application CI. SQL review drafts and Deno adapter have not been executed. Test code in src/lib/email/__tests__ remains to be run through actual Vitest.

## Integration notes
- Reuse release candidate #552 (observed 77ad99932df77210480094cd0abee60273365732) or its successor: provider_email_id is retained in immutable audit metadata; branch-scoped authorization, active recipient, safe template rendering. Other overlapping PRs #554, #544, #497, #555, #561 must be reconciled by the release lane. Do not rewrite sender separately.
- One disabled-by-default webhook adapter accepts both delivery and optionally configured single-alias inbound metadata events. Official Resend SDK signature check, no body or attachments retained, no email-triggered actions. A configured alias must be explicitly approved. Unsupported/multi-recipient events are ignored; before activation review catchall/multi-address handling and reconciliation. Public provider docs describe one webhook on Free; current account usage limits are authoritative where they differ.
- Draft SQL under docs/security is NOT a numbered migration. Private append-only delivery rows, metadata-only quarantine, inbound metadata; no access granted to browser roles. Assign fresh migration numbers only after integration. Unknown delivery event receipts must be reconciled through a verified provider replay; no automatic resend. Suppression query needs to be enforced by dispatch worker. Do not register a webhook or enable receiving until actual SDK verification, atomic storage, durable retry/reconciliation, and permissions pass.
- T5-07/T5-08 already define pickup/return reminder minus two hours, late return plus thirty minutes, payment reminders at completion and every five days, pause and zero balance checks, WhatsApp draft fallback. Reuse existing schedule tables; both client and payment processors must be proven not to mark mock delivery as real. T5-13 existing versioned templates reused; pickup/return description copy in 0227 differs from the approved two-hour scheduling; correct through approved template metadata migration, not business-rule changes. Full mailbox compose/reply/drafts/attachment and retention, outbox claims, actual sending and app route remain unimplemented. Preserve eleven locked navigation destinations.
- Cloudflare confirmed one connected account with no visible matching zone. No DNS change. Resend new subdomain awaiting verification; root untouched. Supabase runtime secrets cannot be installed by current connector. No migration apply, deployment, PR merge, real email, or paid upgrade.

## Completion
Not measured. 14 isolated smoke cases pass; full application/release acceptance not performed.

## Remaining
Securely provision DNS/secrets after access is restored; reconcile active PRs; implement and verify storage migrations and provider adapter; complete mailbox UI/backend, templates and real reminder dispatch; run exact-head CI, PGlite/lifecycle, browser and staging acceptance; enable only after owner release approval.
