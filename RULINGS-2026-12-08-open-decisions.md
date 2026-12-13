# Rulings — 8 December 2026

**Scope:** Babin's answers, given in chat on 8 Dec 2026, to the open decisions O-40 to O-43 (R-8.1 to R-8.4), to two questions about the twice-daily check-in and about two branches with unreviewed code (R-8.5 and R-8.6), to the handover folder question (R-8.7), and to the nine open decisions O-21, O-23 to O-27 and O-34c to O-34e (R-8.8 to R-8.16). Each ruling records the question, the answer, the reading applied, what it changes and how to revert it. No code changed with this file, and nothing was applied to any database.

## R-8.1 — Day X stays Monday 1 February 2027 (O-40)

- **Question asked:** "Is Day X fixed at Monday 1 February 2027, or the day the 14 clean side-by-side days are complete?" Until answered, 1 February stands.
- **Babin's answer:** **A — "Keep 1 February (Recommended)".** The 14 clean days must be complete and signed off before the go/no-go on Friday 29 January. If they are not, the existing rule in T9-04 moves Day X by a week.
- **Reading:** Day X is Monday 1 February 2027 (18 Magh 2083). The 14-day record (R-25.7) must be complete and signed off before the 29 January go/no-go. Booqable stays the official tax ledger until Day X (R-25.2).
- **Changes:** none to any date. The decision index (`PLAN.md` §4.2), `docs/OPEN_DECISIONS.md` §25 and `docs/plans/BABIN_ACTIONS.md` are marked answered.
- **Does not change:** R-25.2, R-25.7, the go/no-go date, or the slip rule in T9-04.
- **Revert:** Babin names option B ("When 14 clean days end"). Then the Day X date moves to the day the 14 days complete, in `PLAN.md` §5, T9-05 and the trial sheet.
- **Code site:** none.

## R-8.2 — The lost-unit flow is not built before launch (O-41)

- **Question asked:** "Build the lost-unit flow (Mark found, charge settled) before launch?" Until answered, a lost unit stays a damage finding and card T12-08 does not start.
- **Babin's answer:** **A — "Not before launch (Recommended)".**
- **Reading:** a lost unit stays a damage finding (R-3.8, R-7.14). Coordinator's Mark found waits for a later card. Card T12-08 is a post-launch card: it is not started, sized or built before 31 December.
- **Changes:** card T12-08, and its row in the card index, change from "blocked until O-41" to "after launch". No code, no migration, no permission cell changes.
- **Does not change:** Admin may not charge a lost unit (R-7.14). The damage approval stays: Manager below Rs 25,000, Owner at or above.
- **Revert:** Babin names option B ("Build before launch"). Then T12-08 is sized with a card and built only if it fits before 31 December, with its own evidence.
- **Code site:** none.

## R-8.3 — The physical device check stays after go-live (O-42)

- **Question asked:** "Must the physical device check (phones, iPad, Bluetooth scanner) happen before the 31 December run?" Until answered, it stays after go-live.
- **Babin's answer:** **A — "After go-live (Recommended)".**
- **Reading:** the 20 November ruling stands. The device check (T2-11) is Phase 2, after go-live. Before the 31 December run, only desktop usability round 1 (T9-09) happens. This confirms the correction recorded in R-7.12.
- **Changes:** none to any date. `PLAN.md` M4, `docs/plans/BABIN_ACTIONS.md` and `docs/plans/T2_FLOOR.md` are marked answered.
- **Does not change:** the 20 November ruling, T2-11's Phase 2 status, T9-09.
- **Revert:** Babin names option B ("Before 31 December"). Then the devices are bought and tested in the weeks left, T2-11 moves before the run, and `PLAN.md` M4 and `docs/plans/BABIN_ACTIONS.md` change.
- **Code site:** none.

## R-8.4 — No Booqable cancel day yet; the notice terms are read first (O-43)

- **Question asked:** "Which day is Booqable cancelled, given the 18 February 2027 renewal?" Until answered, nothing is cancelled.
- **Babin's answer:** **A — "Decide after the terms (Recommended)".**
- **Reading:** no cancel day is set now. Booqable's notice and billing terms are read first (T9-08, by 1 February 2027). Then the day is chosen: before the 18 February renewal (the calendar's 8 February is a proposal) if the terms allow it, or by 10 March after the run-off, paying the renewal if the terms do not let us stop it sooner.
- **Changes:** none to any date. `PLAN.md` M7 keeps "Day Babin chooses (O-43)".
- **Does not change:** the 18 February 2027 renewal (owner update, 2 November 2026).
- **Revert:** none needed; this is a wait, not a date. If Babin names a day, `PLAN.md` M7, T9-08 and the Booqable row in `docs/verification/nemotron/NEM-05-release-gates.md` change.
- **Code site:** none.

