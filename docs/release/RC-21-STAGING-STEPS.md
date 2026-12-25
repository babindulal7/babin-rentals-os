# RC-21 Staging steps (after PR #691 is merged)

22 Dec 2026. Trial line: RC-21 candidate (R-1222.17). **Nothing below has been done.** The steps marked **Babin** need your hands or your yes. Staging only: `klhmsrunqrdxjudyhnkm`. Live (`sxguwvgoserhdolewibb`) is not touched until staging has run the trial for a day (N-5).

## 1. Merge (Babin)
- Review and merge PR #691 into `rc19/security-remediation-20261222`.
- Write down the merge SHA. Every later step uses that SHA, and earlier results don't count for it.

## 2. Backup (Babin)
- Supabase dashboard → staging project → Database → Backups → create one now. Or `pg_dump` from your Mac.
- Tell Claude when it's done. No migration runs before this.

## 3. Pre-checks (Claude can run these read-only, or you can)
```sql
-- 0322 present, 0323 absent
select version from supabase_migrations.schema_migrations where version in ('0322','0323') order by 1;
-- 0349 refuses to apply if a provider reference is used twice
select provider, provider_ref, count(*) from public.payment_intents
 where provider_ref is not null group by 1,2 having count(*) > 1;
```
Expected: one row (`0322`) for the first query, and no rows for the second.

## 4. Apply migrations to staging (Babin's yes, then Babin or Claude)
In number order, one per transaction, and stop at the first error:
1. 0298, 0300, 0302 (on neither database yet)
2. 0306 to 0319, then 0321 (0320 doesn't exist)
3. 0323 to 0335
4. 0340 to 0349

Each file has its own post-condition block, so it rolls back by itself if a check fails.

## 5. Post-checks (Claude, read-only)
- `list_migrations` shows every number above.
- The Supabase security advisor shows no new error.
- Spot SQL for 0345 to 0349: a damaged quantity unit is out of availability; deposit balance columns refuse a direct update; `get_calendar_feed(text)` is not executable by authenticated.

## 6. Recovery
- Revert files: 0322, 0330 to 0334 and 0345 to 0349 (`supabase/rollbacks/<n>_revert.sql`).
- **No revert file** for 0323 to 0329, 0335 and 0340 to 0344, so the backup from step 2 is the recovery.
- 0349 recomputes paid and outstanding. Its revert doesn't undo that, so restore from backup if those figures must go back.

## 7. Staging build (Babin's yes)
- Deploy the staff preview from the merge SHA, so the browser tests run on the candidate and not on an older build.

## 8. Browser access (Babin)
- Cloudflare Access: let one test identity into "Staff preview deployments", either an allowed email or a service token.
- Nine staging role accounts, one each: Owner, Admin, Manager, Coordinator, Warehouse, Technician, Accounts, Driver, Client. Passwords at least 8 characters with a letter and a number (R-1222.19). Create these on staging only, never on live. Claude can create them after your yes.

## 9. Browser tests (Babin's Mac or Windows runner)
Set these, then run `npm run test:e2e`:
- `BABIN_STAGING_SUPABASE_URL`, `BABIN_STAGING_ANON_KEY`
- `E2E_OWNER_EMAIL` / `E2E_OWNER_PASSWORD`, `E2E_MANAGER_EMAIL` / `E2E_MANAGER_PASSWORD`, `E2E_STAFF_EMAIL` / `E2E_STAFF_PASSWORD`

Run at desktop, tablet (768 px) and mobile (390 px) widths. Record per route: screenshots, console errors and failed requests. Then walk the nine roles through `RC-21-BROWSER-ACCEPTANCE-MATRIX.md`. Also run `npm run gates` once on the runner, which settles the Windows coverage error.

## 10. Live (later, Babin)
Only after one trial day on staging, with a fresh live backup and your yes. Live is also missing 0291, 0293, 0294, 0296, 0297, 0301 and 0303, which staging already has.
