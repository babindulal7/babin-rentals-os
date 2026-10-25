# Rulings — 25 October 2026 (shared Field)

## One `Field` primitive for label, control, hint and inline error

Source: the shadcn/ui `Field` pattern, re-implemented in the app's inline-style + CSS-variable system (`src/components/ui/Field.tsx`). No shadcn code, no Tailwind: the Tailwind plugin is registered but no app CSS imports it, so Tailwind-class code paints nothing (`Toast.tsx` records the earlier incident).

- **Error and hint are siblings of the `<label>`, never inside it.** The hand-wired `record-field` pattern nested the error `<span role="alert">` in the label, so a screen reader read "Brand *, Brand is required" as the control's *name*. They are now the control's *description* (`aria-describedby`, error first, then hint).
- **Hint stays visible beside an error.** The format is what fixes the error. (`Input`/`Select` still replace the hint with the error; unchanged, not migrated here.)
- **`required` is `aria-required` on the control plus a hidden asterisk.** The old literal `" *"` in the caption text became part of the accessible name; AddBundle's star carried `aria-label` on a bare span, which most assistive tech ignores.
- **Caption type is one style:** `--t-meta`, weight 600, `--text2` (`--t-th` with `compact`, which AddBundle keeps). The equipment editor's captions were weight 400; they are 600 now, matching its own media/tracking captions, `Input` and AddBundle. Checkbox captions (`orientation="inline"`) stay weight 400 / `--text`.
- **`group` replaces the orphan `<label>`.** "Equipment Media & Thumbnail" and "Tracking mode" were `<label>` elements with no control; they are `role="group"` named by their caption. AddBundle's `FieldBlock` is the same thing.
- **Message ids keep the `${id}-error` convention** (`record-brand-error`), which `RecordForm.test.tsx` and `focusRecordField` already depend on.
- **Invalid colour is the second signal.** `field.css` turns the control's border `--danger` on `aria-invalid="true"`; the message always carries an icon and text (Law 11).

Small adjacent fixes made in the same files:
- The three unit-table cell controls (serial number, condition, warehouse) had no accessible name; they now carry `aria-label` with the unit number.
- `errors.purchase_date` already forced the Purchase section open (`forceOpen`) but was never drawn; it is passed to `DateField`, which draws its own message.

Not decided, not built: a *horizontal / responsive* orientation (label beside the control at tablet and desktop). It would change every form's density; it needs Babin's call and a tap-budget check (R-39).

Changed at: `src/components/ui/Field.tsx`, `field.css`, `__tests__/Field.test.tsx`, `ui/index.ts`, `modules/inventory/AddBundle.tsx`, `components/records/EquipmentRecordEditor.tsx`. Revert = restore `AddBundle`'s three private helpers and the equipment editor's `<label className="record-field">` blocks from git history; delete the three new `Field` files and the barrel line.
