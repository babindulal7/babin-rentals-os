# Resend setup receipt — 2026-12-09
Observed via connected provider APIs today. No production DNS edits, live sends, deployment, secret changes or upgrades performed.
- Existing Resend account: babinrentals.com verified for sending, receiving disabled. Root DKIM and return path verified. Existing staging-named key present; key permissions and installation not independently proven. No new key generated.
- Usage at inspection: 0/100 daily, 1/3000 monthly, 1/3 domains before creation. No paid upgrade needed for the requested additional domain under reported quota.
- Created mail.babinrentals.com (Tokyo region), sending enabled, receiving disabled, open/click tracking disabled; verification not started. Do not remove or replace root domain.
- Cloudflare connected account returned zero accessible zones, both filtered and unfiltered. Reconnect correct account with Zone Read and DNS Edit for babinrentals.com; do not add another zone or change nameservers.
- Supabase babin-staging healthy; list of deployed edge functions empty. No secure runtime secret write action available in connected Supabase tools.
- Read-only staging SQL verified all four internal mail RPCs (build_email_payload, record_email_send, process_due_payment_reminders, process_client_unsubscribe) deny anon/authenticated and allow service_role. This resolves the historical grant finding for these exact functions on staging only; it does not certify other privileges or production.
- No Resend webhooks currently registered. Do not register before verified endpoint, secret provisioning and staging acceptance.
- New pure mailDeliveryEvent.ts module and Vitest coverage committed for authenticated delivery event metadata normalization; not wired to a deployed endpoint; tests not executed. Preserve immutable email_log; durable event storage must be additive. Existing business mail handoff remains the scope.

## Exact DNS records from Resend (relative to babinrentals.com)
| Type | Name | Value | Priority |
|---|---|---|---|
| TXT | resend._domainkey.mail | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDRgf/dz863WbswgLqOO6IWNKj5E+98Jh55IGYpOfewt07ItCpOLmCJDCiFGORluRxZXKsQvLEUvcBvP71C2mlPTnO9pRYxq4JGloZiKSq289pR9TfEHeNOIYFPZ8TrzzSbRD6hA68KKhnHEa1h2VX0ovjeNLShsbRZQxlB25wriQIDAQAB | — |
| MX | send.mail | feedback-smtp.ap-northeast-1.amazonses.com | 10 |
| TXT | send.mail | v=spf1 include:amazonses.com ~all | — |
| CNAME | rsend.mail | send.forge.rmta.net | — |

TTL Auto; DNS only. Before any change fetch existing records at exact names, refuse conflicting MX/CNAME, merge compatible SPF mechanisms instead of duplicate SPF, preserve root MX and unrelated DNS. Re-fetch domain records from provider before applying. Verify domain only after DNS records exist. Receiving has separate MX requirements, not these return-path records. Enable receiving on isolated subdomain only after endpoint and retention/authorization review. Configure domain-scoped sending key directly into staging secret store, not chat or source. Separate restricted inbound credentials if available. Owner release and test-send gates remain. No automatic activation.
## Completion
Not measured; provider setup receipt and unexecuted unit-test source only.
## Remaining
DNS access, DNS verification, secure secret installation, signed webhook and durable queue/event implementation, UI integration, tests, independent review, staged acceptance.
