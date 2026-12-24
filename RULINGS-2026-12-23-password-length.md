# RULING 2026-12-23: minimum password length is 8 characters

**Decided by:** Babin (Owner), in chat, 23 Dec 2026, after the conflict was put to him: 12 characters (`supabase/config.toml`, backend patch test, and the 22 Dec answer to O-78) or 8 characters (`docs/PERMISSIONS.md`, citing a 21 Dec ruling not in the repo).

## The ruling

The minimum password length is **8 characters**. The complexity class in O-78 (b: lower and upper case, digits and symbols) is unchanged.

## What it supersedes

- **O-78, answered 22 Dec:** the minimum length of 12 in that answer. The complexity class still stands.
- **Backend security patch, fix 5** (`src/__tests__/backend-security-patch-20261220.test.ts`): now expects 8.

## Where it lands

| Place | Change |
|---|---|
| `supabase/config.toml` | `minimum_password_length = 8` (local stack only) |
| `src/__tests__/backend-security-patch-20261220.test.ts` | Expects 8 in config, and `8 chars` in `docs/PERMISSIONS.md` |
| `docs/OPEN_DECISIONS.md` (O-78) | Ruling note added |
| `docs/PERMISSIONS.md` line 688 | Already says 8 chars (RULING 2026-12-21); unchanged |

## What Babin must do outside the repo

`config.toml` controls only the local stack. The hosted staging and live Supabase projects take the minimum password length from their dashboard settings. Babin changes it there. Nothing in this ruling applies a change to either hosted project.
