# Signed-in browser acceptance checklist (staging)

Written by the bug-review thread on 22 Dec 2026. **Nothing in this list has been run yet.**
It is run by Babin, or a person he names, on the staging app and backend. The automated part runs on his own runners.
Each row needs Pass or Fail, the time, and a screenshot file name. A row with no evidence counts as not run.

## Before starting

1. Staging has Part 1 applied (`11_STAGING_APPLY_INDEPENDENT_CHECK.md` §8). For the rows marked **[P2]**, Part 2 must be applied too: 0328, 0329 and 0330, after the candidate is merged.
2. The staging site serves the same commit as the backend. Note its commit SHA here: ________
3. Pokhara is switched off for the trial. **Today `Pokhara Branch` is still active on staging** (read 21 Dec), though no user belongs to it. Switching it off is Babin's step in Settings (D-7).
4. Have one account for each role. Active staging users on 21 Dec, read-only:

| Role | Active | Inactive |
|---|---|---|
| Owner | 2 | 3 |
| Manager | 1 | 1 |
| Warehouse | 1 | 2 |
| Admin | 0 | 2 |
| Coordinator | 0 | 2 |
| Accounts | 0 | 1 |
| Technician | 0 | 1 |
| Driver | 0 | 1 |
| Client | 0 | 2 |

   Babin has to switch on, or create, one account each for Admin, Coordinator, Accounts, Technician, Driver and Client. Until he does, those rows are **blocked**. Money roles may be asked for the second sign-in step (aal2) once Owner turns it on. Note whether it was on: ________
5. Booqable stays the system of record. Do not enter real client data, and do not send real emails or payments. Online payment functions stay revoked, so no payment link should be creatable.

## Automated part (owner runners only)

`.github/workflows/e2e.yml`, staging suite, dispatched by hand on the Windows and Mac runners, one at a time (`docs/BROWSER_AUDIT_EXECUTION.md`, runner policy of 20 Dec). It covers sign-in for Owner, Manager and Warehouse, operations P0 acceptance, payment-hold ACL and whole-app navigation.
Record the run ID and conclusion: ________

## Manual part, by role

### Owner
| # | Check | Expected |
|---|---|---|
| O1 | Sign in, open Today, Rentals, Finance | All load with no error banner |
| O2 | Create a booking: client, two products, dates. Confirm it | A booking number is shown, and the stage moves to Confirmed |
| O3 | Quotation PDF for a booking with **VAT 0** stored | The PDF shows VAT 0, not 13% (0327 sweep #2) |
| O4 | Pro forma for a booking whose only invoice is a Draft | Allowed, and the PDF title says **Pro Forma** (R-1218.3, sweep #6) |
| O5 | Hand over, then return, then invoice the booking | Stages advance, and the invoice total matches the booking |
| O6 | Settings: booking rules with staff scope and minimum 2 days, then a counter sale | The counter sale saves (sweep #1). A 1-day staff booking is refused. Then put the rules back |
| O7 **[P2]** | Cancel a booking with a cancellation fee | The Draft invoice gets one "Cancellation fee" line with VAT (O-87, 0329) |
| O8 | Try to create a payment link on a **cancelled** booking | No link can be made, because online payment functions stay revoked for every role |
| O9 | Admin › Numbering, and the invoice number on O5's invoice | The number came from the server, and no screen lets anyone type one (0323) |

### Manager
| # | Check | Expected |
|---|---|---|
| M1 | Sign in, Approvals, Rentals | Loads |
| M2 | Approve a purchase request raised by Warehouse | The manager fills in the cost; Warehouse could not (O-71) |
| M3 | Record a client ID document | Allowed (O-72) |

### Coordinator (blocked until an account is active)
| # | Check | Expected |
|---|---|---|
| C1 | Create a delivery booking with transport | Saves (0326) |
| C2 | Record a client ID document | Allowed (O-72) |
| C3 | Open an invoice | Can see amounts, but cannot change the invoice number, status or paid amount |

### Accounts (blocked until an account is active)
| # | Check | Expected |
|---|---|---|
| A1 | Finance: invoices, payments, who owes | Loads, and the figures match the Owner's view |
| A2 | Record a payment against O5's invoice | Saves, and the outstanding amount drops by exactly that amount |

### Warehouse
| # | Check | Expected |
|---|---|---|
| W1 | Sign in and open Operations | No prices, totals or money tabs anywhere (money-blind) |
| W2 | Purchase request with a cost estimate | The cost cannot be entered (O-71, 0321) |
| W3 | Client record | PAN hidden and ID number masked (0324) |
| W4 **[P2]** | Book a product that has tiered prices | Refused with a plain message, and the desk books it (O-88, 0329) |
| W5 | Scan a registered QR label (needs one token added by Owner) | Opens the unit. A retired label says "retired" (0327 sweep #3) |
| W6 | Record a client ID document | Refused (O-72) |

### Technician and Driver (blocked until accounts are active)
| # | Check | Expected |
|---|---|---|
| T1 | Technician: maintenance job, open and close | Works, and money-blind |
| D1 | Driver: Rider page for an assigned delivery | Shows only that job, with no amounts |

### Admin (blocked until an account is active)
| # | Check | Expected |
|---|---|---|
| AD1 | Settings and Numbering | Can change operational settings, including the Rental Intelligence pilot switch, which ships Off (R-1218.4) |

### Client (blocked until an account is active)
| # | Check | Expected |
|---|---|---|
| CL1 | Portal: own bookings and reminders | Sees only their own records, and **reminders show no amounts** (O-69, D-8) |

### Public (signed out)
| # | Check | Expected |
|---|---|---|
| P1 | `/e/<token>` for a public product | Shows the product name and its public code only (0327 sweep #5) |
| P2 | `/e/<token>` for a hidden product or a case label | "Internal only" |

### Same-moment last unit **[P2]**
| # | Check | Expected |
|---|---|---|
| R1 | Two browsers book the last unit of one product at the same moment | One gets the booking and the other gets "not enough stock", never a database error (0330) |

## Pass rule

Every non-blocked row passes. Any row that is blocked stays listed under "pending" in the go/no-go, with its reason.
