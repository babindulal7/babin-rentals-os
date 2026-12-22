# Rulings - 22 December 2026, the 31 December trial candidate

Babin's answers, chosen from options on 22 Dec 2026.

| # | Ruling | Changed where | Revert |
|---|---|---|---|
| RC19-1, RC19-2 | **The trial candidate is `rc19` plus the 21 December changes (R-1221.x) and the newest integration commits.** | Branch `claude/trial-candidate-20261222`. | Delete the branch; no source branch was changed. |
| RC-X | **Four extras are included:** the payment dropped-network fix, the counter screen fixes, the security patch (PR #689) and staff profiles. | Same branch. | Revert that merge commit. |

Engineering notes, not rulings:

- R-1222.4 names the security migration `0328`. On this line the same patch is `0329`, so the `0328` copy
  was left out. Its two extra revokes are `0335`. Staff profiles, written as `0329`, is `0336`.
- Where PR #689 predates the 21 December answers (password length 8, rider token in the request body
  only), the 21 December answers stand.
- `5d2ffcff1` (measured cockpit counts) was taken from `proposal/release-rc-20261221`; the rest of that
  branch was not. RC-17 is not included: its branch is not on GitHub.

## RC-20 (his list of 22 Dec, 19:30)

- **Own purchase requests (item 3):** the person who raised a request never approves, orders or receives it, on any write path (0337). No exception exists. With one Owner, the Owner's own request of Rs 50,000 or more cannot be approved by anyone; that is put to him with the open decisions.
- **Signatures (item 4):** Receiver, Driver and Returning person need a drawn image uploaded by the signed-in person for that booking; equipment does not go On Rent without the Receiver's (0338). Warehouse staff still confirm by their own login. No ruling approving a typed signature was found (T2-02 asks for a drawn one), and RC-20 item 4 says a typed name must not satisfy the policy without his approval, so the "Type" option is removed from the sign window pending his answer. Revert = restore the two-way selector in `SignOnGlassModal.tsx`.

- **Crew pay leak (found during RC-20, 22 Dec):** Warehouse, Technician, Driver and Coordinator logins could read crew TDS, net pay and notes from the base tables. 0340 closes it under the existing Law 6 and K-a; 0341 adds the missing audit row on payment reversals (P6). To confirm with Babin: Coordinator also no longer sees the crew day rate in the booking view (stricter reading, B-1). Revert = `supabase/rollbacks/0340_revert.sql`, `0341_revert.sql`.

## RC-20 owner decisions (Babin, 22 Dec 2026, by multiple choice)

- **RC19-3:** Warehouse reads no client ID type or last four digits (0342).
- **RC19-4:** floor staff attach evidence to any booking in their branch. No change.
- **RC19-5:** no branch limit on evidence reads for the one-branch trial. Revisit before a second branch.
- **RC19-6:** only the Owner records an online refund (0342).
- **RC19-7:** any permitted role except the person who raised the expense approves it. No change.
- **RC19-8:** no new money thresholds or branch rules for the trial.
- **Signature:** drawn only.
- **Password:** 8 characters, a letter and a number, **plus the 30-minute lockout, which must be built before public launch**. This supersedes the 12-character answer (O-78) for now.
- Revert of 0342 = `supabase/rollbacks/0342_revert.sql`.
- **Owner's own purchase of Rs 50,000 or more:** stays refused for the trial; recorded outside the app. No change.
- **Coordinator and the crew day rate:** stays hidden (0340). No change.
- **Correction, same day:** Babin then ruled that **Coordinator sees the crew day rate** ("Show the day rate"), never TDS, net pay or payout notes. 0343. This replaces the line above about the day rate. Revert = `supabase/rollbacks/0343_revert.sql`.
