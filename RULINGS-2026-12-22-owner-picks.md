# Rulings - 22 December 2026 (owner picks R-1222.11 to R-1222.15)

Babin answered "Use all five picks" on 22 Dec 2026 (Kathmandu time) to the five open rulings in the
21 Dec RC audit (`SIX-RULINGS.md`, delivered as a file). Each ruling below is the pick as it was
written there, accepted as written. Logged here, in `PROGRESS.md` and at each code site (B-2).

Two items that were already ruled earlier (T9-02, W65) were also built in this round. They carry
no new ruling and are listed at the end so the change can be traced.

| # | Ruling | Changed where | Revert |
|---|---|---|---|
| R-1222.11 | **The staff password minimum is 12 characters**, matching `supabase/config.toml` and O-78. PERMISSIONS said 8. | `docs/PERMISSIONS.md` password policy line. No code changed (the config already says 12). | Set the PERMISSIONS line back to 8 and lower `minimum_password_length` in `supabase/config.toml`. |
| R-1222.12 | **An Extend Rental that clashes with several later bookings needs one Manager decision for each clashing booking.** One decision no longer covers every clash. | Migration `0340`; `src/actions/rentals/extendRental.ts` (`clashingBookingIds`); `ExtendRentalModal.tsx`; lifecycle L155. | Re-apply the 0241 bodies of `extend_booking` and `record_extension_clash_decision`; send one id again from the action. |
| R-1222.13 | **On a partial return of quantity stock, damaged units count as returned, and the damage blocks closing the rental until it is dealt with.** | **Ruled, build stopped.** The database cannot record damage on quantity stock today: `damage_findings.unit_id` is NOT NULL (0003) and the return-hold release counts only good condition. Recording it needs a schema change and three answers, filed as O-99 in `docs/OPEN_DECISIONS.md`. | Nothing to revert. |
| R-1222.14 | **A Booqable hold is keyed by order, planning, product and unit,** so two plannings for the same product on one order are two holds. *Reconciled with O-93 (R-1222.5, PR #687) on 22 Dec: lines of one planning, or of no planning, are still summed into one hold with their line IDs as `0335` does; 0341 only adds the planning id to the sync key. The held total is the same either way.* | Migration `0341` (`booqable_planning_id` column, unique key, sync supersedes legacy rows); lifecycle L156. | Drop the index and column; re-apply the 0311 `sync_external_holds`. |
| R-1222.15 | **The Crew TDS report shows TDS recorded on paid payouts and TDS estimated on unpaid ones as two separate figures, with separate estimate rates: 1.5% for staff crew and 15% for freelance crew (O-5).** A blank staff rate never borrows the freelance rate. Both rates stay blank until the accountant confirms them (O-5). | Migration `0342` (settings key `crewPayoutTdsPercentStaff`); `settingsStore.ts`, `settingsRegistry.ts`, Settings > Financial; `crewTdsReport.ts`; `CrewTdsReport.tsx`; Crew Booking rail note. | Re-apply the 0293 settings functions; remove the staff key; restore the single "TDS Withheld" column. |
| T9-02 (built) | Already ruled. Staff availability (unit and quantity) and the public calendar count active Booqable holds. | `src/lib/queries/availability.ts`; migration `0343`; lifecycle L157. Scheduling the sync is still not built. | Remove `readExternalHolds` calls; re-apply the 0255 public function. |
| W65 (built) | Already ruled (RULINGS-2026-10-26-workflow.md, with R-22.3 whole rupees). The online cart, payment link page and `submit_booking_request` use the tiered advance (full amount up to Rs 5,000; Rs 5,000 up to Rs 10,000; 50% above) and whole-rupee VAT. | `pricingPipeline.ts` (`onlineRequestTotals`, `advanceRuleLabel`); `CartDrawer.tsx`; `PaymentLinkPage.tsx`; migration `0344`; lifecycle step L-booking-request. | Re-apply the 0307 body; restore the 50% label. |

**Applying on live.** Migrations 0340 to 0344 are written and verified locally only. Applying them
on the live Supabase project is Babin's separate action after the backup step (N-5).
