# RC-19.1 Candidate identity

Recorded 22 Dec 2026 from read-only inventory (git, gh; no fetch after the inventory run). Owner of this record: the RC-19 security remediation branch.

## Branch created for RC-19

| Item | Value |
|---|---|
| Branch | `rc19/security-remediation-20261222` |
| Base | `origin/integrate/release-rc-20261221` at `1306fcad89086c314c5de4b44617491fe78f45d7` |
| Worktree | `C:\Users\use\babin-work\rc19-security` (new; no other worktree was changed) |
| Pushed | no, at the time of this record (see RC-19-VERIFICATION for the pushed SHA) |

The base is the canonical integration tip. The Windows Vitest worker cap (`e12ed86a3`) is already an ancestor of this tip, so it is preserved. Commit `0330` is imported unchanged from `e226b2471` (blob `1f34fc348efe7fe924706ee61f831053dc86d3c6`).

## Refs at inventory time

| Ref | SHA | On origin | Notes |
|---|---|---|---|
| `origin/main` | `343798ce5bebe90625313a14c686132bffc2e760` | yes | 10 CI runs, all success (newest 21 Dec 06:23Z). 326 migrations. |
| `origin/release/v1-internal-trial` | `171eafb6d0b478dd0537292ba208c45284c52c97` | yes | 0 CI runs. 326 migrations. Not an ancestor of the integration tip. |
| `origin/integrate/release-rc-20261221` | `1306fcad89086c314c5de4b44617491fe78f45d7` | yes | 0 CI runs on the tip. 328 migrations. Last CI runs are on `8ab4cab7b` and `910d5c150`. |
| `refs/heads/integrate/release-rc-20261221` (shared repo) | `a379822b2b4264645132e00d3c36c7437db9d43c` | no | One unpushed commit above origin: "Client views for 0319 and refuse PostgREST syntax in identifier lookups". Another agent's work. RC-19 does not touch it. |
| `claude/release-step3-20261221` (local) | `f9389294c014933a57f30a71927e97f374bc0217` | origin is `9f7d8704e` | Six local-only commits above origin, including RC-16 `e226b2471` (`0330` gate). Origin `9f7d8704e` has 3 CI runs, all success. |
| `coordinator/rc17-candidate-20261221` (local) | `4f19680e2144a79d78186ec7528ccdcaf6608969` | no | 29 commits above `787d196b1`, including RC-16 commits and a password-policy commit (O-78). Its worktree `C:\Users\use\Desktop\babin-rc17` has four modified files and one untracked file, uncommitted, not touched. |
| `proposal/release-rc-20261221` (local) | `df0d3a7d5c8e4aca0da4dc66524dfef8203f46de` | no | 15 commits above `787d196b1`. Includes `596ba76e0` "close suspended client identity access". |
| `codex/p0-security-consolidation-20261220` (local) | `171eafb6d0b478dd0537292ba208c45284c52c97` | no | Same commit as the release tip. |

Release-branch note: the local `release/v1-internal-trial` ref in the shared repo moved four times during the inventory (`4f7ed6fd9`, `c3f38ac00`, `00c88b8f1`, `a5b1faba7`). Another agent is committing there locally. It is unpushed and not used by RC-19.

## RC-15 to RC-18 implementation commits

| Label | Commit | Where it is | In the integration tip |
|---|---|---|---|
| RC-15 | `7583d7bbd` "RC-15 verification recovery reports" | docs only | yes |
| RC-16 | `e226b2471` "client identity role and portal-status gate" (`0330`, `R-1221.9`) | `claude/release-step3-20261221` and `coordinator/rc17-candidate-20261221` | no |
| RC-16 | `a33eb7c8d` "review fixes for the payment link and the client-identity cases" | same two branches | no |
| RC-16 | `f9389294c` "pin the migration folder count to 329" | `claude/release-step3-20261221` | no |
| RC-16 | `1306fcad8` "RC-16 staging and browser acceptance reports" | docs only | yes |
| RC-17 | `72bef01ac` "fold preserved 20-21 Dec entries" | `coordinator/rc17-candidate-20261221` | no |
| RC-18 | none found on any ref | - | - |

Owner-ruled changes that come with RC-16 (`RULINGS-2026-12-21.md`, on the RC-16 branch only): R-1221.1 to R-1221.9. These include allowing a client to read amounts on its own rows (R-1221.1), the client-identity gate (R-1221.9), and the rule that `0330` is the next free number (R-1221.6). RC-19 imports only the `0330` gate, because it is the one repair RC-19.2 needs. The rest of RC-16 stays on its own branch for the RC-16 owner to integrate.

## Pull requests and issues (state at inventory)

