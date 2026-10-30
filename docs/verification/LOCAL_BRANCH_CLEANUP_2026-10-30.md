# Local branch cleanup — 30 October 2026 (NPT)

**Completed: all 22 approved local branch refs were deleted.**

Main remained `7279c92257852cff0a0af3e24dbf1567b7a0b0e1`. Local branch count changed from 158 to 136; every non-target local ref was retained. No remote writes, archive tags or worktree removals were part of this local operation.

## Deleted local branches

| Branch | Preserved commit reachable from main |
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

## Verification

- Fresh exact-tip, both-main ancestry, lane-card, worktree and open-PR name/SHA checks passed. Independent preflight passed 22/22 native tip/ancestry checks with no intersections among 57 occupied branch names.
- One local ref transaction verified main and every expected branch SHA, then prepared and committed all 22 deletes together. `--no-deref` limited each deletion to its named ref.
- A Windows text-pipe attempt was rejected at its first command before any refs changed. A raw-LF start/abort check passed, then the same approved transaction succeeded with binary input.
- Post-checks confirmed all 22 targets absent, all non-target refs retained, main unchanged and no occupied target names. All deleted tips remain reachable from main.
- Application source/schema and working directories were not changed. No source tests or runtime readiness claims were needed for this Git-ref operation.

## Remaining

The previously approved six GitHub deletions are also complete. The approved immediate-safe list is consumed. Other branches remain protected or require unmerged-work archival/owner retirement review under T0-04; none is authorized for deletion by this completed action.

Receipt and original failed-attempt log: `C:\Users\use\.codex\visualizations\2026\10\27\01a17fa1-9706-72c1-b7fd-df0b2fe7adf7\local-branch-cleanup-20261030`. Exact completed targets: `LOCAL_BRANCH_DELETION_MANIFEST_2026-10-30.json`.
