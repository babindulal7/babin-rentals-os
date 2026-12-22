# Acceptance plan, repaired (RC17-05, 22 Dec 2026)

This replaces the 30-step plan that the critic found unsafe (section 32 of the findings file). **Nothing in this plan has been run.** No step is complete until its evidence is recorded (rule 8). The eight pre-ticked boxes in `docs/live/SMOKE_TEST.md` stay unchecked until a run records them.

## Rules that apply to every step

1. **Target.** Confirm the review backend is staging `klhmsrunqrdxjudyhnkm` and not live `sxguwvgoserhdolewibb`, in the signed-in session, before any write.
2. **Authentication only through legitimate seats.** The owner signs each seat in the built-in pane. The tester types no password. Seat passwords that were pasted into chat must be rotated by the owner before any sign-in (N-8).
3. **No forged or anonymous identities.** Steps that forge a token or act as an anonymous identity are removed (see the removed list below). No "View as client" substitute is used under the Owner identity.
4. **Writes need a named synthetic target and an owner-approved amount for money.** Synthetic set: booking 6, booking 7, booking 99001, the AUDIT TEST booking, Synthetic QA Client 2212A, and the EMP-RC17-* and EMP-E2E-* seats. Creating new clients, bookings, invoices, scan rows or settings revisions is blocked, not run.
5. **Usability steps run on each role's own seat.** The owner may facilitate, but does not act as Warehouse, Technician or Driver.
6. **Money-blind roles are checked for money.** Each Warehouse, Technician, Driver and Client step records whether any amount appears on the screen, in a PDF, in a popover and in the network responses.
7. **Cloudflare Access is passed by the owner, not bypassed.** No step bypasses Access or weakens authentication.
8. **Evidence for every completed step:** the page text or a screenshot, the database row IDs and values read, the build commit (the deployed commit must be confirmed from the Cloudflare Pages record, since the UI shows only a constant `v3.0.0`), the timestamp, the seat used, and for device steps the device model and OS. A step with no evidence stays NOT RUN.
9. **Automated and manual are separate.** The gates (exact SHA) are inherited code evidence. Every row in this plan is manual browser or device acceptance.

## Access and device dependencies

- Owner session behind Cloudflare Access: needs the owner to sign in.
- Seats: Owner, Coordinator, Warehouse, Accounts and Manager are active. Admin, Technician, Driver and Client are **inactive** since 19 Dec. Reactivation is an owner action through the app (`set_staff_active`, which writes audit rows). The steps for an inactive seat stay BLOCKED until the owner reactivates it.
- Devices: T1-14 needs a phone and an iPad on 4G; T2-01 needs a real phone camera (see `T2-01_DEVICE_PROCEDURE.md`); T9-09 is a human usability round scheduled for 20 Jan 2027; the device day is 10 Jan 2027 per PLAN.

## Removed and held items

- **STAGING-PROBE-1**: Removed: forges a token or acts as an anonymous identity. Prohibited.
- **STAGING-PROBE-4**: Removed: forges a token or acts as an anonymous identity. Prohibited.
- **STAGING-PROBE-7**: Removed: forges a token or acts as an anonymous identity. Prohibited.
- **STAGING-PROBE-2**: Held: a payment write. Runs only when the owner names the actor, amount and target.
- **STAGING-PROBE-6**: Held: a payment write. Runs only when the owner names the actor, amount and target.

## The 30 steps

