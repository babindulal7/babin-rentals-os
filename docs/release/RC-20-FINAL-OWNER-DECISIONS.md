# RC-20 — decisions for Babin (22 Dec 2026)

Seven decisions he asked for, then three more found during the work. Babin answered 1 to 8 on 22 Dec (`RULINGS-2026-12-22-trial.md`): the recommended option each time, except 8, where he chose 8 characters and a lockout built before public launch. On 9 he chose the recommended option. On 10 he chose to show the day rate (0343). None is open. "Today" describes the candidate before those answers.

## 1. RC19-3 — Warehouse and client ID
- **Question:** May Warehouse see the ID type and the last four ID digits (`online_profiles_v`)?
- **Today:** yes, masked.
- **Options:** (a) keep masked view; (b) remove both fields from Warehouse.
- **Recommended:** (b). Matches "floor roles read no client ID" (O-75) and stricter-wins.
- **Operations:** the counter or a Manager checks ID at handover.
- **Security:** less client identity data on the floor.

## 2. RC19-4 — which bookings floor staff can attach evidence to
- **Question:** Only bookings they work on, or any booking in their branch?
- **Today:** any booking in their branch (0332).
- **Options:** (a) branch; (b) only their own jobs.
- **Recommended:** (a) for the trial. (b) needs a job-assignment feature that does not exist.
- **Operations:** (a) no change; (b) someone must assign staff to every booking.
- **Security:** (a) a floor login can attach files to a booking it did not work; the audit shows who.

## 3. RC19-5 — should reading evidence be limited by branch (including Driver)?
- **Today:** no branch limit added to reads.
- **Options:** (a) leave; (b) limit reads to own branch.
- **Recommended:** (a) for the one-branch trial; (b) before a second branch opens.
- **Operations:** (b) cross-branch help needs a Manager.
- **Security:** (a) a signed-in staff member can read other branches' evidence.

## 4. RC19-6 — online refund amounts
- **Question:** Owner only?
- **Today:** Owner, Admin, Manager, Accounts (0260).
- **Options:** (a) keep; (b) Owner only.
- **Recommended:** (b), the same as deposit release.
- **Operations:** refunds wait for the Owner.
- **Security:** one person can move money out, not four roles.

## 5. RC19-7 — expense approval with no approver set
- **Question:** Fall back to Owner only?
- **Today:** nobody can approve their own expense (0333); no approver setting exists.
- **Options:** (a) Owner only; (b) keep any permitted role except the person who raised it.
- **Recommended:** (b) for the trial, (a) once an approver setting exists.
- **Operations:** (a) every expense waits for the Owner; the Owner's own expense cannot be approved.
- **Security:** (b) already needs two people.

## 6. RC19-8 — thresholds and branch rules for money
- **Question:** Which amounts need a higher approval, and do branches differ?
- **Today:** deposit release Owner only; purchases from Rs 50,000 Owner only (0334); no other threshold, no branch rule.
- **Options:** (a) add none for the trial; (b) you name amounts per action.
- **Recommended:** (a), then decide from the trial's real amounts.
- **Operations:** no change.
- **Security:** other money actions rely on role only.

## 7. Signature "Type" option
- **Question:** May a typed name count as a signature?
- **Today:** no. The "Type" button is removed (RC-20 item 4). The database requires an image; it cannot tell a drawing from text rendered as an image.
- **Options:** (a) drawn only; (b) bring Type back for the receiver.
- **Recommended:** (a).
- **Operations:** the receiver must draw on a screen.
- **Security:** (b) lets staff type the client's name for them.

## 8. Password rule — your two answers disagree
- **Today:** 8 characters, one letter and one number (kept provisionally, as you asked). Your later 22 Dec answer was 12 characters with upper, lower, number and symbol (`docs/OPEN_DECISIONS.md`, O-78).
- **Protections checked:** the 30-minute lockout after 5 wrong tries that the policy names is **not built**; 90-day expiry is not built; two-step sign-in can be enrolled but is not required; no captcha; local config allows self sign-up (`enable_signup = true`). Hosted Auth settings were not read or changed.
- **Options:** (a) 12-character rule; (b) 8 characters, and build the lockout before public launch.
- **Recommended:** (a). It needs no new code and the lockout is missing.
- **Operations:** (a) some staff need a new password.
- **Security:** 8 characters with no lockout is the weaker choice.

## 9. Your own purchase of Rs 50,000 or more
- **Today:** it needs an Owner to approve and nobody may approve their own, so with one Owner it cannot be approved.
- **Options:** (a) keep refused; (b) allow the Owner to approve their own with a typed reason in the audit record.
- **Recommended:** (a) for the trial, since Booqable stays authoritative.
- **Operations:** (a) such a purchase is recorded outside the app, or a second Owner account for a real second person approves it.
- **Security:** (b) removes the two-person check on the largest purchases.

## 10. Coordinator and the crew day rate
- **Today:** hidden from Coordinator (changed with the crew pay leak fix, 0340).
- **Options:** (a) keep hidden; (b) show the day rate to Coordinator, but never TDS or net pay.
- **Recommended:** (a), unless the Coordinator needs it to quote crew.
- **Operations:** (a) Coordinator asks a Manager for a crew member's day rate.
- **Security:** (b) shows what each crew member is paid per day.
