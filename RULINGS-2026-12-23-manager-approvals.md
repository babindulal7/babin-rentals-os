# RULING 2026-12-23: Manager-level approvals default to the standard ladder

**Decided by:** Babin (Owner), in chat, 23 Dec 2026, after the option was put to him: "flip the default".

## The ruling

Manager-level approvals below the threshold use the standard ladder by default. A Manager decides below the threshold. The Owner decides at or above it. The Owner-only switch, `managerApprovalsToOwner`, remains a choice in Settings. Owner-only applies only when the Owner has chosen it.

## What it supersedes

- **R-22.8 / O-33** (22 Nov 2026): Manager-level approvals routed to the Owner by default. The default is now standard. The Settings choice and its enforcement are unchanged.
- **Migration 0266** set the default to on. Migration **0331** changes it.

## What it does not change

- **R-1220.4** (20 Dec 2026): purchase requests. A Manager decides below Rs 50,000, the Owner at or above it. Migration 0334 is unchanged.
- **§6.2 Owner-only list** in `docs/PERMISSIONS.md`: damage charges and write-offs at or above Rs 25,000 remain Owner-only.
- An Owner's saved value of the setting is never overwritten. 0331 changes only the untouched seed row, which has no `updated_by`.

## Where it lands

| Place | Change |
|---|---|
| `supabase/migrations/0331_manager_approvals_standard_default.sql` | Missing row means standard. Untouched seed moves to `false`. Inline revert block. Written, not applied (N-5). |
| `supabase/rollbacks/0331_revert.sql` | Standalone revert of the same two changes. |
| `docs/plans/MIGRATION_LEDGER.md` | 0331 claimed; next free number 0332. |
| `src/lib/settingsStore.ts` | Registry default `'false'`. Stored-setting fallback is standard unless the stored value is `'true'`. |
| `src/lib/rbac.ts`, `src/lib/approvals/decideApproval.ts`, `src/lib/damage.ts`, `src/lib/lateFee.ts`, `src/lib/queries/approvals.ts` | Default routing parameter is `'standard'`. |
| `docs/PERMISSIONS.md` §6.2 | Ruling note added. |

## Revert

Apply `supabase/rollbacks/0331_revert.sql` after 0331 has been applied. It restores the 0266 body and flips the untouched seed back to `'true'`. Code revert: change the four default parameters back to `'owner_only'` and the fallback back to `=== 'false' ? 'standard' : 'owner_only'`.

## Open, not part of this ruling

- Password length: resolved 23 Dec, 8 characters. See RULINGS-2026-12-23-password-length.md.

## Invalid stored values

A stored routing value that is neither `true` nor `false` fails closed to owner-only, never to the standard default. The client does this in `applyRemoteSettings` (`src/lib/settingsStore.ts`). The database does it in the 0331 function, which returns owner-only unless the stored value is exactly `false`. A missing row is the only case that means standard.
