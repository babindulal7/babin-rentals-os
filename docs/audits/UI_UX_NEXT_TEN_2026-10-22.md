# Next ten UI/UX problems (11–20) — 22 October 2026

Dated snapshot, not a living spec (`docs/00_READ_FIRST.md` Rule 3). Follows `UI_UX_TOP_TEN_2026-10-22.md` (#1 and #5 since fixed; #2–4, #6–10 still open). #11, #12 and #13 below were fixed the same day (RULINGS-2026-10-22 R-22-3), and #16 and #17 later that day (R-22-4), and #15 on 23 Oct (R-22-5); #18 and #19 on 26 Oct (R-26-3, with exceptions listed in RULINGS-2026-10-26). Method: the mock-mode build with those two fixes, driven as demo Owner. This pass covered what the first one did not: dark theme (contrast scan of 8 routes), keyboard (real Tab presses on Today), phone width on Today and Operations, Crew, Calendar, Inventory, Clients, and a booking detail page.

Not counted: July-anchored mock data (everything looks overdue); 25 low-contrast hits on Crew and one on Settings, which on inspection were my script misreading table and avatar backgrounds; the Operations rows, which are clickable but do contain real links.

| # | Problem | Evidence | Where |
|---|---|---|---|
| 11 | **Booking and client IDs are too faint in dark theme.** The ID badge text is `--primary` (#386af7), the fill colour, not the text-safe `--primary-text` (#7ea2ff). 3.78:1 at 13px, under 4.5. Every `#902`-style link in Rentals (20 rows) and Clients (25+) is affected. Same family of fault as #1. | Computed colour vs background, dark theme | `src/components/ui/module-shell/module-shell.css:431` |
| 12 | **"Resolve in Operations" is unstyled in dark theme.** The overdue banner button uses the `ui-button` classes with no background, so the browser's grey (240,240,240) shows behind light-orange text: 1.9:1. | Computed style, dark theme | `src/modules/today/Today.tsx:940-952` |
| 13 | **Tab count chips are too faint.** White 11px text on a 22%-white overlay: 3.19:1 in dark, 3.97:1 in light (Rentals "120", Clients "40"). | Computed style, both themes | `.module-filter-bar__tab-count` |
| 14 | **Dates and times are written five ways.** Today `16/7/2026 · 06:00 AM`; Operations `3/7/2026 · 06:00` (24-hour, no Nepali date); Rentals `18 Jestha 2083` over `1 Jun 2026 06:00 AM`; booking detail `1/7/2026, 06:00 AM`; New Rental inputs `09:00`. Numeric day/month is ambiguous, and a booking changes its look between screens. | Screens read at 1440px | Operations queue rows, Today cards, booking detail |
| 15 | **Operations stage tabs clip on a phone with no cue.** "Handover" is cut mid-word; Return, Reset and Cases are off-screen. Same pattern as the New Rental step tabs (#10). | 375px screenshot | Operations queue tab strip |
| 16 | **Today's day switcher breaks on a phone.** "Next 7 Days" wraps onto three lines and the date dropdown shows only "T…". | 375px screenshot | Today day control |
| 17 | **The booking's own name is cut off in the header.** On a booking detail page at 1440px the title `888 · Dhaulagiri Weddings Pvt.` gets 51px; the search box and buttons take the rest. | `scrollWidth` > `clientWidth`, width 51px | booking detail header |
| 18 | **Too many keyboard stops on Today.** 162 links and 471 focusable controls. Each card has two links to the client and two to the booking, plus Handover and More: six stops a card. A skip link exists, so this is not a missing-skip-link problem. | Tab presses; link `href` counts | Today booking card |
| 19 | **The same thing is shown twice on one screen.** Crew Assist has "Assign Crew" in the header and again in the page; its summary line repeats the three KPI cards. Today's banner says "48" twice. Operations shows "Today & Overdue (86)" and a "86 Overdue" chip. | Screenshots | Crew, Today, Operations |
| 20 | **Booking detail is one long page with overlapping sections.** 14 headings in a single scroll; "Crew & Transport" and "Transport & Delivery" overlap, and "Quick Actions" appears twice. | Heading list | booking detail |

Fix order by cost: #11, #12 and #13 are one-rule changes in shared CSS or one button; #14, #15, #16, #17 are layout or formatter work; #18, #19, #20 are content-structure decisions the owner may want to rule on first.

Not checked: glass theme, Settings and Tools beyond a heading scan, any real phone or tablet, the hosted build, screen readers.