## R-8.5 — The twice-daily check-in is switched back on, once its new text is approved

- **Question asked:** "Should the automatic 7:38 AM and 7:38 PM check-in be switched back on?" It has been off since 3 November 2026, and its stored instructions still describe the October workflow.
- **Babin's answer:** **"Yes, rewrite it first (Recommended)".**
- **Reading:** Claude drafts new instructions for the current workflow and shows the text to Babin. Nothing is switched on until Babin approves that text. The check-in stays read-only on GitHub (the 26 October 2026 rules, W74).
- **Changes:** on 8 Dec 2026, after Babin approved the text, the scheduled task's stored instructions were replaced with the approved draft and the task was switched on. The first run is 19:38 Nepal time the same day. One change after approval: step 4 installs its own dependencies inside its worktree, because a fresh run has no `node_modules` folder to link (recorded in the draft). The schedule is unchanged. Draft: `docs/plans/CHECK_IN_PROMPT_DRAFT_2026-12-08.md`.
- **Revert:** switch the scheduled task off again.
- **Code site:** none.

## R-8.6 — Two unreviewed branches are kept for now

- **Question asked:** "Two branches hold unreviewed code with no pull request: `recovered/uncommitted-20261205` (77 files, recovered from a backup) and `playwright-disposable-20261127` (24 files). What should happen to them?"
- **Babin's answer:** **"Keep both for now (Recommended)".**
- **Reading:** nothing is merged, deleted or edited. Both are reviewed after the launch cards; no review date is set. Deleting a branch still needs Babin's approval (T0-04).
- **Changes:** none. Both are listed as flags in the progress log entries for 8 December.
- **Update, 9 December (a fact, not a ruling):** the branch `playwright-disposable-20261127` now has an open pull request, #570 (not a draft, although its title says "(draft)"), so the note above that it had none no longer holds. The 9 December check-in counts `recovered/uncommitted-20261205` at 74 code files, against 77 above; the counts are not reconciled here. A third branch, `playwright-booking-followon-20261206` (90 code files, no pull request), is not covered by this ruling and has no ruling yet.
- **Revert:** Babin names "Review both this week". Then a review card is written for each branch, and the lanes review them.
- **Code site:** none.

## R-8.7 — The `handover/` folder stays on the branch

- **Question asked:** "Should the `handover/` folder stay on this branch or be removed? It holds a patch and a git bundle of the 6 December work, added by commit `54976080` on 7 December." Until answered, it stayed.
- **Babin's answer:** **"Kept."**
- **Reading:** the two files stay where they are. Nothing in them is deleted or rewritten, and no history changes.
- **Changes:** none.
- **Does not change:** the branch history, the contents of the folder, and pull request #569.
- **Revert:** Babin names "Remove handover". Then a later commit deletes the folder. History is not rewritten.
- **Code site:** none.

## R-8.8 — Cases and containers keep today's way (O-23)

- **Question asked:** "Definition and ownership of reusable container IDs and cases, their labels, and who is responsible after return" (D-UX-01, `docs/OPEN_DECISIONS.md` §22). The register's default: no persistent case manifest, and no case count shown.
- **Babin's answer:** **"Keep today's way (Recommended)".**
- **Reading:** Nothing new is stored for cases or containers, and no case count is shown. One answer covers the whole question; its three parts (IDs, labels and responsibility after return) are not answered one by one.
- **Changes:** UX-P22 (persistent kit and case manifest) is parked and not built. Recorded in `PLAN.md` §4.2 (O-23), `docs/OPEN_DECISIONS.md` §22 and `docs/ui-ux/10_ROADMAP_AND_BACKLOG.md`.
- **Does not change:** code, tables, permissions and dates. The packing and testing-bay cards are not affected.
- **Revert:** Babin names another option, and UX-P22 is written again as a design card. To undo the record only: put back "Babin has not answered" in `docs/OPEN_DECISIONS.md` §22 and the "design/decision first" wording in the roadmap row.
- **Code site:** none.

## R-8.9 — Sub-items keep today's stock rule (O-24)

