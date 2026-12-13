# src/marketing

The public marketing site: the landing page and a public gear catalogue preview. Like
[`../booking/`](../booking/README.md), it is **not** part of the staff operations app.

## It is its own Vite entry

| | |
|---|---|
| HTML document | [`../../marketing.html`](../../marketing.html) (mount point `#marketing-root`) |
| Script | [`main.tsx`](main.tsx), which renders [`MarketingPage.tsx`](MarketingPage.tsx) |
| Registered in | [`../../vite.config.ts`](../../vite.config.ts), under `build.rollupOptions.input` |
| Styles | [`marketing.css`](marketing.css) (Tailwind) and [`design-tokens.css`](design-tokens.css) |

## Why the isolation matters

`marketing.css` pulls in Tailwind with its reset. The staff app's stylesheet does not use Tailwind,
and a number of its components carry utility class names that currently match nothing. If Tailwind
reached the staff document it would silently restyle them. A separate HTML document cannot leak CSS
into the app, so keep it that way: do not import `marketing.css` from anywhere else, and do not
import staff screens into this folder. The full reasoning is in the header comment of
`marketing.css`.

## Files

| File | What it is |
|---|---|
| `MarketingPage.tsx` | The page. |
| `PublicGearCatalogue.tsx` | The public catalogue section. |
| `publicCatalogueData.ts` | The data it shows. Its own comment says these are prototype records, not server-authoritative inventory. |
| `main.tsx` | Entry. Also forwards an old `#my-bookings` link to `/booking#/my-bookings`. |
| `__tests__/` | Catalogue test. |

It reuses a few pure helpers from [`../lib/`](../lib) (Nepali/AD dates, money, rental days).

## How it is built and deployed

| Command | Output | Marketing is... |
|---|---|---|
| `npm run build` | `dist/` | One of three entries (`vercel.json` and the `Dockerfile` run this). |
| `npm run build:client` | `dist-client/` | The site root: `scripts/finalize-site-build.mjs` copies `marketing.html` to `index.html`. Shipped together with booking. |
| `npm run build:staff` | `dist-staff/` | Not included. |

For the hosting plan see
[`../../docs/verification/CLOUDFLARE_TWO_SITE_BUILD_PREPARATION_2026-11-23.md`](../../docs/verification/CLOUDFLARE_TWO_SITE_BUILD_PREPARATION_2026-11-23.md)
and [`../../docs/runbooks/CLOUDFLARE_PAGES_HOSTING_SETUP.md`](../../docs/runbooks/CLOUDFLARE_PAGES_HOSTING_SETUP.md).
Current deployment status is not recorded here; see
[`../../docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md) and [`../../PROGRESS.md`](../../PROGRESS.md).

## Working on it locally

```
npm run dev          # then open /marketing.html on the dev server
npx vitest run src/marketing
```
