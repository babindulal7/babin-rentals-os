# Windows disposable rehearsal — review and activation contract

Status: draft only. No stack start, hosted database access, or deployment authorized by this document.

Base: release integration commit a71cba1535c44e13b42b6b45b6988b1097008dbb. Readiness evidence: GitHub run 48410213900, job 148947607160, passed. The previous Windows check was read-only and does not establish disposable ownership or end-to-end compatibility.

The accompanying .workflow.yml is intentionally outside .github/workflows and has a hard-disabled rehearsal job. It is not an executable GitHub workflow. Do not activate by removing the condition alone.

## Independent reviewer gate
- Verify the exact reviewed release SHA, private repository, runner BABIN-WIN-01, Windows X64, local Docker Desktop Linux pipe and absence of hosted environment overrides. Checkout with no persisted credentials; use no deployment or hosted secrets.
- Carry over the reviewed preflight guards and verify effective configuration, including all enabled service ports, local-only endpoints, synthetic fixtures, disabled remote providers and external notification delivery. Inspect tracked local seed content and reject unexpected host references; presence checks alone are not sufficient.
- Confirm exclusive runner/host ownership for the duration, including protection against other local processes or workflows. Snapshot all container, volume and network IDs/names/labels; reject any existing project/Supabase resources. Recheck immediately before any write. A workflow concurrency group does not by itself establish host exclusivity.
- Confirm free space on C: and D:; draft thresholds 10 GiB and 20 GiB respectively are conservative review thresholds, not vendor requirements. Confirm Docker data VHDX is actually on D:. The reported C: space (~4.7 GiB) does not meet the draft gate.
- Install exact lockfile dependencies with scripts disabled where compatible, verify repo-local Supabase CLI 2.114.0 and use its direct Windows binary or proven equivalent. Never install a global CLI or use an unpinned download.
- Prove the bootstrap on an isolated disposable target, including historical defaults only inside the newly created canonical DB container. Pin its full ID and the approved endpoint. Use existing migration guard and local-only API guard tests. No hosted migration, linked project, db push, or credentials.
- Start the stack only after independent approval and a separate explicit owner authorization. Require precise cleanup ownership proof: record newly created project resource IDs and labels, use only project-specific stop without backup after revalidating target, and verify snapshot equality afterward. If ownership is uncertain, stop and report; do not delete unknown resources, prune, kill processes, or alter existing Docker settings. Cleanup must run on failure and cancellation where safe, with an explicit residual-resource report.
- Execute the repository local migration script with --include-held-back, capture filenames/counts and fail at the first error. Revoke historical default grants after apply and verify the explicit anonymous-view allowlist.
- Test money-blind role boundaries, cancellation branch scoping and all three cancelled-booking guards, partner-stock read projection and cost masking, reminder RPC permissions and absence of false email sends, sign-in immutability and payment issuance hold.
- Run local disposable Playwright auth and role acceptance using synthetic records only; verify Windows process lifecycle and cleanup independently. No external emails, real payments, customer data, production/staging database changes or deployment.
- Store sanitized receipts with exact commit SHA and command outcomes; never log credentials, local session tokens, real records or full environment dumps.

## Activation order
1. Review the inert template and implement the exclusive ownership, bootstrap, cleanup and acceptance steps in a separate reviewed change.
2. Test failure paths offline; independently review the exact executable workflow and agree disk thresholds.
3. Obtain owner authorization for a disposable local stack start; promote reviewed workflow to the active directory only as approved. No merge or dispatch during the draft phase.
4. Run on BABIN-WIN-01 only; report actual pass/fail, including cleanup verification.
5. Separately approve any hosted staging migration or updated preview; neither is covered here.

