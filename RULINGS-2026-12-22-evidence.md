# Rulings - 22 December 2026 (evidence)

One decision from the owner in chat, logged here (B-2). His words: "Remove the evidence system from software because we don't need now". Asked how much, because the same storage also holds signatures, ID photos, damage photos and bill photos, he chose **"Photo steps and page"**.

| # | Ruling | Changed where | Revert |
|---|---|---|---|
| R-1222.6 | **The Evidence page and the booking photo steps are retired.** Pack and Handover no longer need a photo; Return and Reset no longer show the general booking photo. **Kept:** the damage photo for each flagged unit (Return and Reset), signature images, client and collector ID photos, delivery proof, bill and maintenance photos. Replaces S5 (26 Oct) and PLAN §4.31. | `PackingWorkspace.tsx`, `HandoverWorkspace.tsx`, `ReturnWorkspace.tsx`, `ResetWorkspace.tsx`, `BookingDetail.tsx`, `App.tsx` (old link opens the booking), `data/nav.ts`, Settings › System, `settingsRegistry.ts`, `settingsStore.ts`. Removed: `EvidenceWorkspace.tsx`, `queries/evidence.ts`, `data/evidence.ts`, `evidenceStage.ts`, `reviewEvidence.ts`, `EvidenceThumbnail.tsx`. | `git revert` the commit. No data or schema has to come back. |

## Not changed, on purpose

- **Database:** no migration. `evidence_files`, `evidence_references`, the `evidence` bucket and every saved file stay (nothing is deleted). They also hold what the ruling keeps.
- **Return damage gate:** `gate.return.damage_photo_per_unit` (0234) still refuses a flagged unit without its photo.
- **`packingPhotosRequired`:** the key stays in the settings contract (0293), listed as not active. Its row is gone from Settings. A saved value has no effect.
- **`evidence.review`:** the permission name stays (N-6). No screen uses it.
