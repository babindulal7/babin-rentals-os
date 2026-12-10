# P0-01 — Owner-only restore reconciliation runbook

## Release gate

The restore verifier no longer closes P0-01 automatically. Historic dump validation, test receipts or an aggregate match are not physical recovery certification. Retain the previous evidence as history only.

## Prerequisites

- Owner obtains a fresh, structurally valid production SQL dump and SHA-256 under the existing backup-first rule.
- Independently capture the source counts and financial sums from the **same consistent database snapshot as the dump** (for example, an owner-managed read-only exported snapshot shared with pg_dump). A capture made later from a changing database, or copied from the restored target, is not valid. This runbook does not automate production access or source capture.
- Store the dump, source manifest and reconciliation output securely outside the repository. Never commit private amounts, credentials, dump contents or staff/client data.
- Use a separate disposable local PostgreSQL instance with outbound access disabled, not a tunnel or proxy to any hosted database. Verify its identity before running. Only trusted owner-generated pg_dump files may be restored.

## Source manifest format

A private JSON object with these exact fields:
- dumpSha256: lowercase SHA-256 of the corresponding dump.
- rowCounts: canonical nonnegative integer strings for bookings, booking_lines, booking_line_units, clients, products, product_units, security_deposits, invoices, payments, operation_sessions, damage_findings and users.
- financials: canonical integer strings (paisa) for totalPaymentsPaisa, totalInvoicesPaisa, totalDepositsPaisa.

Use the same definitions as FINANCIAL_QUERIES in scripts/restore-sandbox-drill.mjs: sums of payments.amount, invoices.total_amount, and security_deposits.received_amount minus refunded_amount minus applied_amount, each multiplied by 100. These are raw aggregate controls, not accounting revenue statements. Collect all twelve counts and three sums from the same source snapshot. Record capture provenance and owner attestation privately alongside the manifest; the hash binds the manifest to a dump but cannot independently prove the origin of its counts.

## Owner-only execution

From the repository root on Windows, after the above preflight:

    .\scripts\restore-sandbox-drill.ps1 -BackupFile "<private dump path>" -SourceEvidence "<private JSON path>" -ReportFile "<new private report path>" -TargetDatabase babin_restore_sandbox_new -ConfirmIsolatedLocalSandbox

Explicit paths are mandatory. Optional PgPort and PgUser select the verified local instance; both restore and verification use exactly those values. The script preflights dump and source manifest, prompts for a local password, creates a fresh sandbox without deleting any existing database, runs psql with ON_ERROR_STOP and checks the exit code before reconciliation. On errors stop; investigate locally and use a new database name rather than reusing a partial restore. No report is written when a check fails. The report cannot overwrite an existing file or be saved inside the repository (including parent links/junctions into it). The verifier reads all twelve counts and three financial sums in one SQL statement, from one consistent database snapshot.

## Evidence and acceptance

1. Confirm fresh dump, secure off-device copy, same-snapshot source provenance and matching SHA-256.
2. Confirm local isolation, successful physical restore exit and twelve exact table counts plus three exact financial totals.
3. Independently verify restored schema, financial separation/immutability and role/security gates, including row-level evidence as required by T1-01. Aggregate matches alone do not prove these.
4. Record a sanitized dated receipt (no private totals or credentials) and obtain owner approval. Only then may P0-01 be marked closed through the authorized release procedure.

## Zero-cost Mac CI handoff

Run the existing **CI** workflow manually on branch fix/ready-card-backup-provisioning-20261211, not a deployment workflow. Its feature-branch manual path uses the existing self-hosted Mac. No PR creation is necessary. Check the run head SHA against the branch and retain the full gate results. The full CI safety gate (npm run test:local-api-guards) now runs npm run test:backup after the existing local API and Electron guards. Any backup regression fails that gate. npm run test:backup remains available for a standalone offline check. Verify its result in the exact-head CI log. Do not use hosted paid capacity, dispatch deployment workflows, or merge. Full Mac CI and Windows physical restoration are separate evidence gates.
