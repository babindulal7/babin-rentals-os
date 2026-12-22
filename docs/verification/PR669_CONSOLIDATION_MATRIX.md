# PR 669 consolidation matrix

Status as of 22 Dec 2026. Candidate branch `consolidation-669-20261220` (local). Not pushed.
Each row states what the candidate contains and the evidence level.

Evidence labels: **V** verified in this session on the candidate; **P** prior evidence from the
named commit; **N** not tested; **X** known failure.

## 1. Commits on the candidate

| Commit | Content | Evidence |
| --- | --- | --- |
| `e6b0520a2` | merge of `origin/main` (`ddadbde3a`) into PR 669 | P (earlier session: check:pglite 325/325 and check:lifecycle 127/127 recorded; full gates not recorded as green) |
| `24174f6d8` | batch-2 staging bundle, SECTION 0293 synced to the reverted migration | V (bundle test 11/11, later re-run) |
| `00fa8b7c4` | Rental Intelligence pilot gate and Owner/Admin switch (ported from `d4c1ee7f5..a336d6104`), ids remapped | V (focused tests 168/168; bundle 11/11) |
| `45ef6dd5d` | P0 repair (OS-BUG-01, 02, 03), code only | V (focused tests, see PR669_FULL_GATE_RESULTS.md §1) |
| `6f235b392` | Phase A UI source from `66f2075e8`, 74 files, 2 conflicts resolved | N (committed; tests not yet run; see §4 of the Phase A record) |
| `710cff19d` | security patch from `aa8b8bb02`, migration renumbered to `0328` | N (committed; not replayed or tested) |

## 2. Matrix by category

| Category | Source | Candidate action | Status | Evidence |
| --- | --- | --- | --- | --- |
| Security hardening | `aa8b8bb02` (TRUNCATE, direct DML, unsubscribe split, verify_jwt per function, CORS allow-list, `supabase/config.toml`) | applied; migration renumbered `0325` to `0328` | Integrated, unverified (`710cff19d`) | N |
| Security hardening | `0327_law6_money_write_guards` (re-landed Law 6 guards, from PR 677 and the 668 guards) | already on candidate | Integrated (merge `e6b0520a2`) | P |
| Security hardening | `0322` clients credit guard | already on candidate; applied on staging and production | Integrated; body equality **not verified** | P |
| Permission and RBAC | pilot switch Owner and Admin, view for four roles (`R-1220.23`, `R-1220.24`) | ported | Integrated (`00fa8b7c4`) | V |
| Permission and RBAC | Coordinator, Accounts store-credit and limit writes (O-73, O-74 answered: keep today's roles) | unchanged | Integrated as decided | P |
| Permission and RBAC | floor sees masked ID digits only, no PAN (O-75 answered) | unchanged in candidate | Integrated as decided | P |
| Permission and RBAC | 0319 staff exclusion on client message views | integrated via merge; 0319 unapplied | Integrated | P |
| Migration safety | numbering and collisions (see migration reconciliation) | resolved except `0291` drift | Partly resolved | P |
| Rental lifecycle | L145–L151 lifecycle steps (merge), L152 pilot step (ported) | lifecycle replay of the final candidate | **Not run in this session** | N |
| Rental lifecycle | Rental Intelligence pilot gate (menu and switch) | ported | Integrated | V |
| Booking idempotency | P0 OS-BUG-01 confirm stays held and never double-runs | ported | Integrated; browser acceptance **not done** | V (unit), N (browser) |
| Client creation | P0 OS-BUG-02 New Client key, PAN and address preserved, field validation | ported | Integrated; browser acceptance **not done** | V (unit) |
| UI fixes | Phase A transition tokens, alert removal, inline errors, toasts, copy codes | applied, conflicts resolved (`6f235b392`) | Integrated, unverified | N |
| Pilot restrictions | pilot gate (Owner, Admin, Manager, Coordinator view; Owner and Admin switch; server-read only) | ported | Integrated | V |
| Pilot restrictions | pre-666 drawer is the pilot drawer (O-92 default) | candidate has the revert, which is that drawer | Integrated as default | P |
| Business rules | 06:00-to-06:00 rental day, VAT, discount authority, deposits | not changed by this consolidation | Unchanged; not re-verified here | N |

## 3. Decisions and ids

The pilot rulings and decisions were renumbered where they collided with this line's register.
The full mapping is in the `00fa8b7c4` commit message.

- `R-1219.4` → `R-1220.23`; `R-1219.5` → `R-1220.24`; `R-1219.6` → `R-1220.25`.
- `O-73` → `O-89`; `O-74` → `O-90`; `O-75` → `O-91`; `O-76` → `O-92`.
- `R-1219.1` and `R-1218.4` keep their meaning on both lines.

Ruling and decision entries for these ids are written: R-1220.23 to R-1220.27 in
`RULINGS-2026-12-20.md`, and O-89 to O-92 in `docs/OPEN_DECISIONS.md` and `PLAN.md` §4.2 (commit `f9ad7f8a7`).

## 4. Docs not ported, and why

| Source | Reason not ported as-is |
| --- | --- |
| `791113c7c`, `5bc3690d1` (admin audit and accept-defaults docs) | main already carries the same content as `c79ad1bbc` (#673) with the ids renumbered |
| `85005afe6`, `0d269a5b5`, `4fcf67bf0` (revert-gate docs) | their `R-1219.3` means something else on this line; the content is recorded in the consolidation entry instead |
| pilot docs (`80ffda92a`, `a336d6104`) | their ids collide; re-authored once with the new ids |
| P0 docs (`09d10e1a0`: PROGRESS entry, verification note) | the verification note is carried as `PR669_P0_REPAIR_ACCEPTANCE.md`; the PROGRESS entry is re-authored |

## 5. Excluded from the candidate

- The main checkout's uncommitted work (other session). Not in any branch. Not touched.
- The untracked floor-guard migration in the main checkout. Its number collides with `0326`
  on this line. Not included.
- The staff-profile draft in the scratchpad. Not in any branch. Waits for a separate decision
  and a migration number after `0328`.
- Closed PR 677's branch `claude/integration-os-20261220` is preserved on origin at `4bb9c02`.
