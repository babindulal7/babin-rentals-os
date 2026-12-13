# `src/events/` — the in-app domain event bus

A small publish/subscribe bus. When something happens ("a rental was packed", "a payment was
recorded"), code announces it; other screens that care refresh themselves. It is how the Calendar
knows to reload after a rental changes without the Rentals screen calling the Calendar.

It is **not** a database feature and **not** the audit trail (see below).

## The files

| File | What it is |
|---|---|
| [`eventBus.ts`](eventBus.ts) | The `EventBus` class, the one shared instance `DomainEvents`, and `EVENT_TYPES`, the list of 64 named events (`rental.packed`, `payment.recorded`, `delivery.job_created`, ...). |
| [`useDomainEvent.ts`](useDomainEvent.ts) | A React hook: `useDomainEvent(EVENT_TYPES.RENTAL_PACKED, handler)` subscribes while the component is mounted and unsubscribes on unmount. |
| [`auditLogger.ts`](auditLogger.ts) | `startAuditLogging()`: subscribes to every event (`'*'`) and, only when `VITE_DEV_AUDIT_LOG` is `'true'` in a dev build, prints it to the browser console. A development aid only. |
| [`__tests__/eventBus.test.ts`](__tests__/eventBus.test.ts) | Tests delivery to local listeners and cross-tab sync. |

## How the bus behaves

- **In memory.** Nothing is stored. A page reload loses every event, and an event emitted while no
  one is subscribed is gone.
- **Across tabs.** If the browser supports `BroadcastChannel`, `emit` also posts the event on a
  channel named `babin-rentals-domain-events`, and other tabs of the app deliver it to their own
  listeners. The sending tab ignores its own echo.
- **Wildcard.** Subscribing to `'*'` receives every event; the handler also gets the event name.
- **A handler that throws synchronously is caught** and reported through `captureError`, so one
  bad listener does not stop the others. A handler that returns a rejected promise is not caught
  there: `emit` awaits all handlers together, so the rejection comes back out of `emit`.
- **`emit` is async** and resolves after all local handlers (and any promises they return) have
  finished.

## Who may emit

None of `PLAN.md`, `docs/PRODUCT_RULES.md`, `docs/ARCHITECTURE.md`, `docs/PERMISSIONS.md` or
`docs/AGENT_WORKFLOW.md` mentions the event bus (searched at the time of writing), and no lint rule
stops a screen calling `DomainEvents.emit`. What the code itself says and does:

1. **The action dispatcher is the owner.** In [`src/actions/core.ts`](../actions/core.ts),
   `createAction` runs permission check, validation, then `execute`, and only then emits each event
   the action returned: "Events follow the write; they never precede it." An action declares its
   events in the `events` array it returns; it does not call the bus itself.
2. **Some screens still emit directly.** Twelve non-test call sites in `src/modules/`:

   | File | Calls |
   |---|---:|
   | `operations/OperationsShell.tsx` | 7 |
   | `inventory/MaintenanceJobDetail.tsx` | 1 |
   | `inventory/modals/CreatePurchaseRequestModal.tsx` | 1 |
   | `inventory/modals/LogMaintenanceModal.tsx` | 1 |
   | `operations/modals/LogCaseModal.tsx` | 1 |
   | `rentals/ResetWorkspace.tsx` | 1 |

3. **Direct emits that announced a write that never happened have been removed before.** Comments in
   `finance/Finance.tsx` and `rentals/modals/CreateSubRentalModal.tsx` describe emits that were
   deleted because they claimed a create or void the database never saw, and `Finance.tsx` says
   "events follow the write and the dispatcher owns them."

So, until a ruling says otherwise: add events by returning them from an action's `execute`, emit
only after the write has succeeded, and treat a direct `DomainEvents.emit` from a screen as
something to justify. If you think this needs a rule, record it as a question in
[`docs/OPEN_DECISIONS.md`](../../docs/OPEN_DECISIONS.md); do not invent one here.

## Who listens

Eleven files outside this folder use `useDomainEvent`, all in `src/modules/`: `calendar/Calendar`,
`clients/ClientDetail`, `inventory/Maintenance`, `inventory/PurchaseRequests`,
`operations/CasesWorkspace`, `operations/DeliveryWorkspace`, `operations/LiveTransportPlans`,
`operations/OperationsQueues`, `rentals/BookingDetail`, `rentals/RentalsList` and `today/Today`.
Typically the handler just reloads the screen's data. Nothing outside this folder subscribes to
the bus directly.

## `auditLogger` is not the audit trail

`src/main.tsx` starts it only when `import.meta.env.DEV` is true, and it prints to the console only
when `VITE_DEV_AUDIT_LOG` is `'true'`. It writes nothing anywhere. A comment in `main.tsx` states
the real audit trail is `lib/queries/audit.ts` writing `audit_events`. Audit is append-only
(rule N-4 in [`docs/PERMISSIONS.md`](../../docs/PERMISSIONS.md) §15.2); do not treat the bus as
a record of what happened.

## Adding an event

1. Add the name to `EVENT_TYPES` in `eventBus.ts` (dot-separated, lower case, `area.thing_happened`).
2. Return it from the relevant action's `execute` with its payload.
3. Subscribe in the screen that should react, with `useDomainEvent`. Keep the payload small and
   plain; it is structured-cloned across tabs, and an uncloneable payload is dropped for other
   tabs without error.

Status of what is wired and verified: [`PROGRESS.md`](../../PROGRESS.md) and
[`docs/CURRENT_STATE.md`](../../docs/CURRENT_STATE.md).