## Draft implementation progress (December 10)
- `scripts/windows-disposable-host-lock.mjs`: atomic cooperative file lease, no stale-lock takeover, release verifies ownership. A reviewer must provision a protected host-wide path and demonstrate all relevant workflows cooperate; non-cooperating host processes are not excluded.
- `scripts/windows-disposable-orchestration.mjs`: dependency-injected lifecycle controller; preflight and baseline recheck before start, independently sourced creation receipts and local status before exercise, exact identity recheck before each cleanup, baseline restoration and lock quarantine on cleanup failure.
- Offline test suites cover lock contention, stale locks, success, denied preflight, partial start, resource drift, failed cleanup and missing adapters. No live adapter or CLI entry point is provided yet.
- The existing `run-disposable-playwright.mjs` explicitly requires GitHub-hosted Linux. Do not relax its guard merely to make Windows pass. A reviewed Windows-specific bootstrap is required.
- Actual Docker snapshot/creation-evidence/remove adapters, pinned CLI startup with local-only effective config and exclusive host enforcement remain blocking. A name diff is not creation evidence; Docker volume identity is especially ambiguous. Do not implement generic prune or unconditional project stop. The inactive workflow continues to hard-disable execution.

## Volume and live integration decision — review required
The 78 offline tests passed on BABIN-WIN-01 (run 48538425966, job 149124043405). They do not certify real Docker cleanup or browser acceptance. The Windows fixture adapter reuses the extracted fixture function while preserving the hosted Linux entry guard; this refactor has syntax and mock coverage but not real fixture execution on either platform.

New live readiness lane reads free space, port state and two actual Docker resource inventories. It does not create resources or prove exclusive access. It must never be treated as a stack-start approval.

Keep automatic named-volume deletion disabled. Supabase CLI-created volumes do not currently have a verified per-run immutable identity. Neither a name, project label, creation timestamp, snapshot fingerprint nor event match establishes sufficient ownership. Choose one of the following only after independent review:
1. Prefer a dedicated disposable engine/isolated storage boundary with independently demonstrated exclusive access and a fully reviewed destruction lifecycle. Do not change the current Docker context, engine, or storage settings to achieve this without owner authorization.
2. If the existing engine must be used, obtain a separate owner-approved supervised cleanup procedure that proves the exact run owns the volume, verifies no existing data or attachments, and leaves residual resources quarantined when proof is incomplete. Do not authorize automatic volume deletion or bypass the existing cleanupReady gate.

Current CLI event capture explicitly reports streamContinuous=false because subscription readiness has not been independently proven. Host exclusivity and volume ownership remain activation blockers. Do not turn these flags true on the basis of CI passing. The legacy project-wide stop instruction in the earlier section is not approved for this shared engine; use exact-ID removal only for independently receipted containers/networks after review.

Next review deliverable: real read-only inventory receipt, reviewed effective local configuration (including disabling outbound providers and verifying seed source), storage-isolation decision, and an independent review of all adapters. No stack startup until those requirements are satisfied.

## Completion boundary and acceptance matrix (December 10)
Verified Windows offline run 48551955542 / job 149172382548: 87 tests passed, 0 failures/skips, exact 280 tracked SQL migration identities matched. These are mock safety contracts and tracked-inventory checks, not executed PostgreSQL migrations. The subsequent manifest enhancement also checks working-tree filenames and content; its CI receipt is pending.

Reuse existing behavior harnesses, rather than inventing duplicate tests:
- Nine-role isolation, money masking, cross-client refusal and write refusal: scripts/test-role-permissions-isolated.mjs, fresh PGlite.
- Physical serial double-booking and rescheduling: scripts/test-reschedule-double-booking.mjs, fresh PGlite. This is not a two-session PostgreSQL race.
- Financial ledger, discounts, VAT, invoice totals and cancellation settlement preservation: scripts/test-booking-financial-integrity.mjs, fresh PGlite.
- Actual two-connection cancellation/pickup races: scripts/test-cancellation-two-session.mjs, separate Windows entry now requires actual Windows runner identity, local URL and reviewed owned-stack callback; original Linux entry guard remains. Real execution still pending.
- Actual Auth/PostgREST money visibility: shared disposable fixture now checks the same synthetic invoice/payment with Owner positive controls and Warehouse empty-or-denied responses. Actual execution pending; this is not proof for every role.
- Catalogue checks: exact anon view allowlist, seven RPC ACLs, four active lifecycle/audit triggers, partner projection ACL. Real execution pending.
- Actual browser acceptance: existing desktop/iPad/mobile Playwright specs, local app port 4179. Separate four-size responsiveness acceptance remains required.

