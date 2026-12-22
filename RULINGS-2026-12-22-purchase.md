# Rulings - 22 December 2026

Babin's answer to O-98, chosen from two options on 22 Dec 2026.

| # | Ruling | Changed where | Revert |
|---|---|---|---|
| O-98 (PUR-1) | **Once a purchase request has been priced at Rs 50,000 or more, only the Owner decides it, even if the price is later lowered.** The question put to the owner was about approval. Rejection follows the same rule, because 0334 already treats it as a decision (B-1). | Migration 0334 (`owner_decision_required`, `purchase_requests_v`), `src/lib/queries/approvals.ts`, `docs/PERMISSIONS.md`. Written, not applied (N-5). | In 0334, test the current and previous amount instead of `owner_decision_required`; drop the flag from `requiredLevel` in `approvals.ts`. |
