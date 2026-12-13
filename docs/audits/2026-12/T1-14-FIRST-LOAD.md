# T1-14 · First-load size (Stage 2.5, 12 Dec 2026)

Production build (`npx vite build`) on `main` at `aed79486`, measured from the
files `index.html` loads before the first screen can draw. Gzip -9 sizes.

## Before and after

| | Before | After | Change |
|---|---:|---:|---:|
| First-load files, raw | 2,235,929 B | 1,426,492 B | −36% |
| First-load files, gzip | 618,302 B | 386,759 B | −37% |
| `main` chunk, raw | 763 kB | 565 kB | −26% |
| QR library (`vendor-qrcode`, 112 kB gz) on first load | yes | no | |
| Animation library (`vendor-gsap`) on first load | yes | no | |
| PDF code (`app-pdf`) on first load | yes | no | |

The scanner (`vendor-scanner`) and the Calendar were already lazy before this
change and stay off the first load.

## What caused it

1. **gsap.** `vite.config.ts` sent any module whose path contained `react` to
   `vendor-react`. That matched `@gsap/react`, which imports `gsap`, so
   `vendor-react` pulled `vendor-gsap` onto every page. gsap is only used by the
   marketing page. Fix: check gsap first and match React by package path.
2. **PDF and QR.** `App.tsx` → `OperationsWorkspaceContext` imported
   `OperationsShell` statically. The shell pulls every rentals action menu,
   `documentShare`, `exportPdf`, `generatePdf` and `@zxing/library`. The shell
   only opens when someone picks a booking. Fix: `React.lazy` for the shell.
3. **Forced `app-pdf` chunk.** The `manualChunks` rule for `src/lib/pdf/` pulled
   shared app code into `app-pdf`, so `main` had to load it. Rule removed; PDF
   code now ships with the screens that print.

## Still to do (Babin)

The card's budget is the first usable screen in under 3 s on 4G, measured on
the real devices. That needs the counter PC, the iPhone 17 Pro and the M4 iPad
Pro, once this is merged and deployed to staging:

1. Open Chrome, press F12, choose **Network**, set throttling to **Fast 4G**,
   tick **Disable cache**.
2. Load the staging sign-in page, sign in, then reload Today.
3. Note the **Finish** and **DOMContentLoaded** times at the bottom of the
   Network tab, and when Today first shows bookings.
4. Write the three numbers here, one row per device.

| Device | DOMContentLoaded | Finish | Today shows bookings |
|---|---|---|---|
| Counter PC | | | |
| iPhone 17 Pro | | | |
| M4 iPad Pro | | | |