- **Question asked:** "Which sub-items are separately stock-tracked and which are checklist-only? Which version applies to old rentals?" (D-UX-02). Default: keep today's behaviour.
- **Babin's answer:** **"Keep today's rule (Recommended)".**
- **Reading:** Each sub-item keeps the stock-tracked or checklist-only status it has today. Rentals made before this ruling keep the rule they run under today.
- **Changes:** UX-P21 (scanner-first packing) can be built on today's split. The UX-P21 dependency note in the roadmap and in `PLAN.md` §4.2 now records the answer.
- **Does not change:** the stock and checklist rules, the data, and old rentals.
- **Revert:** Babin names another option, and the split is ruled again; the UX-P21 dependency note goes back to open.
- **Code site:** none.

## R-8.10 — The testing bay stays a local note (O-25)

- **Question asked:** "Is Testing Bay occupancy saved in the database or kept as a local operator note, and how is custody shown?" (D-UX-03). Default: local note only, no custody change.
- **Babin's answer:** **"Local note only (Recommended)".**
- **Reading:** The testing bay is recorded as a local operator note. Nothing is saved to the database, and custody does not change.
- **Changes:** UX-P23 (testing-bay screen) is built without a new table and without a custody change. Recorded in `PLAN.md` §4.2 (O-25), `docs/OPEN_DECISIONS.md` §22 and the roadmap.
- **Does not change:** the handover rules and the custody rules. No table is added.
- **Revert:** Babin names another option, and occupancy and custody become a design card first.
- **Code site:** none.

## R-8.11 — No category QC templates; the Reset checklist stays (O-26)

- **Question asked:** "Category QC templates, approved handling of client media and configuration resets, and quick-shelve eligibility" (D-UX-04). Default: no templates; the current Reset checklist.
- **Babin's answer:** **"Keep the current Reset checklist (Recommended)".**
- **Reading:** No category QC templates are added, and the current Reset checklist stays. The QC defect hold stays. This answer covers templates and the checklist. It does not cover approved handling of client media or quick-shelve eligibility: neither was answered and neither has a default. Both stay `TODO(decision)`, and no card builds them.
- **Changes:** UX-P26 does not add category templates. Recorded in `PLAN.md` §4.2 (O-26), `docs/OPEN_DECISIONS.md` §22 and the roadmap, with the two open parts named.
- **Does not change:** the Reset checklist and the QC defect hold. Client media handling is not changed by this ruling, because it was not answered.
- **Revert:** Babin names another option, and category templates become a design card first.
- **Code site:** none.

## R-8.12 — The future-availability rule does not change (O-27)

- **Question asked:** "Should the future-availability rule of 24 October change?" (D-UX-05). Default: do not change.
- **Babin's answer:** **"Do not change (Recommended)".**
- **Reading:** The 24 October rule stays as ruled. A returned item that has been checked and is usable may be booked for the future while its routine cleaning is still outstanding; it is not dispatch-ready until that cleaning is done, as `docs/ui-ux/15_APPROVED_DUAL_METHOD_FLOOR_DESIGN.md` (line 68) describes it.
- **Changes:** the readiness labels in UX-P26 follow this rule. Recorded in `PLAN.md` §4.2 (O-27) and `docs/OPEN_DECISIONS.md` §22.
- **Does not change:** the 24 October rule and any availability code.
- **Revert:** Babin names another option, and the rule is written again as a new ruling; UX-P26 follows it.
- **Code site:** none.

## R-8.13 — Five payment buttons, no Card; eSewa and Khalti by a second tap (O-21)

