# Top ten UI/UX problems — 22 October 2026

Dated snapshot, not a living spec (`docs/00_READ_FIRST.md` Rule 3). Method: built the worktree in mock mode, signed in as demo Owner, drove Today, Operations, Rentals, New Rental, Finance at 1440px and New Rental at 375px, and ran a scripted DOM audit (text size, target size, headings) over 10 routes. Light theme only.

Not counted: July-anchored mock data making every return look overdue; a 6–10 s blank screen on cold route load (seen on a `vite preview` server, cause not isolated).

| # | Problem | Evidence | Where |
|---|---|---|---|
| 1 | **Active step tab on New Rental is invisible.** White text on near-white (255,255,255 on 237,243,250, ≈1.1:1). `--st-primary-fg` is an alias of `--on-primary` (text *on* a primary fill), used here as text on a light card. | Computed style at 1440 and 375px | `src/modules/rentals/new-rental-flow.css:48-55`, `src/styles/theme.css:572` |
| 2 | **Why Confirm is blocked is a tooltip.** The reasons sit in `title=`, which touch cannot show. On a phone the primary action is a faded checkmark with no label. | Mobile screenshot | `src/modules/rentals/NewRental.tsx:897-911` |
| 3 | **Rentals table cells overflow.** Pickup/Return text is wider than its cell (156px in 139px) and bleeds into the next column; Client and Items truncate ("7 ite…"); Project Type is "—" on every row. | `scrollWidth` vs `clientWidth` on the first row | `src/modules/rentals/RentalsList.tsx` |
| 4 | **Two screens disagree on overdue returns.** Rentals KPI says Overdue Returns 0; Today lists returns 90+ days late. The KPI reads `getTabCount('Overdue', [])` and the tab bar has no Overdue tab (suspected cause, not confirmed). | Both screens, same session | `RentalsList.tsx:2042` |
| 5 | **Native `alert()` still ships in three places**, against the no-`alert` rule: a failed damage approval, a "report saved" success, a popup-blocked print. | grep | `inventory/DamageTab.tsx:336`, `reports/ReportTemplate.tsx:266`, `lib/printSlip.ts:76` |
| 6 | **Text under 12px.** 10.5–11px on Rentals (30 elements), Inventory (25), Operations (51). | DOM audit | shared meta/ID styles |
| 7 | **Touch targets under the 44px floor.** 63–80 controls under 40px on Today, Operations, Rentals, Inventory, Clients: row checkboxes, booking-number chips, Today/Tomorrow/Next 7 Days. | DOM audit | shared table and segmented-control components |
| 8 | **Today repeats itself.** Date scope appears three times (segment, date dropdown, per-card dropdown); "Today" is the header and the page title; New Rental is in the sidebar and the header Add menu. Rentals puts 3 KPI cards, 7 tabs, sort, view toggle, Sub-Rental and Saved views above the first row. | Screenshots | `TodayPage`, `RentalsList.tsx:2010-2060` |
| 9 | **Page titles are not headings.** Only Rentals of the 10 routes has an `<h1>`; the rest render the title as styled text. | DOM audit | page header component |
| 10 | **New Rental on a phone is cramped.** Header packs 5 icon buttons; step tabs clip at the right edge ("Pricing" cut, Review off screen) with no scroll cue; client search placeholder truncates. | 375px screenshot | `NewRental.tsx:896-940` |

#2 was fixed later the same day (RULINGS-2026-10-22 R-22-4); #4 and #10 on 23 Oct (R-22-5); #9 and the cell overflow in #3 on 26 Oct (R-22-6), and #3's Items truncation the same day (R-26-4).

Fix order by cost: #1 is a one-token change; #5 is three small edits; #2, #3, #6, #7 are shared-component work; #4 needs the Overdue count traced.

Not checked: dark and glass themes, physical devices, hosted build, Operations and Inventory beyond the scripted audit.