New Mac workflow runs existing PGlite behavior harnesses in CI only, no Docker, no hosted database. Windows remains the only approved live disposable acceptance host. Do not infer independent review from author review or CI.

Open holds: Docker Linux engine recovery, effective local-only config and seed/outbound verification, host exclusivity, event subscription readiness, native adapter integration, safe volume isolation/cleanup, independent review, explicit owner start approval. No stack start may occur while any hold remains. All review-only modules must stay inert until then. Port 5173 is outside this lane; leave its process running.

## Verified offline results and local-config review
- Windows 48554036562 / 149178929421: PASS 87/87; tracked and working-file manifest 280/280 including 0062.
- Mac 48553957863 / 149178043113: PASS all three PGlite suites. Nine-role harness 17/17; reschedule and double-booking invariant suite passed; financial integrity suite passed. This is not native PostgreSQL concurrency or authenticated browser acceptance.
- Port scope correction verified by live diagnostic 48545149929 / 149147203517: all required ports free, C: 17.41 GiB and D: 120.03 GiB. Docker engine returned "Docker Desktop is unable to start"; read-only recheck requested after recovery. No intervention on port 5173.

### Effective config and seed privacy review — HOLD
The committed supabase/config.toml (blob c32d9339506f33882ec4a7debc688a644c22edfd) is a developer configuration, not an approved disposable profile:
- db.migrations.enabled=false is correct for the repository's legacy migration ordering. Keep the reviewed 280-file migration sequence, including 0062. Do not reset or replay a partially migrated persistent target.
- db.seed.enabled=true references ./seed.sql, which is absent from the reviewed Git tree. The checked-in 0012 and 0047 SQL migrations already seed reference records. Any disposable configuration must explicitly reconcile the separate seed path before startup.
- edge_runtime.enabled=true and send-email, morning-digest and push-send are configured; studio and experimental S3-related settings reference environment values. Prepare a reviewed local-only effective configuration, disable unnecessary external-function execution, exclude real provider credentials and independently prove outbound delivery cannot occur. A disabled edge runtime by itself does not establish egress isolation.
- Seed source inspection: 0012 and generated 0047 contain email-form strings outside reserved example/test domains. This is not proof they represent real customers, but their synthetic status is not established by the file names or headers. Do not reproduce their contents in logs, connect them to providers or expose the rehearsal externally. Independent privacy review must verify seed origin, contact fields, identifiers and any real records; if necessary create a separately reviewed synthetic variant with explicit provenance and re-pin its manifest. No silent edits to reviewed SQL.
- Do not use hosted database credentials, production/staging snapshots, real mail/SMS/payment providers or copied customer records in this lane. Until storage isolation, effective configuration and seed review pass, no local stack startup is authorized.

## Review of windows-disposable-config.review.toml (10 Dec 2026)

Commit `7bf634b0` adds a 424-line inert draft derived from the committed config blob quoted above. A line-by-line comparison against `supabase/config.toml` shows the draft only turns things off. It does not widen any access:

