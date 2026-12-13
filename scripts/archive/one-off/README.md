# scripts/archive/one-off/

**Do not run anything in this folder.**

These five files are retired one-off scripts, written once to fix a specific state of the
code and kept here because nothing in this project is deleted. They are not part of any gate,
`package.json` command or workflow, and nothing else imports them (checked with `git grep`).

| File | What it was for | What it does if you run it today |
|---|---|---|
| `fix-all-type-errors.mjs` | A one-time pass to clear type errors in the rentals and delivery-zones code. | Edits source files under `src/` in place with regex replacements (rentals screens, delivery-zones actions and tests, `DeliveryZonesControl.tsx`), and **overwrites** `DeliveryZonesControl.test.tsx` with a copy embedded in the script. |
| `fix-typecheck-errors.mjs` | An earlier, smaller pass of the same kind. | Same kind of in-place edits to delivery-zones actions and tests, `DeliverySection.tsx` and `CrewAndTransportSection.test.tsx`. |
| `fix-delivery-zones-control.mjs` | Wrote the whole delivery-zones settings control. | **Overwrites** `src/modules/settings/sections/DeliveryZonesControl.tsx` with a copy of the code embedded in the script. Any later change to that file is lost. |
| `fix-test-file.mjs` | Wrote the test for that control. | **Overwrites** `src/modules/settings/sections/__tests__/DeliveryZonesControl.test.tsx` with a copy embedded in the script. |
| `inspect-branches.mjs` | Listed a hard-coded set of old `lane-a/...` and `lane-b/...` branches and how far ahead of `main` each was. | Read-only (`git log`, `git diff --name-only`), but it only knows a hard-coded list of branch names; any that no longer exist print an error line. |

The first four write to `src/`. The embedded text is a snapshot from the day they were
written, so running them would replace current source with old source. Recover any file
with git if that happens, and do not commit the result.

If you need to know why a file looks the way it does, use `git log -- <path>`, not these scripts.
Back to the index: [`../../README.md`](../../README.md).
