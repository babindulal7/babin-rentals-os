# RC-20 Implementation Summary

- **Branch:** `integrate/release-rc-20261221`
- **Integrated `521131e60` (`a379822b`):**
  - `0319_client_message_events_hardening.sql`: removed base-table client branches so staff/client email matching cannot bypass authorization; gated `client_message_events_client_v` and `payment_reminders_client_v` on `auth_user_role() = 'Client'`.
  - `packEquipment.ts`, `readyForPickup.ts`, `createMaintenanceJob.ts`: refuse identifiers containing PostgREST filter syntax (`, ( ) * % " ' \`) instead of stripping them.
- **Production Dependency Remediation (`package-lock.json`):**
  - Ran `npm audit fix --omit=dev` (without `--force`), eliminating both **critical** (`cross-spawn`) and **high** (`react-router`) production advisories (`0` critical, `0` high remaining; `4` moderate build-time `glob`/`minimatch` via `vite-plugin-pwa` left untouched).