| Setting | Committed config | Review draft | Effect |
| --- | --- | --- | --- |
| `db.seed.enabled` / `sql_paths` | `true` / `["./seed.sql"]` | `false` / `[]` | Removes the missing seed file. The draft is still not a live config, because the migrations themselves carry seed data (see the HOLD above). |
| `db.migrations.enabled` | `false` | `false` | Unchanged, and correct. Migrations run only through `scripts/apply-migrations-local.mjs`. |
| `studio.enabled` | `true` | `false` | Studio is off, so its port no longer needs guarding. |
| `studio.openai_api_key` | `env(OPENAI_API_KEY)` | `""` | No provider value is named. |
| `storage.analytics.enabled` | `true` | `false` | Analytics is off. |
| `auth.sms.twilio.auth_token` | `env(SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN)` | `""` | No provider value is named. |
| `auth.external.apple.secret` | `env(SUPABASE_AUTH_EXTERNAL_APPLE_SECRET)` | `""` | No provider value is named. |
| `edge_runtime.enabled` | `true` | `false` | Edge functions cannot run. This alone does not prove outbound delivery is impossible (see the HOLD above). |
| `[functions.send-email]`, `[functions.morning-digest]`, `[functions.push-send]` | present | removed | The three functions are not named at all. |
| `[experimental]` S3 host, region and keys | `env(S3_*)` | `""` | No storage provider value is named. |

Findings for the reviewer:

1. The draft passes the loopback config gate (`scripts/windows/disposable-guards.mjs config`), which refuses any non-loopback URL and requires the local ports 54321, 54322 and 54323. It contains no URL outside loopback.
2. The draft keeps `db.migrations.enabled = false`, keeps the local ports, and matches the `project_id` of this repository. Nothing in it points at a hosted project.
3. The draft is still **inert**. It must not be copied into `supabase/config.toml`. An empty string where the committed config reads an environment value is safe only because the enclosing feature is also disabled; a reviewer must still confirm that no enabled service reads those empty values in a way that reaches a real provider.
4. The seed question is **not** settled by this draft. Turning the CLI seed off removes one path, but migrations `0012` and `0047` still seed reference records, and their contact strings still need the privacy review described above.
5. Host isolation and egress controls are still HOLD. A disabled edge runtime and empty provider values do not prove that a started stack cannot reach the network.

Conclusion: the draft is a safe review artefact and a correct direction (everything off by default), but it is not approval to start a stack. The storage decision, the seed privacy review, the host-exclusivity proof and the independent review all still block activation, and Docker activation stays disabled.

## Canonical architecture (10 Dec 2026)

The two Windows implementations are now one lane. `scripts/windows/lane.mjs` holds the single ordered gate table: runner identity, environment overrides (the union of both blocked-name lists and families), Docker target, Linux engine, free space, data-disk location, effective config, pinned CLI, pre-existing resource inventory, local status and residuals. PR #581's lifecycle controller (`scripts/windows-disposable-orchestration.mjs`) is the adapter contract, driven by `runCanonicalLane`, which refuses to run without reviewed adapters and re-checks the facts before start without lowering any gate.

- One offline test list: `scripts/windows/offline-tests.mjs` (149 tests). It runs the static review preflight, the tracked migration manifest, the syntax checks and every contract suite. Both proof workflows and the main workflow call it.
- All three Windows workflows are manual-only (`workflow_dispatch`). Nothing starts on a push or a pull request.
- The canonical host lock (`scripts/windows/host-lock.mjs`) now requires the acquire token on release, which was PR #581's ownership check. The PR #581 lease module is kept as reviewed evidence in `SUPERSEDED_MODULES` and is not wired.
- The engine probe and the live-readiness CLI are read-only diagnostics, not a second lane. They are listed in `READ_ONLY_DIAGNOSTICS`, they spawn only read-only `docker` commands, and only the manual readiness workflow calls them.
- The post-cleanup `residuals` gate now blocks when no post-cleanup snapshot is supplied. Before this, a missing snapshot was read as "0 residual".
- Docker stays disabled. No stack start, no reproduction of the historical default-grant step on a live target, and no carried-over `supabase start` step in the canonical path until a reviewer and the owner approve activation.

## Merged profile supersedes the pinned blob (11 Dec 2026)

Two sides edited `docs/runbooks/windows-disposable-config.review.toml`. PR #581 turned services off; this branch (`afadf97d`) also made the database loopback-only and removed three more listeners. Git merged both without a conflict, so the pinned blob `00a10a77` no longer described the file. The merge was not allowed to lower a gate and the pinned value is a content pin, not an approval, so the stricter merged profile won:

