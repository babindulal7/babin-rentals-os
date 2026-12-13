# src/booking

The public online booking site: a client browses the equipment catalogue, checks availability,
fills a cart, signs in or registers, pays, and sees their own bookings. It is **not** part of the
staff operations app.

## It is its own Vite entry

| | |
|---|---|
| HTML document | [`../../booking.html`](../../booking.html) (mount point `#booking-root`) |
| Script | [`main.tsx`](main.tsx), which renders [`App.tsx`](App.tsx) |
| Registered in | [`../../vite.config.ts`](../../vite.config.ts), under `build.rollupOptions.input` |
| Styles | [`booking.css`](booking.css), loaded only by this entry |

The staff app (`index.html` → `src/main.tsx`) and the marketing site
([`../marketing/`](../marketing/README.md)) are separate entries, so each has its own JavaScript
bundle. Booking code may import shared engines from [`../lib/`](../lib) (today: money, the Supabase
client, away mode, store analytics); it must not import staff screens from `../modules/` or
`../pages/` (no non-test file here does; one test imports a staff modal). The public site never
gets staff routes. `scripts/verify-site-builds.mjs` checks the built output of each site: the client
build must have no staff worker files, and the staff build no marketing or booking pages.

## What is where

| Folder | Holds |
|---|---|
| `components/` | The catalogue UI: header, category nav, product card and detail modal, cart drawer, sign-in and profile modals. |
| `lib/` | Public API calls and pure helpers: `catalogueApi`, `clientAuthApi`, `familyOptions`, `publicAvailabilitySafety`, `kathmanduDateDefaults`. |
| `account/` | "My bookings" for a signed-in client. |
| `pay/` | The payment-link page and online payment modal, with `payApi`. |
| `__tests__/` and `*/__tests__/` | Tests, next to the code they cover. |

Product behaviour for this site is specified in
[`../../docs/ONLINE_BOOKING_SPEC.md`](../../docs/ONLINE_BOOKING_SPEC.md). Availability shown to the public comes from a server call; `lib/publicAvailabilitySafety.ts` refuses to show
"Available" unless the whole result is complete and valid.

## How it is built and deployed

| Command | Output | Contains |
|---|---|---|
| `npm run build` | `dist/` | All three entries: staff app, marketing, booking. This is what `vercel.json` and the `Dockerfile` run. |
| `npm run build:staff` | `dist-staff/` | Staff app only. |
| `npm run build:client` | `dist-client/` | Marketing and booking only (no staff app, no service worker). |

`build:client` is the two-site setup: after the Vite build, `scripts/finalize-site-build.mjs`
makes marketing the site root, maps `/booking`, `/book` and `/catalogue` to `booking.html`, and adds
a `404.html` so unknown paths do not fall back to the staff app. The planned hosting arrangement is
described in
[`../../docs/verification/CLOUDFLARE_TWO_SITE_BUILD_PREPARATION_2026-11-23.md`](../../docs/verification/CLOUDFLARE_TWO_SITE_BUILD_PREPARATION_2026-11-23.md)
and [`../../docs/runbooks/CLOUDFLARE_PAGES_HOSTING_SETUP.md`](../../docs/runbooks/CLOUDFLARE_PAGES_HOSTING_SETUP.md).
Whether anything is deployed or live right now is not recorded here; see
[`../../docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md) and [`../../PROGRESS.md`](../../PROGRESS.md).

## Working on it locally

```
npm run dev          # Vite dev server (default port 3000, loopback only)
```

Open `/booking.html` on that server. Tests run with the normal Vitest suite
(`npx vitest run src/booking`).
