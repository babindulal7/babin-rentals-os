# Browser verification — 20 Dec 2026

## What this is and is not
**Local mock build only** (this branch, `vite --mode mock`, built-in browser, demo Owner seat, synthetic data). It is **not** the signed-in review environment. The review site (`trial-review.babin-rentals-app.pages.dev`) is behind Cloudflare Access; I reached its sign-in page and cannot sign in as the owner. **Authorized-environment tests of OS-BUG-01/02/03 are therefore NOT done.** No sanitized console or network capture from the review site exists.

## Observed (phone, 375×812 emulation; emulation, not a device)
| Check | Result |
|---|---|
| New Client dialog opens from Add ▸ New Client | Fits the viewport (24–351 px); Save is 44 px tall and fully inside |
| Save with a synthetic name and number | Dialog closed and "Client Created" toast shown (mock write). Before the fix the dialog refused every save |
| Operations popup for booking 842 (Booked), Pack | Footer inside the viewport (16–359 px); Close 44 px, Next 44 px (disabled), Confirm Packing & Next 56 px (disabled), "Still needed: …" hint beside it |
| Console | not captured in this run |

## Not exercised in a browser
The Confirm failure states (refused, held, stale, lost response) and the unavailable cockpit cards were verified in jsdom only (9 + 14 tests); tablet and desktop widths; WebKit; Playwright; any physical iPhone, Android or iPad; the Today cockpit with live data.
