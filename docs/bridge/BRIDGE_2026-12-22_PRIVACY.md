# BR-06 — Sharing and privacy check — 22 December 2026

**Method.** Read-only, with the Google Drive connector (`get_file_permissions`, `get_file_metadata`, `search_files`) at **22 Dec 2026 ~05:10 NPT**. No sharing setting was changed. No file content with client details is reproduced here.

## Files checked

| File | Kind | Permissions found | Link sharing | Finding |
|---|---|---|---|---|
| Babin Rentals — Booqable ChatGPT Bridge | Google Sheet (holds a `Customers_Secure` tab) | 1: the owner | Off (visibility PRIVATE) | Restricted. OK. |
| Babin Rentals Office Report | Google Sheet | 1: the owner | Off | Restricted. OK. |
| Five bridge backup / staging copies | Google Sheets | 1 each: the owner | Off | Restricted. OK. The synthetic staging copy holds no real client data by its own description. |
| "Babin Rentals OS standalone.html" (created 2026-07-18) | HTML file | Link-shared (anyone with the link, unlisted) | **On** | **Owner to review.** Contents were not opened in this audit, so whether it carries client data is **UNVERIFIED**. |

Folder-level sharing: these files are in My Drive, not a shared drive; each file reported only the owner's permission, so no folder grant reaches them.

## Findings

- **P-1 (was F-06): the "public link" flag is stale.** `CRM_Data_Quality` in the office report still lists `bridge_customers_secure_public_link` as open ("bridge is anyone-with-link readable"). Drive now shows the bridge workbook as owner-only and private. Either the link was closed after the flag was written, or the flag tests something else. **Status: CONTRADICTED by Drive; the flag should be re-run or cleared by the bridge maintainer.** O-94 may now be moot; Babin to confirm.
- **P-2: one link-shared HTML file.** "Babin Rentals OS standalone.html" can be opened by anyone with its link. It is probably a prototype of the app, but this audit did not read it. **Recommendation:** Babin opens it once; if it holds any real client name, phone or amount, turn link sharing off in Drive (Share → General access → Restricted). No change was made by an agent.
- **No unauthorised external access found** on the bridge, office or backup files: no other user, group, domain or "anyone" permission.
- **Recommendation for the trial period:** keep every bridge, office and backup file Restricted; share a read-only copy with staff only by named account, never by link; keep the `Customers_Secure` tab in the bridge workbook only.

## Not checked

- Apps Script project sharing (the script is bound to the workbook and inherits its access; not listed by Drive).
- Who has opened the files (Drive activity is not available to this connector).
- Email forwards or downloaded copies outside Drive.

## O-94 — approved 22 Dec: restrict link sharing, keep staff access

This session's Drive connector can read sharing settings but must not change them without an agent tool that does exactly that, so the change is yours. Current state (read 22 Dec, ~05:10 NPT):

| File | Link | Sharing now | Action |
|---|---|---|---|
| Booqable bridge workbook | https://docs.google.com/spreadsheets/d/1nnD2Xw4gbMAo_mBJBaglCNfAGp_tmIp2Gjeiv899p68 | Restricted, owner only | None needed. Add staff by named account only. |
| Office report workbook | https://docs.google.com/spreadsheets/d/15ykyX0tSocgBwxE0UTrBhSrOPy-UHgIH6XSa5YdBnOo | Restricted, owner only | None needed. |
| Babin Rentals OS standalone.html | https://drive.google.com/file/d/1SI1F3B3ye0pSI9CR5wP8xge-6JC98lWd/view | **Anyone with the link** | **Set to Restricted.** |

**Steps (each file, about 30 seconds):**
1. Open the link and click **Share** (top right).
2. Under **General access**, change "Anyone with the link" to **Restricted**.
3. Under **People with access**, add each staff member by their Google account, as **Viewer** (or **Editor** only for whoever maintains the bridge). Untick "Notify people" if you don't want an email sent.
4. Click **Done**.

Staff who were using the old link lose access at step 2 until step 3 adds them by name. Afterwards, the `bridge_customers_secure_public_link` flag in the office report's `CRM_Data_Quality` tab should be re-run so it stops reporting an open link (P-1).
