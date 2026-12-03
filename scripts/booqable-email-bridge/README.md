# Booqable email bridge draft

Run the synthetic checks with `node --test scripts/booqable-email-bridge/bridge.test.mjs`.

The Apps Script sources reuse the bound project's authorized Booqable client. Set `BR_ORDER_MAPPING_TARGETS` in private Script Properties to a JSON array of pairs, each with the order number as a string and its exact Booqable order ID. Keep live identifiers, manual Gmail receipts, credentials and the source backup in owner-controlled storage.

Production acceptance is pending. The two Apps Script files are draft source for testing with recipient publication disabled. The event gate is a reference for the existing hourly task and has no mail client or scheduler. The private store, durable event claims, mailbox reconciliation and controlled email tests must be verified before use.
