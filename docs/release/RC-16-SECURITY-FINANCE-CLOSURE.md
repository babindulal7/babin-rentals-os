# RC-16 Security & Finance Closure

| ID | Status | Evidence |
|---|---|---|
| SEC-01 | **OPEN (P1)** | `deposit.release` / online refund still allow non-Owner roles (`OS-035`, `R-1220.5`) |
| SEC-02 | **PASS (local)** | `bind_online_account_to_client` (`0314`), portal auth (`L108`) |
| SEC-03 | **PASS (local)** | `check:security` (18 Phase 0 SQL regressions, `L14`, `0325` collateral scope) |
| SEC-04 | **PASS (local)** | `0300` token_hash hidden, `0329` direct DML revoked on `payment_intents` |
| SEC-05 | **PASS (local)** | `0069` / `check:lifecycle` expense approval & self-approval guards |
| SEC-06 | **PASS (local)** | `0321` Law 6 money-blind role write guards (`L145`) |
| SEC-07 | **PASS (local)** | `0326` Coordinator delivery booking (`L150`) |
| SEC-08 | **PASS (local)** | `check:pglite` (`328/328`), `check:lifecycle` (`130/130`), `verify-migration-reverts.mjs` (`6/6`) |
| SEC-09 | **PENDING** | `npm audit --omit=dev --audit-level=critical` executed (`task-501`) |
