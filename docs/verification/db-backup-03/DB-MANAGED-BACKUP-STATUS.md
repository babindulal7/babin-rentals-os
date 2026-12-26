# DB-MANAGED-BACKUP-STATUS

| Question | Finding | Source |
|---|---|---|
| Plan | **Free** (`tier_free`) | Supabase Management API, organization record (both projects) |
| Managed backups available | **None accessible** | official docs: daily backups are for Pro, Team, Enterprise |
| Most recent managed backup | none to report | follows from plan |
| Retention | none | follows from plan |
| Point-in-time recovery | **Not available** (paid add-on) | official docs |
| Restore restrictions | no dashboard restore point; recovery depends on our own dumps | — |

**Dashboard not inspected:** the backups page asks for sign-in, which only the Owner can do. To confirm, sign in and open
`https://supabase.com/dashboard/project/sxguwvgoserhdolewibb/database/backups/scheduled`.

No plan was changed and nothing paid was enabled.

## Documentation that is wrong

`docs/verification/T1-12_BACKUP_ROUTINE_AND_RECOVERY_PROTOCOL_2026-11-23.md` states that Supabase takes daily
physical snapshots and offers PITR with a recovery point under 2 minutes for production. On the Free plan
neither exists. Anyone planning recovery from that page would expect a safety net that is not there.

`docs/plans/P0_BLOCKER_LEDGER.md` §3.1 says the pooler is unavailable. Today both exports ran through the session pooler.
