# Coverage register: acceptance criteria named in the 30-step plan (22 Dec 2026)

Status key: **PASS** (none yet: no acceptance pass is recorded on the registered candidate) · **FAIL** (observed on the review build) · **BLOCKED** (needs an owner action or a decision) · **NOT RUN** · **N/A** (with the reason).

**Scope and honesty.** This register lists the criteria IDs that the 30-step plan names (`rc17-plan-latest.json`). Ranges such as `M01-M13` are kept as written, because their individual lines are not in one file. The earlier inventory count of 252 (86 T1-11, 18 T9-09, 8 T1-14, 9 T2-01, 131 other) is NOT reproduced here, and this register must not be quoted as the 252. Expanding the ranges to single lines is a separate step.

Automated gate results (exact SHA) are inherited evidence for the code, not acceptance. They do not turn any row into PASS.

**Totals over 201 IDs:** PASS 0 · FAIL 18 · BLOCKED 166 · NOT RUN 15 · N/A 2

| Criterion ID | Plan step(s) | Status | Justification / blocker |
|---|---|---|---|
| `Smoke check 2` | #1 Owner | NOT RUN | Anonymous or build-identity check. Needs the owner to pass Cloudflare Access first. |
| `BA-010` | #1 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `S01` | #1 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `Smoke check 1` | #2 Owner | NOT RUN | Anonymous or build-identity check. Needs the owner to pass Cloudflare Access first. |
| `Smoke check 3` | #2 Owner | NOT RUN | Anonymous or build-identity check. Needs the owner to pass Cloudflare Access first. |
| `SMOKE_TEST.md#3` | #2 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `no ID (sec 1): review build identity` | #2 Owner | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `STAGING-PREREQ` | #2 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `RC-16-DEFECT-REGISTER.md#staging-access` | #2 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `RC-16-BROWSER-COVERAGE.md#1-2` | #2 Owner | NOT RUN | Anonymous check; needs the owner to pass Cloudflare Access first. |
| `SMOKE_TEST.md#1-2` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `SMOKE_TEST.md#5` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `SMOKE_TEST.md#7` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `SMOKE_TEST_PROTOCOL.md#1-2` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `O-1-O-3` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `O-6-O-7` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `R01` | #3 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-006` | #3 Owner, #13 Coordinator, #18 Warehouse, #22 Accounts, #25 Manager, #27 Admin, #28 Technician, #29 Driver, #30 Client | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M10` | #3 Owner, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M05` | #3 Owner, #22 Accounts | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `RC-17.2` | #3 Owner, #25 Manager, #27 Admin | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-001-BA-004` | #4 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M01-M02` | #4 Owner, #13 Coordinator, #19 Warehouse, #23 Accounts, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M06` | #4 Owner, #13 Coordinator, #19 Warehouse, #23 Accounts, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M08-M09` | #4 Owner, #13 Coordinator, #19 Warehouse, #23 Accounts, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M11` | #4 Owner, #13 Coordinator, #19 Warehouse, #23 Accounts, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M01-DB` | #4 Owner, #19 Warehouse, #23 Accounts, #25 Manager | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-008-BA-009` | #4 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-014` | #4 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-11 prompt gates` | #4 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `no ID (sec 25): evidence_references 400` | #4 Owner | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `521131e60` | #4 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `M03-M04` | #5 Owner, #17 Coordinator, #21 Warehouse, #24 Accounts, #26 Manager | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `M07` | #5 Owner, #17 Coordinator, #21 Warehouse, #24 Accounts, #26 Manager | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `M13` | #5 Owner, #17 Coordinator, #21 Warehouse, #24 Accounts, #26 Manager | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `SMOKE_TEST.md#4` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `SMOKE_TEST.md#6` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `SMOKE_TEST_PROTOCOL.md#3-4` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `X-1` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `O-4-O-5` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `BA-005` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `BA-011` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `T2-01#What-offline` | #5 Owner | BLOCKED | Creates booking, billing and preparation rows outside the synthetic set; edit existing synthetic records only; owner names targets. |
| `DEEPSEEK-OPENING-BALANCE-RECONCILIATION.md#1-6` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `GLM-CHECKPOINT-RECOVERY.md#7.1-7.2` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `GLM-CHECKPOINT-RECOVERY.md#7.4` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `GLM-CHECKPOINT-RECOVERY.md#7.6` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `GLM-CHECKPOINT-RECOVERY.md#4.6` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FINAL-03` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FINAL-04` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FINAL-06` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FINAL-07` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FINAL-TRAIN-6` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `STAGING-APPROVAL` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FB-BUG-1` | #6 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `FB-PRICING-1-2` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `RC-17.1` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `RC-17.4` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-10#Done-when` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-14 prompt screen check` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-14 prompt gates` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-01#What-texts` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-01#DW6` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-03#1` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-12#1-2` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-18#1` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T2-18#5-6` | #7 Owner | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-007` | #8 Owner | N/A | Not a test: the journey list is unnamed (acceptance-doc critic, section 31). Name ten journeys before counting it. |
| `FINAL-02` | #8 Owner | N/A | Not a test: screenshots are pending (section 31). Counted when the screenshots exist. |
| `BA-012` | #8 Owner | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `USABILITY_TESTS.md#1-9` | #8 Owner | BLOCKED | BA-007 and FINAL-02 are not tests (not counted). BA-012 awaits owner ruling RC17-25. Usability cards need roles and device day (10 Jan 2027, PLAN). |
| `ROLE_SMOKE_SHEET.md#how-to-fill-in` | #8 Owner | BLOCKED | BA-007 and FINAL-02 are not tests (not counted). BA-012 awaits owner ruling RC17-25. Usability cards need roles and device day (10 Jan 2027, PLAN). |
| `RC17-01` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-08` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-24` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-12` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-17` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-17a` | #9 Owner | BLOCKED | No PASS on review build: RC17-01 needs confirmed fix build (PR #679); RC17-08/12/17/17a/17b/18a/24 need fix commits not deployed; RC17-18 and RC17-20 are owner decisions. |
| `RC17-17b` | #9 Owner | BLOCKED | No PASS on review build: RC17-01 needs confirmed fix build (PR #679); RC17-08/12/17/17a/17b/18a/24 need fix commits not deployed; RC17-18 and RC17-20 are owner decisions. |
| `RC17-18a` | #9 Owner | BLOCKED | No PASS on review build: RC17-01 needs confirmed fix build (PR #679); RC17-08/12/17/17a/17b/18a/24 need fix commits not deployed; RC17-18 and RC17-20 are owner decisions. |
| `RC17-18` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-20` | #9 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-07` | #10 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-09` | #10 Owner | BLOCKED | RC17-07 schema and deposit route held; RC17-09 root cause unproven; RC17-16 Download needs owner permission; RC17-27 migration unwritten; seat audit gap unruled. |
| `RC17-16` | #10 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-27` | #10 Owner | BLOCKED | RC17-07 schema and deposit route held; RC17-09 root cause unproven; RC17-16 Download needs owner permission; RC17-27 migration unwritten; seat audit gap unruled. |
| `no ID (sec 16): seat reactivation audit gap` | #10 Owner | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `RC17-10` | #11 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-11` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `RC17-23` | #11 Owner | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `STAGING-PROBE-2` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `STAGING-PROBE-6` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `FINAL-TRAIN-2` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `DS-D3` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `GLM-CHECKPOINT-RECOVERY.md#7.3` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `GLM-CHECKPOINT-RECOVERY.md#F04` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `T1-11#What` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `CARD_VERIFICATION_2026-12-12.md#T1-11` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `T2-01#DW5` | #11 Owner | BLOCKED | Settings revision checks need an unwritten migration (N-5); other writes have no named synthetic target; STAGING-PROBE-2/6 have no role; owner must name targets. |
| `T1-14#Phase1` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T1-14#What` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T1-14#Phase2` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T1-14 prompt Done-when` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `CARD_VERIFICATION_2026-12-12.md#T1-14` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T9-09#Done-when` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T9-09#What` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `BABIN_ACTIONS.md#T9-09-round1` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `CARD_VERIFICATION_2026-12-12.md#T9-09` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `USABILITY_TESTS.md#10-11` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `U1-U12` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `T2-11#1-2` | #12 Owner | BLOCKED | Device-only, and usability round not run: device day 10 Jan 2027 per PLAN; participants not scheduled; 4G load timing not measured. |
| `C-1` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `C-3-C-6` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `R05` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `SMOKE_TEST.md#8-13` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `SMOKE_TEST_PROTOCOL.md#5-7` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-11 prompt screen check` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `T1-11#Done-when` | #13 Coordinator | BLOCKED | Owner Cloudflare Access sign-in and the seat sign-in in the pane are required. Not run. |
| `BA-013` | #14 Coordinator | BLOCKED | Record each call separately: read_record_editor 403 (fix b08fc1d20 unverified) and read_quote_editor 400 (schema item held). Not two 400s. |
| `no ID (sec 25): read_record_editor 403` | #14 Coordinator | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `no ID (sec 25): read_quote_editor 400` | #14 Coordinator | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `RC17-02` | #15 Coordinator | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-03` | #15 Coordinator | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-13` | #16 Coordinator | BLOCKED | Fix commits not deployed (b8e04d76c, ea0daa8f7, b0ee73c43). RC17-14/22/26 owner decisions: observe only, no cancel write. |
| `RC17-19` | #16 Coordinator | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `no ID (sec 24): Today Late Returns contradiction` | #16 Coordinator | NOT RUN | Observation from an earlier pass, not part of the plan steps. Re-run in its step. |
| `RC17-14` | #16 Coordinator | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `RC17-22` | #16 Coordinator | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `RC17-26` | #16 Coordinator | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `C-2` | #17 Coordinator | BLOCKED | Creation writes blocked (new booking or billing rows). OS-035: refusal is the expected result for non-Owner roles (PERMISSIONS 6.1). |
| `SMOKE_TEST_PROTOCOL.md#8` | #17 Coordinator | BLOCKED | Creation writes blocked (new booking or billing rows). OS-035: refusal is the expected result for non-Owner roles (PERMISSIONS 6.1). |
| `OS-035` | #17 Coordinator, #24 Accounts, #26 Manager | BLOCKED | Creation writes blocked (new booking or billing rows). OS-035: refusal is the expected result for non-Owner roles (PERMISSIONS 6.1). |
| `FINAL-TRAIN-1` | #17 Coordinator | BLOCKED | Creation writes blocked (new booking or billing rows). OS-035: refusal is the expected result for non-Owner roles (PERMISSIONS 6.1). |
| `W-1` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `W-2` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `W-4` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `W-5` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `R04` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `SMOKE_TEST.md#14-15` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `SMOKE_TEST.md#17-18` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `FINAL-TRAIN-4` | #18 Warehouse, #28 Technician, #29 Driver | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `T2-12#3` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `T2-01#DW4` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `STAGING-PROBE-5` | #18 Warehouse | BLOCKED | Browser-blocked: RC-17 Warehouse UI never signed in (sec 23). Owner signs the seat in the pane; tester types no password. |
| `T2-18#8` | #19 Warehouse | BLOCKED | Browser-blocked: Warehouse seat not signed in in the browser (sec 23); owner signs in first. |
| `SMOKE_TEST_PROTOCOL.md#9-10` | #19 Warehouse | BLOCKED | Browser-blocked: Warehouse seat not signed in in the browser (sec 23); owner signs in first. |
| `SMOKE_TEST.md#19` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `W-3` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T2-01#DW1-DW2` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T2-01#What-capture` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `U2` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `U5` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T2-16#1` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T2-18#2-4` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `M12` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `FINAL-TRAIN-3` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T2-02#2` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `T4-08#1` | #20 Warehouse | BLOCKED | Device-only, and seat browser-blocked. Floor device day not scheduled; rider link (T4-08) needs a device too. |
| `SMOKE_TEST.md#16` | #21 Warehouse | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| `SMOKE_TEST_PROTOCOL.md#11` | #21 Warehouse | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| `RC17-04` | #21 Warehouse | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| `RC17-05` | #21 Warehouse | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-06` | #21 Warehouse | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| `RC17-21` | #21 Warehouse | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-28` | #21 Warehouse | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `RC17-29` | #21 Warehouse | FAIL | Observed FAIL on the review build on 22 Dec (old deployed build). The candidate fix is not re-run on a deployed build. |
| `OS-BUG-01` | #21 Warehouse | BLOCKED | Browser-blocked. RC17-05 scan rows need owner ruling on creator; RC17-06 and OS-BUG-01 need ruling on booking 99001; RC17-21, 28, 29 fix commits not deployed. |
| `AC-1-AC-5` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `R06` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `SMOKE_TEST.md#20-25` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `SMOKE_TEST_PROTOCOL.md#12-13` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `DEEPSEEK-OPENING-BALANCE-RECONCILIATION.md#6` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `GLM-CHECKPOINT-RECOVERY.md#7.5` | #22 Accounts | BLOCKED | Browser-blocked: RC-17 Accounts UI never signed in (sec 23, 26). RC17-15, RC17-18b, RC17-25 are owner decisions: observe only. |
| `RC17-15` | #22 Accounts | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `RC17-18b` | #22 Accounts | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `RC17-25` | #22 Accounts | BLOCKED | Owner decision needed before this can be run or scored. Observation only. |
| `FINAL-TRAIN-5` | #24 Accounts, #27 Admin | BLOCKED | Browser-blocked. Payment and booking creations are outside the synthetic set. OS-035: refusal expected (PERMISSIONS 6.1). |
| `M-1-M-3` | #25 Manager | BLOCKED | Browser-blocked: E2E Manager UI never signed in (sec 26, 28); password not known to tester; owner signs the seat in. |
| `R03` | #25 Manager | BLOCKED | Browser-blocked: E2E Manager UI never signed in (sec 26, 28); password not known to tester; owner signs the seat in. |
| `M-4` | #26 Manager | BLOCKED | Browser-blocked. STAGING-PROBE-3 needs a Branch B Manager seat not in the active list (owner decision). Other writes need owner-named synthetic targets. |
| `FB-BUG-2` | #26 Manager | BLOCKED | Browser-blocked. STAGING-PROBE-3 needs a Branch B Manager seat not in the active list (owner decision). Other writes need owner-named synthetic targets. |
| `STAGING-PROBE-3` | #26 Manager | BLOCKED | Browser-blocked. STAGING-PROBE-3 needs a Branch B Manager seat not in the active list (owner decision). Other writes need owner-named synthetic targets. |
| `STAGING-PROBE-4` | #26 Manager | BLOCKED | Browser-blocked. STAGING-PROBE-3 needs a Branch B Manager seat not in the active list (owner decision). Other writes need owner-named synthetic targets. |
| `A-1-A-4` | #27 Admin | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `R02` | #27 Admin | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T-1-T-3` | #28 Technician | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `R08` | #28 Technician | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T2-06#1` | #28 Technician | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T-2` | #28 Technician | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `D-1-D-3` | #29 Driver | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `R09` | #29 Driver | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T4-03#1` | #29 Driver | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `P-1` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `P-2` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `P-3` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `R07` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `STAGING-PROBE-7` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `STAGING-PROBE-1` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T1-06#Done-when` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `T2-01#DW3` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
| `ROLE_SMOKE_SHEET.md#sign-off` | #30 Client | BLOCKED | no active seat; owner decision needed to reactivate or approve replacements |
