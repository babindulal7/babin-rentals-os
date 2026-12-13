# Floor bug list and triage sheet (parallel run, 31 Dec 2026 to Booqable switch-off)

Plan step 4.3 in `FINISH_PLAN_2026-12-12.md`: fix what the floor finds, one small PR per bug.
**Goal: no bug older than 2 days on the open list.**

This sheet sits beside the nightly reconcile sheet,
[TRIAL_2027-01-11.md](TRIAL_2027-01-11.md). A difference there that comes from a defect gets a
row here, and its `FB-` number goes in that sheet's "Defect card or evidence link" column.

Severity follows the pilot classes in
[CUTOVER_DRY_RUN_PROTOCOL.md §7](CUTOVER_DRY_RUN_PROTOCOL.md). Privacy follows §7.2 of the same file.

## 1. How staff report a problem (everyone)

When the OS refuses something, shows something wrong, or a job cannot be finished:

1. Do not work around it. Finish the job in Booqable as usual.
2. Take a screenshot of the whole screen, if the phone or PC allows.
3. Send Babin one WhatsApp message in this shape:

```
OS problem
Booking: BK-2026-0042 (or "none")
My role: Warehouse
Device: counter PC / iPad / my phone
I was trying to: start packing
Screen said: (copy the message exactly, or "nothing")
What happened: the button did nothing
```

नेपालीमा:

```
OS समस्या
बुकिङ नम्बर: BK-2026-0042 (छैन भने "छैन")
मेरो भूमिका: Warehouse
उपकरण: काउन्टर PC / iPad / मेरो फोन
म के गर्दै थिएँ: Start Packing
स्क्रिनमा लेखिएको: (सन्देश जस्ताको तस्तै, केही छैन भने "केही छैन")
के भयो: बटनले केही गरेन
```

**Never put in the report:** a client's phone number, ID number, card or bank details, or a
password. A booking number is enough to find the client.

## 2. Severity

| Class | Means | Examples | Fix by | While it is open |
|---|---|---|---|---|
| **P0** | Wrong money, wrong stock, data lost, a floor role sees money, the app is down | Two bookings get the same item; Warehouse sees a price; a payment disappears | Same day; Babin told within 30 minutes | Stop using the OS for that kind of job; Booqable only. Rollback rules in protocol §6. |
| **P1** | One role cannot finish a normal job | Cannot hand over; return inspection will not save; receipt will not print | Within 2 days | Babin or the desk gives a written workaround. |
| **P2** | Annoying but the job gets done | Wrong label, filter resets, layout off on one screen | Within 2 days, or moved to the January list with Babin's OK | Carry on. |

A difference on the reconcile sheet that came from a defect is at least **P1**, because it breaks
the 14-day streak (R-25.7).

## 3. Triage, every day after the 20:00 reconcile (Claude, about 10 minutes)

1. Read the day's WhatsApp reports Babin forwards and the "Differences" column of the reconcile sheet.
2. For each report: find the booking on staging or live (read only), try to repeat it on
   staging with the same role, and decide one of:
   - **Bug**: add a row in §5 with the next `FB-` number and a class from §2.
   - **Training**: the OS did what it should; add a line to the "Training points" list in §6 for Babin's next staff huddle.
   - **Decision**: the OS follows a rule someone wants changed; add it to `docs/OPEN_DECISIONS.md` for Babin.
   - **Duplicate**: point it at the first row.
3. For each new bug: write the Codex prompt from §4, one bug per prompt and per PR.
4. Mark rows older than 2 days in bold in the morning note to Babin.
5. A bug is **Done** only when its fix is on live and the person who reported it has tried the
   same job again. "Merged" or "on staging" is not done.

## 4. Codex fix prompt (one bug, one PR)

```
You are working on Babin Rentals OS. Fix floor bug FB-<nn> only.

What the floor saw: <role> on <device> tried to <action> on booking <code>.
The screen said "<exact message>". Expected: <what should happen>.
Repeated on staging: <yes, steps / no>.
Suspected place: <file or RPC, if known>.

Rules: read AGENTS.md and CLAUDE.md first. Branch fix/FB-<nn>-<short-name> from main.
Smallest change that fixes it. Add a test that fails before the fix and passes after.
If the fix needs a migration, claim the next number in docs/plans/MIGRATION_LEDGER.md;
never apply it to live. Run typecheck, lint, the affected tests, check:pglite and
check:lifecycle. Open a draft PR titled "FB-<nn>: <short name>" and add a PROGRESS.md entry.
```

## 5. Bug list

Status: **New** → **Repeated** (seen on staging) → **PR open** → **Merged** → **On live** → **Done** (reporter tried again). Also **Not a bug** (with the reason).

| FB | Reported (NPT) | Role · device | Booking | What happened | Class | Status | PR | On live | Age (days) |
|---|---|---|---|---|---|---|---|---|---|
| — | — | — | — | — | — | — | — | — | — |

## 6. Training points (for the next staff huddle)

| Date | Role | Point |
|---|---|---|
| — | — | — |

## 7. Weekly check (Sundays)

- Open P0: must be 0.
- Open rows older than 2 days: list them with the reason for each.
- Count of bugs found and fixed this week.
- Any bug class that keeps coming back: one line on the cause, for the next plan update.