| PR | State | Base | Head |
|---|---|---|---|
| 668 | CLOSED, not merged, draft | main | `05f45f1db` |
| 669 | CLOSED, not merged, draft | main | `376d3632b` |
| 670 | MERGED 20 Dec 10:29Z | main | `c00cd52b5` |
| 671 | CLOSED, not merged | main | `06afc8f4a` |
| 672 | MERGED 20 Dec 10:32Z | `claude/os02-batch2-179768802922035` | `f2301faff` |
| 673 | MERGED 20 Dec 10:03Z | main | `3cacb08d3` |
| 674 | CLOSED, not merged, draft (superseded by 681) | main | `d4835fea2` |
| 675 | MERGED 20 Dec 10:04Z | main | `d590fb619` |
| 676 | not a PR; the release tracker is issue 676 | | |
| 677 | CLOSED, not merged | main | `4bb9c0266` |
| 678 | OPEN, draft | release/v1-internal-trial | `79c012eb2` |
| 679 | OPEN, draft | fix/p0-trial-repair-20261220 (stacked on 678) | `e49302633` |
| 680 | CLOSED, not merged, draft | main | `710e9a9e6` |
| 681 | MERGED 20 Dec 18:46Z | main (merge `1fa58b65b`) | `3be2e77f0` |
| 682 | CLOSED, not merged, 21 Dec 11:06Z | main | `a98f0fb8c` |
| 683 | MERGED 20 Dec 19:21Z | main | `ec9d9a3e3` |
| 684 | MERGED 21 Dec 06:23Z | main (merge `343798ce5`) | `a1d50571a` |
| 685 | OPEN, not draft | main | `fd87b5ed1` |
| 686 | MERGED 20 Dec 22:06Z | main | `5d1e4216c` |

Issues: 546 OPEN ("Phase 1 parallel release readiness"); 676 OPEN ("Dec 31 Parallel Launch — Master Execution Checklist").

## CI per SHA

| SHA | Branch | Runs |
|---|---|---|
| `343798ce5` (main) | main | 10, all CI success |
| `9f7d8704e` (origin step-3) | claude/release-step3-20261221 | 3, all success (Windows PR smoke, Windows PG17, CI) |
| `8ab4cab7b` | integrate (earlier) | CI success; Windows PG17 success; Windows PR smoke failed |
| `910d5c150` | integrate (earlier) | Windows PR smoke success |
| `787d196b1`, `1306fcad8`, `7583d7bbd`, `171eafb6d`, `560f757c` | integrate, release | 0 |

No CI exists for the current integration tip. Per CLAUDE.md, CI is a merge gate on the exact head, so the tip needs a CI run before any merge decision.

## Security repairs present (inventory, RC-19.1 item 8)

| # | Repair | Integration tip | RC-16 branch (local) |
|---|---|---|---|
| 1 | Client write restriction (online_profiles, client_collectors, client_id_documents) | partial: `client_id_documents` writes are staff-only (0328); client collector writes and the own-row `FOR ALL` on online_profiles remain | same |
| 2 | Coordinator base-table read of `id_doc_number` | absent | absent |
| 3 | Warehouse access to `id_doc_type` and last-four digits in `online_profiles_v` | absent; a conflict between O-75 and the T7-03 spec, for the owner | absent |
| 4 | evidence_references insert limited by branch or booking | absent (role only, 0180) | absent |
| 5 | Immutability trigger for locked evidence | absent (documented as TRIGGER REQUIRED in 0003) | absent |
| 6 | `auth_client_id` role test in client views | absent | `0330` gates `auth_client_id()` to the Client role |
| 7 | Deposit release and online refund authority | partial: release allowed to Owner, Admin, Manager, Accounts, contrary to R-1220.5 (Owner-only until an approved figure is set) | same |
| 8 | Self-approval prevention and owner-only fallback | partial; expense approval has no approver check | same |
| 9 | RC-16 client identity gate | absent | present (`0330`) |

## Migration inventory (RC-19.6 input)

Numbering on the integration tip: `0001`–`0329`, with the four timestamp files. Next free number: `0330` on the tip; `0330` is already used on the RC-16 branch for the identity gate, so RC-19 uses `0330` (imported) and `0331` (client writes and identity privacy), and `0332` (evidence isolation). Details and blob hashes in RC-19-MIGRATION-RECONCILIATION.md.

Known issues carried forward, unchanged by RC-19:
- `0188` appears twice on every ref (`0188_smart_reservation_holds.sql` and `0188_staff_renting_gear.sql`), recorded in the ledger as a legacy exception.
- `0298`, `0300`, `0301`, `0315`, `0316`, `0319`, `0327` differ by blob between main and the integration tip. The integration line carries the owner-approved versions; the release branch carries older ones.

## Owner decisions this record surfaces

1. Which line is the Dec 31 trial candidate: the integration tip, or a line that includes the RC-16 rulings (R-1221.x) and the RC-17 work.
2. Whether RC-16's `0330` gate and its rulings are merged into the trial candidate, and whether `a379822b2` (the unpushed local commit on the shared integration ref) is part of the candidate.
3. Warehouse access to client `id_doc_type` and the last four ID digits in `online_profiles_v` (O-75 against the T7-03 spec).
4. Whether floor roles may link evidence only to bookings they are working on (approved text: "all staff on the job"), or to any booking in their branch.