- **Question asked:** "Payment method picker: keep the seven distinct labels (Bank Transfer · Cash · Fonepay · eSewa · Khalti · Card · Cheque) or cut to T3-15's four buttons (Cash · Bank transfer · Fonepay · eSewa/Khalti)?" Default: seven kept. The register's TODO also asked where Card and Cheque would go if the list were cut.
- **Babin's answers, in chat:** for the picker, "cut to four, plus Cheque" (his first reply, "2 and cheque", was clarified to this); for eSewa and Khalti, "one button, then a second tap to choose eSewa or Khalti (Recommended)"; for Card, "no card payments".
- **Reading:** The picker shows five large buttons: Cash · Bank transfer · Fonepay · eSewa/Khalti · Cheque. Tapping eSewa/Khalti asks eSewa or Khalti, so the saved payment still says which wallet the money arrived in. There is no Card button, because there are no card payments. The labels written to `payments.notes` do not change. The eSewa/Khalti path takes one tap more than the others, so the four-tap budget of T3-15 is counted on that path; if it is over four, card T3-15b records a TODO(decision) and is not marked done.
- **Not decided:** whether a repeat client's wallet is pre-selected in the second question. It is O-44 (`docs/OPEN_DECISIONS.md` §21; `PLAN.md` §4.2), and it stays open.
- **Changes:** card T3-15b (lane C, Codex-2) builds the five-button picker; it is written, not started. Recorded in `PLAN.md` §4.2 (O-21 and the new O-44), `docs/OPEN_DECISIONS.md` §21, `docs/plans/T3_BOOKING_MONEY.md` and the prompt index.
- **Does not change:** no payment is removed, edited or re-labelled. Payments already recorded as Card keep their label and still show it (Laws 3 and 4). No database change and no migration.
- **Revert:** Babin names the seven-label picker or another option. Then T3-15b is withdrawn or rewritten, and §21 is opened again. Putting the Card button back is one entry in the picker's list.
- **Code site:** none in this ruling. When T3-15b is built, it replaces the `TODO(decision) O-21` comment at `src/modules/finance/modals/RecordPaymentModal.tsx` (lines 140 to 144) with a `// RULING 2026-12-08: R-8.13` comment.

## R-8.14 — The other 82 pages get the new look and keep their layout (O-34c)

- **Question asked:** "The 82 pages the skin never designed (Reports 23, Inventory 12, Finance 6, Rentals 6, Tools 6, Clients 5, Operations 4, Intelligence 3, and 17 single pages): do they take the skin's colours, type and frame and keep their current layout?" Default: yes.
- **Babin's answer:** **"New colours, type and frame, current layout (Recommended)".**
- **Reading:** These pages take the skin's colours, type and frame, and keep their current layout. A page moves to a skin design only when the skin repository supplies one (card T11-10).
- **Changes:** O-34c is answered in `PLAN.md` §4.2, `docs/OPEN_DECISIONS.md` (the O-34 block) and `docs/plans/T11_UI_SKIN.md` (its status line and the T11-10 heading).
- **Does not change:** no page is redesigned by this ruling. Nothing is deleted before its replacement passes (R-7.11).
- **Revert:** Babin names another option, and T11-10 is sized and planned again.
- **Code site:** none now. T11-10 carries its RULING comment when it is built.

## R-8.15 — What gives way on 31 December is decided at the 14 December checkpoint (O-34d)

- **Question asked:** "If the new screens are not all ready by 31 December, what gives way?" The three choices at checkpoint C-1 on 14 December: move the launch; launch with today's screens wherever the new ones are not ready; or cut the amount of skin work. Default: 31 December stays the target and no date change is assumed.
- **Babin's answer:** **"Decide at the 14 Dec checkpoint (Recommended)".**
- **Reading:** No choice is made today. 31 December stays the target until checkpoint C-1 on 14 December. On that day Babin receives the one-page estimate (from the sessions spent on T11-02 to T11-05 and T11-03b, the screens done and left, the days left and the blockers) and chooses one of the three choices.
- **Changes:** O-34d stays open until 14 December. Recorded in `PLAN.md` §4.2, `docs/OPEN_DECISIONS.md` (the O-34 block), `docs/plans/T11_UI_SKIN.md` (its status line and the O-34d paragraph) and `docs/plans/DECEMBER_31_LAUNCH_PLAN.md` (line 18).
- **Does not change:** the 31 December target, the launch date, the Booqable renewal on 18 February 2027, the one month of side-by-side running (R-24.1), and the rule that nothing is deleted before its replacement passes.
- **Revert:** Babin chooses one of the three now. The choice is then written as a new ruling, and the dates follow it.
- **Code site:** none.

## R-8.16 — The Glass theme keeps working on the new colours (O-34e)

- **Question asked:** "The app has Light, Dark and Glass; the skin has Light and Dark. Do all three keep working on the new colours?" Default: all three keep working on the new colours.
- **Babin's answer:** **"Yes, all three use the new colours (Recommended)".**
- **Reading:** Light, Dark and Glass are all kept, and all three take the skin's new colours. Nothing is removed.
- **Changes:** O-34e is answered in `PLAN.md` §4.2, `docs/OPEN_DECISIONS.md` (the O-34 block) and `docs/plans/T11_UI_SKIN.md` (its status line and card T11-02).
- **Does not change:** the contrast check in all three themes that card T11-02 requires (`npm run check:contrast`).
- **Revert:** Babin names another option, and card T11-02's done-when is written again to match.
- **Code site:** none now. T11-02 carries its RULING comment when it is built.
