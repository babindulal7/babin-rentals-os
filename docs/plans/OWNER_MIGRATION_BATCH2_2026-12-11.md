# Owner migration decisions — 2026-12-11
Approved requirements, not implementation or release acceptance.
1. OS authoritative after cutover; conflicts require staff review.
2. Import and reconcile active rentals January 31; retain Booqable history.
3. Allow creation in both apps after January 31 during overlap. Supersedes earlier OS-only creation ruling.
4. Sync every five minutes plus daily reconciliation.
5. Verify expiry and notice terms now; do not renew February 18.
6. Archive all available records, documents and transaction history.
7. Block automatic import of duplicates or unmatched records; manual review.
8. On migration failure stop cutover, preserve both systems and reconcile.

## Acceptance gates
- Stable external IDs, idempotency, replay and out-of-order tests.
- Concurrent creation and equipment availability conflict tests. Five-minute polling alone is not a cross-system reservation lock. Do not enable dual confirmation until safe coordination is proven.
- No silent conflict overwrite; review queue with audit trail.
- Complete archive manifest, checksums and restore rehearsal.
- Verify actual subscription expiry and notice terms separately; no cancellation action authorized.
- Synthetic disposable tests and independent review before activation. No merge, deployment, production changes or additional spending.
