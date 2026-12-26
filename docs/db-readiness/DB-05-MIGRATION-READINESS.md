# DB-05 — Migration Readiness (Phase 6)

- **Audit Date:** December 25, 2026
- **Hosted Migrations Applied:** **0** (read-only audit only; production untouched)
- **Production Migration Count (`supabase_migrations.schema_migrations`):** `309`
- **Repository Migration Count (`supabase/migrations/*.sql`):** `330`

## Historical Migrations Check (`0298`, `0319`, `0327`, `0328`)
| Migration | In Repo (`supabase/migrations/`) | In Production (`schema_migrations`) | Status |
| :--- | :--- | :--- | :--- |
| `0298_payment_security_rpc_hardening.sql` | Yes (`23,622` bytes) | Not yet applied | **PENDING REHEARSAL** |
| `0319_client_message_events_hardening.sql` | Yes (`55,319` bytes) | Not yet applied | **PENDING REHEARSAL** |
| `0327_sweep_2026_12_18_fixes.sql` | Yes (`19,008` bytes) | Not yet applied | **PENDING REHEARSAL** |
| `0328_law6_floor_cost_and_id_write_guards.sql` | Yes (`9,194` bytes) | Not yet applied | **PENDING REHEARSAL** |

## Findings
- Latest applied in production include `0322_law6_clients_credit_guard`, `0305_client_message_processor_service_only`, `0295_definer_views_staff_scope`.
- Repository contains **21+ unapplied migrations** (including `0298`, `0319`, `0327`, `0328`, `0329`, `0330`, `0331`).
- **Action Required Before Production Cutover:** Rehearse all pending migrations against the isolated restored database (`babin_restore_drill_20261225`) and obtain independent reviewer sign-off (`DB-08` / `DB-10`) before any hosted migration is approved by the owner.