| Setting | `00a10a77` (PR #581) | `47e19111` (merged) | Effect |
| --- | --- | --- | --- |
| `db.network_restrictions.enabled` | `false` | `true` | Postgres restricts connections by CIDR |
| `db.network_restrictions.allowed_cidrs` | `["0.0.0.0/0"]` | `["127.0.0.1/32"]` | Loopback only |
| `db.network_restrictions.allowed_cidrs_v6` | `["::/0"]` | `["::1/128"]` | Loopback only |
| `realtime.enabled` | `true` | `false` | One less listener |
| `local_smtp.enabled` | `true` | `false` | No mail-capture listener |
| `storage.vector.enabled` | `true` | `false` | Vector buckets off |
| `experimental.pgdelta.enabled` | `true` | `false` | Declarative schema tooling off |

`REVIEWED_CONFIG_BLOB` in `scripts/windows-disposable-startup.mjs` and the pin in `scripts/windows-disposable-review-preflight.mjs` both now read `47e19111dba60c1e55cdf64f1596279822e75457`, and the preflight expects the seven changes above plus PR #581's fifteen (22 reviewed changes). The preflight no longer requires `realtime` and `local_smtp` to be on; it now requires them to be off. A reviewer must still re-accept blob `47e19111` before activation: the hash proves content did not change, not that a person approved it.

## Seed privacy review: migrations `0012` and `0047` (11 Dec 2026)

Read-only. No SQL was executed. The scan counts distinct patterns, not people.

`0012_seed_data.sql` (125 lines):

| Field | Value class | Finding |
| --- | --- | --- |
| Company PAN/VAT `623587106` | Real business tax id | Appears on both branches. Also the column default in `0007_admin_security.sql:27`, so it predates the seed. |
| Bank account `01201017500001`, Nabil Bank Ltd., Anamnagar | Real-looking business account | Inserted as the primary account. `0047` then references it in about 30 payment rows. |
| `hq@`, `pokhara@`, `owner@`, `manager@`, `warehouse@`, `billing@babinrentals.com` | Company mailboxes | 6 distinct patterns, 0 on a reserved domain. |
| Owner name `Babin Shrestha` | Real person, the owner | Staff row `EMP-001`. |
| Mobiles `+977-9800000001` to `-0004` | Synthetic | All-zero body. Safe to publish. |
| Branch phones `+977-1-4770000`, `+977-61-530000` | Synthetic | Placeholder landline shapes. |

`0047_seed_reference_corpus.sql` (50,280 lines):

| Field | Value class | Finding |
| --- | --- | --- |
| 32 organisation domains under `.com.np` | Fabricated | One invented organisation per district name, e.g. `bookings@annapurnafilms.com.np`. No such company was checked. |
| 8 individual clients with personal Gmail addresses | Deliverable-looking | `rupeshkarki@`, `sunitagurung@`, `bikashshrestha@`, `anjalithapa@`, `prakashrai@`, `nishamaharjan@`, `deepaklama@`, `saritabhandari@gmail.com`. The local part is derived from the name, so a real person with that name could exist. |
| 40 mobiles | Generated | Arithmetic blocks: `+9779811204795`, `…4932`, `…5069` (+137 each) and `+9779841213926`, `…4137` (+211 each). Bodies are not real allocations. |
| Names, street addresses, cities | Plausible | Real place names (Lakeside Pokhara, Bharatpur Chitwan). They are not linked to the fabricated identities. |
| Bank account lookups | Real id reused | Payment rows point at `01201017500001` from `0012`. |

Decision and boundary:

1. Both files stay **HOLD**. They are not approved seed content for a started stack.
2. The mobiles in both files and the `.com.np` organisations are synthetic by construction and need no change.
3. The two items that do need work are the real financial identifiers in `0012` (PAN, bank account) and the real company mailboxes and owner name, and the eight personal Gmail addresses in `0047`.
4. Do **not** rewrite the original files. Derived ids, foreign-key lookups and behaviour depend on their values. Use the separate redaction generator and reviewed local-only variants, as `WINDOWS_DISPOSABLE_ACTIVATION_HANDOFF.md` already requires.
5. Any local DB reached with the original seed files carries the real PAN and account number. That is a data-handling decision for the owner, and it is why the config profile turns seeding off.

Five further migrations match a seed contact exactly: `0060` and `0128` embed an executable identity, the matches in `0061`, `0092` and `0094` are comments. `0123` has named caretaker numbers in comments. These are outside `0012`/`0047` and stay open.

## Host, storage and ownership facts (11 Dec 2026, read-only)

Collected by `artifacts/pr581-review-20261210/collect-host-facts.ps1` into `host-facts.json`. No write, no format, no repair, no Docker start.

| Fact | Value |
| --- | --- |
| Host name | `DESKTOP-99FC3AO` |
| Disk 0 | KIOXIA NVMe 256 GB, NTFS, C: 237.09 GiB, **19.54 GiB free** (gate 10 GiB) |
| Disk 1 | Samsung Portable SSD T5, USB, 465.76 GiB, **D: = exFAT, label "Cine Sewa", 117.23 GiB free** (gate 20 GiB) |
| Disk 2 | Samsung PSSD T7, USB, 931.51 GiB, **E: = exFAT, 277.85 GiB free** |
| Junction | `%LOCALAPPDATA%\Docker\wsl\disk` -> `D:\DockerDesktop\disk`, target exists |
| Data disk | `D:\DockerDesktop\disk\docker_data.vhdx`, 1,522,532,352 bytes, last written 10 Dec 06:24 UTC |
| VM disk | `C:\...\Docker\wsl\main\ext4.vhdx`, 100,663,296 bytes |
| `chkdsk D:` (read-only) | **exit 0**, "found no problems", 0 KB in bad sectors, 108,914 files |
| Disk events, last 24 h | **50**, ids 51 x 48 (paging), 158 x 1, 153 x 1, last at 11 Dec 00:57 local |
| Docker | `com.docker.service` Stopped; Docker Desktop processes running; 0 of the 10 lane ports listening |
| Pagefile | `C:\pagefile.sys` only |

What the numbers mean:

1. **The filesystem check now passes.** The earlier `chkdsk` exit 3 and "volume in use" do not reproduce: the read-only run finished and reported no problems. The disk is not what blocks activation any more.
2. **The volume is exFAT, not NTFS.** Docker Desktop does not support an exFAT data root. exFAT has no journal, so a surprise removal during a VHDX write can corrupt the image. This is the real storage blocker and it needs an owner decision (move the data root to NTFS, or accept the risk in writing).
3. **Event 51 continues** (48 in 24 hours, paging errors on `\Device\Harddisk1\DR4`, the T5). Read-only `chkdsk` cannot see a USB transport fault, so a clean scan does not clear the event stream.
4. **Disk 2 raises a duplicate-identifier event.** `Get-Disk` reports the same `UniqueId` `5000000000000001` for the T5 and the T7, which is exactly what event 158 warns about. Samsung USB bridges do not pass a unique disk id. Windows disk identity therefore cannot tell the two drives apart.
5. **Volume ownership is unproven.** Volume ownership in the lane is decided by Docker labels and inspection facts, not by disk or volume names. With the engine down, no live volume exists to inspect, so nothing can be verified yet. The duplicate disk id makes any rule that trusts the physical disk unreliable.
6. **Event continuity is unproven.** `streamContinuous=false` stands: there is no engine, no event stream and no capture. A continuous capture can only be shown during a supervised run.
7. **Backup destination: none for the data disk.** `D:\Backups\ubuntu-backup\root-backup.tar.gz` (3,006,129,094 bytes, 10 Dec 18:27) covers the WSL root filesystem only. There is no copy of `docker_data.vhdx` anywhere, and `E:` is a second exFAT USB drive, so it is not a safe backup target as it stands.
8. **SMART counters are still unread.** `Get-StorageReliabilityCounter` returns `PermissionDenied` without elevation, and the one elevated attempt did not run. This needs the operator to run, once, on the host:

```powershell
Get-PhysicalDisk | Get-StorageReliabilityCounter |
  Select-Object DeviceId,PowerOnHours,ReadErrorsTotal,WriteErrorsTotal,Wear,Temperature
```

Health from the storage stack is `Healthy` for all three disks, which is a coarse status and does not replace the counters.

## Disposable Docker and Playwright acceptance instructions (11 Dec 2026)

Status: **HOLD**. These are the steps for the day the prerequisites pass. They are not an approval, and no step below was run.

### Prerequisites, all of which must be true

1. Owner storage decision recorded: data root on NTFS, or a written acceptance of exFAT.
2. Backup of `docker_data.vhdx` on a different physical disk, with a restore test.
3. SMART counters read and accepted (command above).
4. Merged profile `47e19111` accepted by a reviewer, and the seed privacy plan for `0012`/`0047` accepted or the variants built.
5. C: at least 10 GiB free, D: at least 20 GiB free, 10 lane ports free, engine reports `linux`.
6. Host exclusivity: no other lane holds the lock, and the owner authorizes the start.

### Step 1 — prepare the host (no stack yet)

```powershell
node scripts/windows/lane.mjs gates                       # the exact gate list
node scripts/windows/offline-tests.mjs                    # 149 offline checks, no Docker
node scripts/windows-disposable-review-preflight.mjs       # profile pin + seed counts
```

Write the facts file with `scripts/windows/storage-inspect.mjs` and `scripts/windows/preflight.ps1 -Manual`, then:

```powershell
node scripts/windows/lane.mjs preflight --facts facts.json
```

A block here stops the run. Do not edit the gate to pass.

### Step 2 — start only the disposable stack

```powershell
node scripts/windows/host-lock.mjs acquire --dir .disposable-lock    # prints lock_token
```

Keep `lock_token` for the release. The start adapter must pass `assertHeld`, a pinned CLI (`2.114.0`) and the reviewed profile copied to `supabase/config.toml` **in a disposable copy of the checkout**, never in this working tree.

```powershell
supabase start --workdir <disposable-checkout>    # local only, no linked project
supabase status                                    # API 127.0.0.1:54321, DB 127.0.0.1:54322
```

Record the container id, network id and volume name with their CreatedAt, then confirm the database is fresh and empty before migrating.

### Step 3 — migrate and exercise

```powershell
node scripts/apply-migrations-local.mjs --plan approved-plan.json --sha256 <plan-sha>
```

The executor stops at the first failure, revokes the temporary historical grant only while ownership still holds, and quarantines the target otherwise. Then run the catalogue ACL gate, the money-role RPC checks, the cancellation race fixture, and the booking and payment suites.

### Step 4 — Playwright acceptance

```powershell
node node_modules/supabase/dist/supabase.js status   # keep the stack up
node scripts/run-disposable-playwright.mjs
```

The shared fixture is `scripts/disposable-playwright-fixtures.mjs` with Owner and Warehouse controls. Run four sizes: 390x844, 768x1024, 1024x768, 1440x900. Use ports 4179 (web) and 54329 (API fixture); port 5173 is outside this lane. Record pass/fail counts per size and the exact commit.

### Step 5 — stop and prove the baseline

```powershell
supabase stop --no-backup
node scripts/windows/docker-snapshot.mjs --out after.json
node scripts/windows/disposable-guards.mjs residuals --baseline before.json --after after.json
node scripts/windows/host-lock.mjs release --dir .disposable-lock --token <lock_token>
```

No `prune`, no `volume rm` without a receipt, no stopping unknown processes. If a residual cannot be proven owned, keep it and report it.

### What would abort the run

Any gate block, a facts file that disagrees with the live host, a config file whose blob is not `47e19111`, a database that is not fresh, a migration failure, an unverifiable volume owner, or a lock held by another run. Abort means stop, keep evidence, do not resume against an unknown state.

