# supabase/functions/

Supabase edge functions (Deno). Each folder is one function with an `index.ts` entry point.

**Deployed state is not recorded here.** Which functions are live, and their secrets, are tracked in
[`../../PROGRESS.md`](../../PROGRESS.md) and [`../../docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md).
Credentials live only in edge-function secrets, never in the repo (`CLAUDE.md`, rule N-8).

There is no `_shared/` folder in this checkout. Each function carries its own helpers (for example
the `corsHeaders` constant is repeated per function).

## The functions

| Folder | What it does | Notes |
|---|---|---|
| `calendar-feed/` | Private iCal calendar feed, read with `?token=<raw_token>` (T4-10). | Called from `src/actions/delivery/calendarFeed.ts` and the Settings calendar-feed control. |
| `morning-digest/` | Daily operational summary email to active staff, built from the `get_morning_digest` RPC (T5-04). | Scheduled for 05:30 NPT per its header; migration `0216` records the schedule and registers it with pg_cron when that extension is present. `verify_jwt = true` in `config.toml`. Client code: `src/lib/queries/morningDigest.ts`. |
| `pay-init/` | Online-payment link endpoint (T7-05, T7-06). | **On launch hold.** Only serves read-only `link_details` (via the `get_payment_link_details` RPC) and an empty provider list; any other action returns 503. Client code: `src/booking/pay/payApi.ts`. |
| `pay-verify/` | Online-payment verification callback. | **On hold.** Always returns 503 and records nothing. The file's comment says it stays held until a Fonepay merchant contract is independently verified. |
| `push-send/` | Web-push alerts for four events: late return, new online request, payment received, damage found (T5-09). | Dead endpoints are soft-deactivated. No direct caller was found under `src/` when this was written. |
| `rider-link/` | One-time, job-scoped delivery link for hired riders who have no login (T4-08). | Tokens are stored hashed. Client code: `src/lib/queries/riderLink.ts`. |
| `send-email/` | Transactional email through the configured provider; falls back to a mock send when no API key is set (T5-03). | `verify_jwt = true` in `config.toml`. `recipientPolicy.ts` holds the fail-closed recipient and sender-role rules. Callers include `src/lib/email/client.ts`. |

## Rules the function headers cite

- Law 6 (money blindness): `send-email`, `morning-digest`, `push-send` and `rider-link` say no money
  figures reach Warehouse, Technician, Driver or Client. The server builds the message, not the browser.
- `send-email` and `morning-digest` say email bodies are never logged and client emails are English only.
- `pay-init` says credentials are kept in edge-function secrets only (N-8, which applies repo-wide).

These come from the header comment of each `index.ts`; read the file before relying on them. The full
rules are in [`../../docs/PRODUCT_RULES.md`](../../docs/PRODUCT_RULES.md).
See also [`../README.md`](../README.md) and [`../../docs/runbooks/TRANSACTIONAL_EMAIL_SETUP.md`](../../docs/runbooks/TRANSACTIONAL_EMAIL_SETUP.md).
