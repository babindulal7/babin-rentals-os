# packages/

Shared code that is kept outside `src/`. Today there is one package.

## design-tokens

`@babin-rentals/design-tokens` (private, version 0.1.0): a single TypeScript file,
`design-tokens/src/index.ts`, exporting the colour palettes (light, dark, high contrast), spacing,
fonts, radii, shadows, z-index, transitions, breakpoints, layout and status values, plus a combined
`tokens` object.

| File | What it is |
|---|---|
| `design-tokens/package.json` | Package manifest; `main` and `types` point straight at `src/index.ts`. Has `build` and `dev` scripts that run `tsc`. |
| `design-tokens/tsconfig.json` | Compiler settings for that package. |
| `design-tokens/src/index.ts` | The tokens. |

### How the app finds it

It is **not** an npm workspace: the root `package.json` has no `workspaces` entry. Instead two
aliases point the name at the source file, so no build step is needed:

- `tsconfig.json` (`paths`)
- `vite.config.ts` (`resolve.alias`)

### Who uses it

Only `src/marketing/MarketingPage.tsx` imports it (`import { tokens } from '@babin-rentals/design-tokens'`).
The staff app does not: its theme lives in `src/styles/theme.css`, and a comment at the top of that file
says the two token sets share only the brand gold and the rest is copied by hand and must be kept in sync.
`src/marketing/design-tokens.css` (headed "Auto-generated from @babin-rentals/design-tokens") holds the same values as CSS custom properties for the marketing page. When you change a colour, spacing or type value, check all three places.

Design rules (what the tokens should be) are in [`../docs/DESIGN_DIRECTION_SPEC_v4.2.md`](../docs/DESIGN_DIRECTION_SPEC_v4.2.md)
and [`../docs/UI_UX_RULES.md`](../docs/UI_UX_RULES.md).
