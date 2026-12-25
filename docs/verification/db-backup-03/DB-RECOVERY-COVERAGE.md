# DB-RECOVERY-COVERAGE

| Area | Covered by these backups? | Detail |
|---|---|---|
| Database schema and data | **Yes** | restore verified |
| Auth users | Data only | production 5 users / 5 identities (0 MFA factors), staging 21 users. Password hashes are in the dump |
| Auth configuration | **No** | providers, SMTP, redirect URLs, JWT keys, rate limits |
| Policies on `auth` / `storage` | Yes | 16 policies in production, in the archive |
| Storage metadata | Yes | rows only |
| **Storage object files** | **No** | production: `evidence` 7 files, 1,448,204 bytes. Staging: `documents` 38, `evidence` 15, `request-ids` 2 |
| Identity documents | **No** | `request-ids` and `documents` buckets (production empty today) |
| Damage and handover evidence | **No** | the 7 production evidence files exist only in Supabase |
| Edge Functions | **No** | production runs `booqable-proxy` v10, **whose source is not in the repo**. Repo has 8 functions that neither project lists as deployed: calendar-feed, client-unsubscribe, morning-digest, pay-init, pay-verify, push-send, rider-link, send-email |
| Function secrets | **No** | names used in repo: ALLOWED_ORIGINS, RESEND_API_KEY, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY. Values not exported |
| Vault secrets | n/a | 0 on both |
| Scheduled jobs | n/a in the database | no `cron` schema on either. Schedulers outside Supabase were not checked |
| Database webhooks | n/a | none found (no `supabase_functions`/`net` triggers) |
| Frontend environment | Names only | VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_SENTRY_DSN, VITE_APP_VERSION, VITE_DEV_AUTH_BYPASS |
| Hosting (Cloudflare Pages, DNS) | **No** | not inventoried here |
| External integrations | **No** | email, payment, Sentry, any Booqable remnant: credentials and settings live with each provider |
| Roles | Definitions | passwords not included |
| Migration history | Yes | production ledger 309 rows (includes non-timestamp versions such as `V1`–`V3`; not repaired) |

No additional sensitive export was made. Closing the Storage and function-source gaps needs the Owner's authorization.
