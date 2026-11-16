# Design Note: Graphite/Paper Repaint and Glass Removal (Card 5, G-1, G-2, G-3, G-4)

**Date:** 2026-11-10  
**Authority:** `RULINGS-2026-11-10-design.md` (§G-1, §G-2, §G-3, §G-4), `AGENT_PROMPTS-2026-11-10-design.md` (Card 5)  
**Status:** Step 0 — Design Note for Owner (Babin) Review before Step 1 implementation  
**Prerequisite:** PR #128 (Card 3: UI clean-up) merged into `main`

---

## 1. Executive Summary & Core Rules

1. **Buttons become Graphite / Paper (G-1, G-3):**
   - **Light mode:** Primary button fill becomes Graphite `#181A1F` with white text `#FFFFFF`.
   - **Dark mode:** Primary button fill becomes Near-white Paper `#F3F4F6` with dark text `#111215`.
   - Hover and pressed states step one surface deeper; disabled state remains neutral with explanatory reason.
2. **`--primary` stays Blue (Law 10 / G-1):**
   - `--st-primary-bg: var(--primary)` powers the canonical blue status chips for **Booked**, **Reserved**, and **Issued**.
   - Therefore, `--primary` (`#2456d6` light / `#386af7` dark) is **NOT** changed to graphite. Only button tokens (`--btn-primary-*`) change.
3. **Sidebar Navigation becomes Neutral Grey (G-4):**
   - Active navigation item background (`--nav-active-bg`) transitions from emerald green (`#ecfdf5` / `rgba(16,185,129,0.12)`) to neutral grey (`#F1F2F4` light / `#23262C` dark).
   - Active navigation label is bold (`font-weight: 600`) with high-contrast text (`var(--text)`).
   - **No green remains in the sidebar navigation.**
4. **Complete Glass Removal (G-2):**
   - `glass` and `glass-light` theme modes, toggles, settings options, and `[data-style='glass']` styles are removed.
   - Saved `glass` preferences cleanly migrate to `dark` and `glass-light` to `light`.
   - `high-contrast` theme is preserved untouched.

---

## 2. Complete Inventory of Affected Tokens

### 2.1 `--btn-primary-*` (Action Verbs)

| Token | Theme | Current | Target (Graphite / Paper) | Role / Usage |
|---|---|---|---|---|
| `--btn-primary-bg` | Light | `#2456d6` (Blue) | `#181A1F` (Graphite) | Primary CTA fill (Confirm, Save, Record Payment, New Rental) |
| `--btn-primary-fg` | Light | `#ffffff` (White) | `#FFFFFF` (White) | Primary CTA text / icon |
| `--btn-primary-bg` | Dark | `#386af7` (Blue) | `#F3F4F6` (Paper) | Primary CTA fill in dark mode |
| `--btn-primary-fg` | Dark | `#ffffff` (White) | `#111215` (Near-black) | Primary CTA text / icon in dark mode |
| `--hover-button` | Light | `#1e49b8` | `#2D3139` | Hover state for primary button |
| `--hover-button` | Dark | `#2f5ce0` | `#E5E7EB` | Hover state for primary button in dark mode |

### 2.2 Surface, Canvas, Border & Text Tokens

| Token Role | Semantic Token | Current Light | Target Light | Current Dark | Target Dark |
|---|---|---|---|---|---|
| Canvas | `--bg` | `#f4f4f5` | `#F7F7F8` | `#09090b` | `#090A0D` |
| Surface / Card | `--surface` / `--card` | `#ffffff` | `#FFFFFF` | `#18181b` | `#17191D` |
| Nested Surface | `--surface-2` / `--card2` | `#f4f4f5` | `#F1F2F4` | `#27272a` | `#23262C` |
| Structural Border | `--border` / `--border-subtle` | `#e4e4e7` | `#D8DBE0` | `#27272a` | `#3A4049` |
| Input Outline | `--input-border` | `#d4d4d8` | `#7D8591` | `#3f3f46` | `#858D99` |
| Primary Text | `--text` | `#09090b` | `#17191D` | `#fafafa` | `#F7F8FA` |
| Secondary Text | `--muted` / `--text-2` | `#52525b` | `#545C67` | `#a1a1aa` | `#B0B7C2` |
| Focus Ring / Link | `--focus-ring` / `--link` | `#2456d6` | `#2456D6` | `#386af7` | `#8DB7FF` |

### 2.3 `--nav-active-*` (Sidebar Navigation)

| Token | Theme | Current | Target | Reason |
|---|---|---|---|---|
| `--nav-active-bg` | Light | `#ecfdf5` (Emerald) | `#F1F2F4` (Neutral Grey) | Ruling G-4: Remove emerald tint from nav |
| `--nav-active-accent` | Light | `#2456d6` (Blue) | `#17191D` (Neutral Dark) | High-contrast label indicator |
| `--nav-active-bg` | Dark | `rgba(16,185,129,0.12)` | `#23262C` (Neutral Dark Grey) | Ruling G-4: Remove emerald tint from nav |
| `--nav-active-accent` | Dark | `#6b95fc` (Light Blue) | `#F7F8FA` (Neutral Near-white) | High-contrast label indicator |

---

## 3. Audit of `--primary` Non-Status Fills

Per Card 5 Step 0 instructions, here is the full catalog of non-status, non-link, non-focus-ring uses of `--primary` across the codebase:

| Location | Usage | Current Implementation | Target Recommendation | Question for Babin |
|---|---|---|---|---|
| `src/styles/ui-v2.css:310-330` | Checkbox & Radio checked state | `background: var(--primary); border-color: var(--primary)` | **Keep blue focus/selection** (`#2456D6`) or adopt **graphite fill** with white check? *(Recommendation: Keep blue for active input controls to clearly distinguish selection from neutral borders)* | Confirm checkbox color: Blue (default) or Graphite? |
| `src/styles/ui-v2.css:570` | Progress Bar indicator (`.ui-progress-indicator`) | `background: var(--primary)` | **Keep blue** or use **neutral high-contrast fill**? *(Recommendation: Blue for active in-progress states)* | Keep blue for progress tracks? |
| `src/styles/ui-v2.css:741` | Slider Range Track accent (`.ui-slider-range`) | `background: var(--fs-accent, var(--primary))` | **Keep blue** for interactive slider range | Keep blue for sliders? |
| `src/styles/theme.css:222, 374` | Active table row highlight (`--active-row`) | `color-mix(in srgb, var(--primary) 10%, var(--card))` | **Keep blue tint (10%)** — provides soft visual cue for selected rental/inventory row | Keep 10% blue tint for active table row selection? |
| `src/modules/today/ProgressSummary.tsx:44` | KPI Metric Highlight text | `color: 'var(--primary)'` | **Keep blue** (accent for operational metrics) | Keep blue metric accent? |

---

## 4. Single Color Authority Consolidation

- Today, surface overrides sit in `src/styles/preset-black-light.css`.
- In Card 5 Step 2, `preset-black-light.css` will be cleanly folded into `src/styles/theme.css`, eliminating duplicate styling overrides and establishing `theme.css` as the single authoritative styling source.
- `scripts/check-contrast.cjs` will be updated to audit the new unified graphite/paper tokens and assert WCAG AA (≥ 4.5:1 for text, ≥ 3.0:1 for structural UI) across both light and dark themes.

---

## 5. Next Steps

1. Owner (Babin) reviews this design note and confirms non-status fill recommendations (Section 3).
2. Upon Babin's approval and PR #128 merge, Card 5 executes in Lane B.
