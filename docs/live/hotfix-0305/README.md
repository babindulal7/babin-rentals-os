# Hotfix 0305: process_due_client_message_events is service-only

**Status: NOT RUN.** Prepared 20 Dec 2026. Babin applies it (N-5). It ships on its own. It is not in live batch 2 (`docs/live/batch-2/`). The batch-3 integration branch also carries 0305 (`docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md` section 3a); leave it out of that bundle.

## Files

- `BUNDLE_0305_2026-12-20.sql`: the header, the 0305 migration body copied byte for byte from `supabase/migrations/0305_client_message_processor_service_only.sql`, and the read-only post-check.

## Order of steps

1. **Backup.** Take a fresh backup of the staging project, then of the live project, as in `docs/live/APPLY_PLAN_BATCH_2_2026-12-18.md` section 4. Record each backup file. (Babin)
2. **Staging apply.** Run the body (everything above the `-- POST-CHECK` line) on the staging project, as one paste. (Babin)
3. **Staging post-check.** Run the post-check on staging. Expected: `authenticated_can_run = false`, `anon_can_run = false`, `service_role_can_run = true`. If any value differs, stop and do not apply to live.
4. **Live apply.** Only after the live backup from step 1 is confirmed, run the same body on the live project, as one paste. (Babin)
5. **Live post-check.** Run the post-check on live. Expected: the same three values.

## Revert

The revert is one `grant execute ... to authenticated`. Do not run it without a staff guard (see the revert line in the bundle header).
