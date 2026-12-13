# src/actions

Writes are meant to go through an action in this folder (a few read helpers, such as
`shifts/listShiftHandovers.ts`, sit alongside). A screen calls an action, and the action checks
the role, validates the input, writes, then announces what happened. This is the rule for new
code; a few screens still call the database directly (for example
`src/modules/inventory/DepositSetup.tsx` calls `supabase.rpc`). Do not copy that.

## Layout

```
src/actions/
  core.ts            the dispatcher: createAction, ActionContext, the error classes, capability checks
  recordEditor.ts    the two actions used by the shared record editor (SAVE_RECORD, SAVE_RECORD_SECTION)
  __tests__/         tests for core.ts itself (dispatcher, offline gating) plus a few action tests that sit at the root
  <domain>/          one folder per business area (19 of them, listed below)
    <verbNoun>.ts    one action per file
    index.ts         optional barrel (cases, delivery, deliveryZones, notes, problemReports, rentals, shifts)
    __tests__/       tests for that domain, next to the code
```

| Domain folder | Covers |
|---|---|
| `rentals` | Rental lifecycle: create, confirm, change, extend, pack, hand over, return, cancel, close, collateral |
| `inventory` | Equipment, units, bundles, stock checks, transfers, downtime, imports |
| `clients` | Clients, memberships, collectors, merging, ID documents |
| `delivery`, `deliveryZones` | Delivery jobs, drivers, proof, routes, zones |
| `finance`, `payments` | Invoices, payments, reversals, deposits, daily closing |
| `cases`, `problemReports`, `notes`, `shifts` | Cases, problem reports, team notes, shift handovers |
| `crew`, `documents`, `intel`, `maintenance`, `marketing`, `sales`, `settings`, `subrentals` | Smaller areas, one to a few actions each |

## Naming: one verb per file

A file is named for the single thing it does, verb first: `createRental.ts`, `cancelRental.ts`,
`refundPayment.ts`, `assignDeliveryDriver.ts`. Do not add a second action to an existing file.
A few older files bundle related verbs (`manageStock.ts`, `manageRentalLifecycle.ts`,
`floorVerb.ts`); leave them, but do not copy the pattern.

Most action files follow this shape:

1. Input and result types.
2. `<name>Config`, an `ActionConfig` with `name`, `permissions`, `implemented`, `validate`, `execute`.
3. `export const <name> = createAction(<name>Config)`.

The config is exported separately so tests can call `validate` and `execute` directly. Some
files differ: many in `delivery`, `deliveryZones`, `notes`, `problemReports` and `shifts` pass the
config object straight into `createAction(...)`, and a few files (for example
`rentals/floorVerb.ts`, `clients/reminders.ts`) do not call `createAction` at all. Read a
neighbouring file in the same folder before you add one.

## core.ts and createAction

`createAction(config)` returns the function screens call: `action(input, ctx)`. It runs these
steps in order and stops at the first failure:

1. **`implemented` must be `true`.** The default is `false`, so a new action is refused
   (`ActionNotImplementedError`) until its body really writes to the database and has been
   driven. This is deliberate: a stub must never report success.
2. **A real `ctx` is required** (`userId` and `role`). There is no default identity.
3. **Capability checks.** Each string in `permissions` (for example `payment.create`,
   `rental.cancel`) is resolved by `checkCapability` in `core.ts`, which maps it to a rule in
   [`../lib/rbac.ts`](../lib/rbac.ts). An unknown capability is denied, not allowed. If the role
   would pass online but the device is offline, the error is `ActionOfflineError`; otherwise it
   is `ActionPermissionError`.
4. **`validate(input)`** throws on bad input.
5. **`execute(input, ctx)`** does the write and returns the result plus a list of events.
6. **Events are emitted after the write**, through `DomainEvents` in
   [`../events/eventBus.ts`](../events/eventBus.ts). They never precede it.

### Capability checks

- The rule for a capability lives in `rbac.ts` and must match the database policy on the table
  the action writes. The database is the real gate; `rbac.ts` must never be more permissive than
  it. Permission rules are in [`../../docs/PERMISSIONS.md`](../../docs/PERMISSIONS.md).
- To use a capability that `checkCapability` does not know yet, add a `case` there that calls the
  matching `rbac` function. `core.ts` is a shared file; see the "shared files" rule in
  [`../../docs/AGENT_WORKFLOW.md`](../../docs/AGENT_WORKFLOW.md) before editing it.
- Actions that write rows take a `clientUuid` so a repeated submit is rejected as a duplicate.
  Payments are never edited; a correction is a new reversal row (see `payments/refundPayment.ts`).

## Tests

Tests live in a `__tests__/` folder inside each domain folder, named after the action they cover
(`rentals/__tests__/cancelRental.test.ts`). Tests for the dispatcher itself are in
`src/actions/__tests__/`. Vitest picks up any `src/**/*.test.ts(x)`; see
[`../__tests__/README.md`](../__tests__/README.md) for the other test locations and how to run
them.