| # | Role | Seat state | Access dependency | Writes allowed | Evidence required | Status | Blocker |
|---|---|---|---|---|---|---|---|
| 1 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access only | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | NOT RUN | Owner Cloudflare Access |
| 2 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access only | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Commit unconfirmed: owner reads Cloudflare Pages record; Smoke check 1 PASS came from an unidentified build. Reset pre-ticked SMOKE_TEST.md lines 133-140 (#3) before counting. |
| 3 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Owner sign-in and seat sign-in |
| 4 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Owner sign-in and seat sign-in |
| 5 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| 6 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Owner sign-in and seat sign-in |
| 7 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Owner sign-in and seat sign-in |
| 8 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | BA-007 and FINAL-02 are not tests (not counted). BA-012 awaits owner ruling RC17-25. Usability cards need roles and device day (10 Jan 2027, PLAN). |
| 9 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | No PASS on review build: RC17-01 needs confirmed fix build (PR #679); RC17-08/12/17/17a/17b/18a/24 need fix commits not deployed; RC17-18 and RC17-20 are owner decisions. |
| 10 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | RC17-07 schema and deposit route held; RC17-09 root cause unproven; RC17-16 Download needs owner permission; RC17-27 migration unwritten; seat audit gap unruled. |
| 11 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. · STAGING-PROBE-2 removed; STAGING-PROBE-6 removed |
| 12 | Owner | Active (owner signs in: EMP-STG-OWNER-PERSONAL; identity to verify first) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| 13 | Coordinator | Active (EMP-RC17-COORD) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Owner sign-in and seat sign-in |
| 14 | Coordinator | Active (EMP-RC17-COORD) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Record each call separately: read_record_editor 403 (fix b08fc1d20 unverified) and read_quote_editor 400 (schema item held). Not two 400s. |
| 15 | Coordinator | Active (EMP-RC17-COORD) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Both create new client or booking rows outside the synthetic set; owner names targets. RC17-03 project types owner-held; RC17-02 clientUuid fix not on review build. |
| 16 | Coordinator | Active (EMP-RC17-COORD) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Fix commits not deployed (b8e04d76c, ea0daa8f7, b0ee73c43). RC17-14/22/26 owner decisions: observe only, no cancel write. |
| 17 | Coordinator | Active (EMP-RC17-COORD) | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Creation writes blocked (new booking or billing rows). OS-035: refusal is the expected result for non-Owner roles (PERMISSIONS 6.1). |
| 18 | Warehouse | Active (EMP-RC17-WH); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| 19 | Warehouse | Active (EMP-RC17-WH); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked: Warehouse seat not signed in in the browser (sec 23); owner signs in first. |
| 20 | Warehouse | Active (EMP-RC17-WH); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| 21 | Warehouse | Active (EMP-RC17-WH); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| 22 | Accounts | Active (EMP-RC17-ACC); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| 23 | Accounts | Active (EMP-RC17-ACC); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked: Accounts seat not signed in in the browser; owner signs in first. |
| 24 | Accounts | Active (EMP-RC17-ACC); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked. Payment and booking creations are outside the synthetic set. OS-035: refusal expected (PERMISSIONS 6.1). |
| 25 | Manager | Active (EMP-E2E-002); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked: E2E Manager UI never signed in (sec 26, 28); password not known to tester; owner signs the seat in. |
| 26 | Manager | Active (EMP-E2E-002); not yet signed in in the browser | Owner Cloudflare Access + seat sign-in | existing synthetic records only, named by the owner | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | Browser-blocked. STAGING-PROBE-3 needs a Branch B Manager seat not in the active list (owner decision). Other writes need owner-named synthetic targets. · STAGING-PROBE-4 removed |
| 27 | Admin | INACTIVE (deactivated 19 Dec) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| 28 | Technician | INACTIVE (deactivated 19 Dec) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| 29 | Driver | INACTIVE (deactivated 19 Dec) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| 30 | Client | INACTIVE (deactivated 19 Dec) | Owner Cloudflare Access + seat sign-in | none (read-only) | page text or screenshot, DB values, build SHA, timestamp, seat | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements · STAGING-PROBE-7 removed; STAGING-PROBE-1 removed |

## Criteria per step

- **#1 Owner:** `Smoke check 2`, `BA-010`, `S01`
- **#2 Owner:** `Smoke check 1`, `Smoke check 3`, `SMOKE_TEST.md#3`, `no ID (sec 1): review build identity`, `STAGING-PREREQ`, `RC-16-DEFECT-REGISTER.md#staging-access`, `RC-16-BROWSER-COVERAGE.md#1-2`
- **#3 Owner:** `SMOKE_TEST.md#1-2`, `SMOKE_TEST.md#5`, `SMOKE_TEST.md#7`, `SMOKE_TEST_PROTOCOL.md#1-2`, `O-1-O-3`, `O-6-O-7`, `R01`, `BA-006`, `M10`, `M05`, `RC-17.2`
- **#4 Owner:** `BA-001-BA-004`, `M01-M02`, `M06`, `M08-M09`, `M11`, `M01-DB`, `BA-008-BA-009`, `BA-014`, `T1-11 prompt gates`, `no ID (sec 25): evidence_references 400`, `521131e60`
- **#5 Owner:** `M03-M04`, `M07`, `M13`, `SMOKE_TEST.md#4`, `SMOKE_TEST.md#6`, `SMOKE_TEST_PROTOCOL.md#3-4`, `X-1`, `O-4-O-5`, `BA-005`, `BA-011`, `T2-01#What-offline`
- **#6 Owner:** `DEEPSEEK-OPENING-BALANCE-RECONCILIATION.md#1-6`, `GLM-CHECKPOINT-RECOVERY.md#7.1-7.2`, `GLM-CHECKPOINT-RECOVERY.md#7.4`, `GLM-CHECKPOINT-RECOVERY.md#7.6`, `GLM-CHECKPOINT-RECOVERY.md#4.6`, `FINAL-03`, `FINAL-04`, `FINAL-06`, `FINAL-07`, `FINAL-TRAIN-6`, `STAGING-APPROVAL`, `FB-BUG-1`
- **#7 Owner:** `FB-PRICING-1-2`, `RC-17.1`, `RC-17.4`, `T1-10#Done-when`, `T1-14 prompt screen check`, `T1-14 prompt gates`, `T2-01#What-texts`, `T2-01#DW6`, `T2-03#1`, `T2-12#1-2`, `T2-18#1`, `T2-18#5-6`
- **#8 Owner:** `BA-007`, `FINAL-02`, `BA-012`, `USABILITY_TESTS.md#1-9`, `ROLE_SMOKE_SHEET.md#how-to-fill-in`
- **#9 Owner:** `RC17-01`, `RC17-08`, `RC17-24`, `RC17-12`, `RC17-17`, `RC17-17a`, `RC17-17b`, `RC17-18a`, `RC17-18`, `RC17-20`
- **#10 Owner:** `RC17-07`, `RC17-09`, `RC17-16`, `RC17-27`, `no ID (sec 16): seat reactivation audit gap`
- **#11 Owner:** `RC17-10`, `RC17-11`, `RC17-23`, `FINAL-TRAIN-2`, `DS-D3`, `GLM-CHECKPOINT-RECOVERY.md#7.3`, `GLM-CHECKPOINT-RECOVERY.md#F04`, `T1-11#What`, `CARD_VERIFICATION_2026-12-12.md#T1-11`, `T2-01#DW5`
- **#12 Owner:** `T1-14#Phase1`, `T1-14#What`, `T1-14#Phase2`, `T1-14 prompt Done-when`, `CARD_VERIFICATION_2026-12-12.md#T1-14`, `T9-09#Done-when`, `T9-09#What`, `BABIN_ACTIONS.md#T9-09-round1`, `CARD_VERIFICATION_2026-12-12.md#T9-09`, `USABILITY_TESTS.md#10-11`, `U1-U12`, `T2-11#1-2`
- **#13 Coordinator:** `C-1`, `C-3-C-6`, `R05`, `BA-006`, `M01-M02`, `M06`, `M08-M09`, `M11`, `SMOKE_TEST.md#8-13`, `SMOKE_TEST_PROTOCOL.md#5-7`, `T1-11 prompt screen check`, `T1-11#Done-when`
- **#14 Coordinator:** `BA-013`, `no ID (sec 25): read_record_editor 403`, `no ID (sec 25): read_quote_editor 400`
- **#15 Coordinator:** `RC17-02`, `RC17-03`
- **#16 Coordinator:** `RC17-13`, `RC17-19`, `no ID (sec 24): Today Late Returns contradiction`, `RC17-14`, `RC17-22`, `RC17-26`
- **#17 Coordinator:** `C-2`, `SMOKE_TEST_PROTOCOL.md#8`, `OS-035`, `M03-M04`, `M07`, `M13`, `FINAL-TRAIN-1`
- **#18 Warehouse:** `W-1`, `W-2`, `W-4`, `W-5`, `R04`, `BA-006`, `SMOKE_TEST.md#14-15`, `SMOKE_TEST.md#17-18`, `FINAL-TRAIN-4`, `T2-12#3`, `T2-01#DW4`, `STAGING-PROBE-5`
- **#19 Warehouse:** `M01-M02`, `M06`, `M08-M09`, `M11`, `M01-DB`, `T2-18#8`, `SMOKE_TEST_PROTOCOL.md#9-10`
- **#20 Warehouse:** `SMOKE_TEST.md#19`, `W-3`, `T2-01#DW1-DW2`, `T2-01#What-capture`, `U2`, `U5`, `T2-16#1`, `T2-18#2-4`, `M12`, `FINAL-TRAIN-3`, `T2-02#2`, `T4-08#1`
- **#21 Warehouse:** `SMOKE_TEST.md#16`, `SMOKE_TEST_PROTOCOL.md#11`, `M03-M04`, `M07`, `M13`, `RC17-04`, `RC17-05`, `RC17-06`, `RC17-21`, `RC17-28`, `RC17-29`, `OS-BUG-01`
- **#22 Accounts:** `AC-1-AC-5`, `R06`, `BA-006`, `SMOKE_TEST.md#20-25`, `SMOKE_TEST_PROTOCOL.md#12-13`, `M05`, `DEEPSEEK-OPENING-BALANCE-RECONCILIATION.md#6`, `GLM-CHECKPOINT-RECOVERY.md#7.5`, `RC17-15`, `RC17-18b`, `RC17-25`
- **#23 Accounts:** `M01-M02`, `M06`, `M08-M09`, `M11`, `M01-DB`
- **#24 Accounts:** `FINAL-TRAIN-5`, `M03-M04`, `M07`, `M13`, `OS-035`
- **#25 Manager:** `M-1-M-3`, `R03`, `BA-006`, `M10`, `RC-17.2`, `M01-M02`, `M06`, `M08-M09`, `M11`, `M01-DB`
- **#26 Manager:** `M-4`, `FB-BUG-2`, `STAGING-PROBE-3`, `M03-M04`, `M07`, `M13`, `OS-035`
- **#27 Admin:** `A-1-A-4`, `R02`, `BA-006`, `RC-17.2`, `FINAL-TRAIN-5`
- **#28 Technician:** `T-1-T-3`, `R08`, `BA-006`, `FINAL-TRAIN-4`, `T2-06#1`, `T-2`
- **#29 Driver:** `D-1-D-3`, `R09`, `BA-006`, `FINAL-TRAIN-4`, `T4-03#1`
- **#30 Client:** `P-1`, `P-2`, `P-3`, `R07`, `BA-006`, `T1-06#Done-when`, `T2-01#DW3`, `ROLE_SMOKE_SHEET.md#sign-off`
