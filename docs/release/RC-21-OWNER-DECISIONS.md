# RC-21 Owner Decisions

| ID | Classification | Summary |
|---|---|---|
| `O-69` | **Already approved & implemented** | `0319` client-only views (`a379822b`) |
| `OS-035` / `R-1220.5` | **Approved & enforced locally (`764d26300`)** | Owner-only fallback for unconfigured deposit release, payment reversals, and online refunds (migration `0330` written & verified locally; not applied to staging/live per N-5) |
| `O-78` (SEC-P1) | **Answered (`c35071944`)** | **(b)** Lower + upper case, digits, and symbols (12-char min; config/enforcement follow-up open) |
| `O-79` (SEC-P2) | **Answered (`c35071944`)** | **(a)** Unsubscribe link points to `/unsubscribe`, calling `client-unsubscribe` (link producer migration follow-up open) |
| `O-80` (SEC-P3) | **Answered (`c35071944`)** | **(a)** Keep direct `credit_notes` INSERT until an issue-credit-note RPC exists (already preserved in `0329`) |
| `O-81` (SEC-P4) | **Answered (`c35071944`)** | **(a)** Remove `?token=` query-string acceptance from `rider-link` (code follow-up open) |
