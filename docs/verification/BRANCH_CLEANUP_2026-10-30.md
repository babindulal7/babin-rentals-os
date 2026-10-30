# Branch cleanup and local candidates — 30 October 2026 (NPT)

> Follow-up: all 22 listed local candidates were subsequently approved, deleted and verified absent. See [the local cleanup result](LOCAL_BRANCH_CLEANUP_2026-10-30.md). The earlier review-only state below is historical.

Deleted exactly the six GitHub branches approved by Babin. No local branch, worktree or archive tag was deleted. Local candidates below are review-only.

Deletion completed at `2026-10-30T16:43:51.328391+00:00` using an atomic Git push with an expected-SHA lease for every target. Both main tips used for ancestry were `7279c92257852cff0a0af3e24dbf1567b7a0b0e1`.

## Deleted on GitHub

| Branch | Deleted tip |
|---|---|
| `claude/app-design-wireframe-review-368e34` | `bbfa346aed6c2a7529bb2f45bb403d8cf115930e` |
| `claude/five-states-land` | `4532f3c3e51ca240ed2a2b2ef80bc4fb02aafb8b` |
| `lane-a/T0-06-archive-root-clutter` | `2010e592e2c0ed86e797a0efc0b1ea7407467304` |
| `lane-a/T2-06-repair-job-closes-the-damage` | `a247ef4ba9cdac5a3051bb8df25a18714f008285` |
| `lane-a/T2-14-scan-a-label-to-item-card` | `1188d2b4ee641c2e2956128244f45bfb13abf5c6` |
| `lane-a/T2-16-photo-rules-w27` | `fc66511075c59d4e7525359d2dcec73c87cf11ea` |

Verification: push exit 0; all six refs absent in a fresh remote query; saved local counterparts retained at their original tips. All six were contained in both mains, were not checked out, and had no open-PR or live-card hold. They required no archive tags because their commits remain reachable from main.

## Safe local candidates — not deleted

Refreshed all 158 local branches against local and GitHub main `7279c92257852cff0a0af3e24dbf1567b7a0b0e1`. Found 22 candidates; excluded 57 checked-out branch names and open PR heads #7, #23, #26 and #30. The candidate names and SHAs are unchanged from the independently validated set.

| Local branch | Expected tip before any deletion |
|---|---|
| `claude/app-design-wireframe-review-368e34` | `bbfa346aed6c2a7529bb2f45bb403d8cf115930e` |
| `claude/five-states-land` | `4532f3c3e51ca240ed2a2b2ef80bc4fb02aafb8b` |
| `claude/law16-land` | `bc2bea2da37a9fe7e3267b72ca574066a71d1dcc` |
| `claude/membership-activate` | `d31499d7c7dd5d12985cae22619c4ef841644069` |
| `claude/remaining-task-port` | `bd707150879b0ce7158a655e9e37dab21709be33` |
| `claude/remote-control-a62d87` | `02de99cee6ea469321a7140c1d5cb3e549fb2277` |
| `claude/reorg-step4` | `7b8d6f2da1bbac1cd316bc9b106e3362d3f17eb9` |
| `claude/reorg-step5` | `9983808be664109edc9e4dd10548f223ddcc977c` |
| `claude/sad-pasteur-8cac69` | `eac94cf0df47877ad85f41ecac8a1d5395a31346` |
| `design/single-shell-desktop-workspace` | `2f468d7004b91ff27225fec7633e51b6c8634aeb` |
| `feat/eng-checklist-20261024` | `5723af4f3dba703fe413ee3b0460459f210083d8` |
| `feat/global-shell-phase1` | `7aa3af222fd60586ad1555fef39d8814fcad7e9c` |
| `feat/page-workbars-phase2` | `662138cb1ec005b98a297c4468ed7c011d417e63` |
| `lane-a/T0-06-archive-root-clutter` | `2010e592e2c0ed86e797a0efc0b1ea7407467304` |
| `lane-a/T2-06-repair-job-closes-the-damage` | `a247ef4ba9cdac5a3051bb8df25a18714f008285` |
| `lane-a/T2-12-client-collectors-and-id-on-file` | `d62b9a0f66120f241445557402bf865123eb5c13` |
| `lane-a/T2-13-self-qc-when-alone` | `800b27297bc1c958e55e14ea9c63f1e0700a2adc` |
| `lane-a/T2-14-scan-a-label-to-item-card` | `1188d2b4ee641c2e2956128244f45bfb13abf5c6` |
| `lane-a/T2-16-photo-rules-w27` | `fc66511075c59d4e7525359d2dcec73c87cf11ea` |
| `local/shadcn-b1aJD8RZg-luma-full-ui` | `274b2074ea569758cd70ff0e25b1ac60fa10db4c` |
| `local/shadcn-b1avaxO6a-black-light` | `26a4b85f75edc49e9f8caa4d6b70e249f8372cca` |
| `local/shadcn-b1avaxO6a-pilot` | `d8a436f35742e5932e0deec0c24a847623b531b0` |

Exact-tip data: `LOCAL_BRANCH_DELETION_MANIFEST_2026-10-30.json`. Recheck tips, worktree occupancy, main ancestry, PR state and lane activity immediately before any later local deletion.

## Preserved work

- No local branch deletion was authorized by the request to find local candidates. All local refs were retained.
- Keep checked-out branches, open PR heads, active lane work and recovery/checkpoint references. Unmerged refs need archive tags and the T0-04 archive ledger before removal.
- The post-cleanup snapshot contains 76 GitHub branches: the six approved refs were removed from the 82 seen immediately before cleanup. No further remote branch deletion is included in this action.
- Main and application source were not changed. Runtime tests/build/database checks were not rerun for Git-ref and documentation work.
- T0-04 remains doing because broader cleanup, local deletion instructions and unmerged-work archival are outstanding.

Raw push receipt, preflight metadata and full post-cleanup classifications are retained at `C:\Users\use\.codex\visualizations\2026\10\27\01a17fa1-9706-72c1-b7fd-df0b2fe7adf7\branch-cleanup-20261030`.
