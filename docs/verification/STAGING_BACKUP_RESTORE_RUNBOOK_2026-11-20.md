# Babin Rentals OS — Staging Backup & Restore Runbook (20 Nov 2026)

**Staging target project:** `klhmsrunqrdxjudyhnkm` (`babin-staging`, Singapore, PostgreSQL 17.11)  
**Protected production project:** `sxguwvgoserhdolewibb` (**STRICTLY EXCLUDED / ZERO WRITES**)  
**Scope:** Backup, disaster recovery, and safe rollback procedures for staging installation and acceptance runs.

---

## 1. Safety Boundaries & Guardrails

1. **Production Isolation:** Under no circumstances should `sxguwvgoserhdolewibb` be targeted by any migration script, backup restore, or CLI connection. All tooling must check and enforce `PROJECT_REF == 'klhmsrunqrdxjudyhnkm'`.
2. **No Production Data Copy:** Never restore a production database dump into staging. Staging relies 100% on synthetic fixtures (`STAGING_SYNTHETIC_FIXTURE_SPEC_2026-11-20.md`).
3. **Zero Secrets in Repository:** Dump files and logs containing passwords, tokens, or JWTs must never be checked into Git or uploaded to public issues.

---

## 2. Pre-Installation Baseline Snapshot

Before applying any schema migrations or synthetic fixtures to `klhmsrunqrdxjudyhnkm`:

1. **Verify Baseline State:**
   Confirm staging is in its expected clean state (0 public application tables).
   ```sql
   SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';
   -- Expected result: 0
   ```

2. **Capture Schema Dump (Baseline):**
   ```bash
   # Export schema-only DDL of the baseline state (local encrypted temp directory)
   npx supabase db dump --project-ref klhmsrunqrdxjudyhnkm --schema public -f tmp/staging_pre_install_baseline.sql
   ```

---

## 3. Rollback Procedures During Phased Installation

### Failure at Phase 1 (Migrations 0001–0013)
* **Trigger:** DDL syntax failure, extension conflict, or enum addition error.
* **Mechanism:** Transaction aborts automatically.
* **Action:** Inspect the failing statement in `tmp/staging_preflight.log`. Run `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` on staging to return to blank baseline.

### Failure at Phase 2 (Synthetic Seed 0012)
* **Trigger:** Foreign key violation or constraint clash in synthetic seed data.
* **Mechanism:** Enclosing transaction rolls back.
* **Action:** Fix synthetic mapping in `scripts/create-synthetic-staging-0012.mjs`.

### Failure at Phase 3/4 (Migrations 0014–0188)
* **Trigger:** RLS policy error, cross-transaction enum clash, or duplicate 0188 ordering issue.
* **Mechanism:** Roll back current phase transaction.
* **Recovery:** Revert to the committed Phase 1 schema snapshot. Do not attempt partial inline hot-fixes.

---

## 4. Disaster Recovery: Clean Reset to Staging Baseline

If migrations reach an unrecoverable corrupted state on staging:

1. **Wipe Application Schema on Staging Only:**
   ```sql
   -- ONLY on klhmsrunqrdxjudyhnkm:
   DROP SCHEMA IF EXISTS public CASCADE;
   CREATE SCHEMA public;
   GRANT ALL ON SCHEMA public TO postgres;
   GRANT ALL ON SCHEMA public TO anon;
   GRANT ALL ON SCHEMA public TO authenticated;
   GRANT ALL ON SCHEMA public TO service_role;
   DROP SCHEMA IF EXISTS supabase_migrations CASCADE;
   ```

2. **Verify Reset:**
   Confirm table count has returned to 0:
   ```sql
   SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';
   -- Returns 0
   ```

3. **Re-run Preflight Verification:**
   ```bash
   node scripts/staging-schema-preflight.mjs
   ```
