# Booking and external holds — source reconciliation, 10 Dec 2026

Review-only #563, previously pinned at f41939a2d08e7f235599493c5075e9e90b97c914. Retargeted to main for existing same-repository Mac CI, not merge approval. #552 remains the parent release baseline and all source branches remain preserved.

| Source PR | Changed paths | Result |
| --- | ---: | --- |
| #556 | 2 | Exact blob matches |
| #558 | 3 | Exact blob matches |
| #559 | 5 | Exact blob matches |
| #560 | 4 | Two exact, two strengthened |
| #562 | 5 | Four exact, one strengthened |

The three non-identical paths are src/lib/externalHoldSnapshot.ts, src/lib/__tests__/externalHoldSnapshot.test.ts and docs/security/external-hold-refresh-draft.sql. The snapshot rejects untrimmed and over-250-character allocation identities, with corresponding tests. The SQL draft rejects whitespace aliases and groups by trimmed keys; dollar-quote syntax is corrected. The 19 paths are distinct. This is source comparison, not executed SQL verification.

## Remaining gates
- Existing full Mac CI on the new exact head; previous partial mock harness and TypeScript receipts do not establish full-suite success.
- Independently verify SQL draft with disposable PostgreSQL, authenticated/anonymous/service-role denials, row locking, concurrency, atomic publish and refresh failure preservation. Do not promote drafts to migrations without provenance reconciliation.
- Booking intake must remain held until the server-owned authenticated submission transaction, rate limits, Siteverify and direct-RPC bypass denial are accepted; no live provider calls.
- External holds calendar feature stays off until mapping, freshness and staff browser acceptance. No real Booqable refresh, import or cancellation.
- No deployment, paid fallback, runner/settings change, hosted database access or merge authorized. Retain five source PRs until combined verification and dependencies are reconciled.
