# M01–M04 — read-only migration center (draft)

## What exists
Settings → System → Booqable Migration Center. Owner-only local preview (no network or database client). The file selection replaces the preceding snapshot; it is not a direct Booqable API pull. Use the existing read-only bridge to export the latest complete tabs as Equipment_Catalog.csv, Customers_Secure.csv, Stock_Items.csv, Orders.csv, Rental_Plannings.csv and Sync_Status.csv. Do not publish staged fragments or treat a last-success date alone as proof of completeness. In particular the published bridge currently lacks independent Customers_Secure sync evidence. The UI reports that as a blocker. No live data is committed to Git. No localStorage/IndexedDB writes, credentials, RPC calls, upload or import button.

## OS snapshot contract
Generate on an authorized owner-controlled read-only export path; do not embed credentials in a browser or log real rows. JSON object keys: asOf (ISO offset timestamp), environment (staging, production or disposable), products, bundles, clients, units, bookings, refs, holds. All row fields must be strings, including numeric values; use empty string for null optional values. Required arrays, even if empty:
- products: id,name,asset_code,daily_rate,tracking_mode
- bundles: id,name,bundle_code
- clients: id,name
- units: id,product_id,serial_no,asset_tag,barcode
- bookings: id,booking_no
- refs: provider,entity,external_id,local_id (canonical singular product/bundle/client/unit/booking)
- holds: id,booqable_order_id,product_id,asset_id,qty,start,end,status; normalize period lower/upper to offset ISO; use active only for genuinely active rows, never invent a status.

Ready-made query: `docs/verification/T9_OS_SNAPSHOT.sql`. It is one read-only `select` for the Supabase SQL editor on staging. Copy the single cell it returns into `os-snapshot.json` and load that file in the preview within 24 hours. It includes archived rows and only `booqable` refs, and gives times in UTC with a Z. The file holds client names, so it stays inside the company and out of Git.

No automatic conversion of an untrusted alias or provider ID. File data is untrusted, snapshot age/count checks are diagnostic only, and even zero exceptions cannot authorize cutover. Compare prices in integer paisa; no repricing or settlement. Names, SKU, identifier, booking number are review candidates, not approved external IDs. Names alone cannot merge clients. Serialized plans remain blocked until exact physical custody is verified. Quantity hold matches are evidence of an exact exported row, not actual reservation capacity or live enforcement. Imported source rows, including archived records, stay in review. No external holds are applied. Existing T9-02 triggers/RPCs remain unchanged.

## Independent acceptance requirements
- Run exact-head Mac CI and local gates; no paid runner, deployment or hosted DB changes.
- Verify owner/other roles in browser, shared-device logout, file replacement, stale export, duplicate IDs, corrupt input and size limits; verify no source PII in logs, network requests or browser persistence.
- Verify bridge completeness and timestamp parity for each dataset, direct API/approved export adapter (M01 still incomplete), current active and overdue rentals, downtime, serialized assignment, quantity capacity and overlapping native bookings using disposable real Postgres (M02 still incomplete).
- Independently validate mapping entity conventions, conflicting candidate resolution, bundle/service/sale classifications and many-to-one conflicts. No approved match or import workflow yet (M03).
- Verify phone/tablet/desktop and exception review UX (M04).
- Financial, pricing-structure, invoice, deposit, archive and line-item imports remain out of scope; no production cutover.
