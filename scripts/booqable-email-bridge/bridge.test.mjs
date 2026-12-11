import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { businessSender, gateEmailAction, planEmailDryRun } from './email-event-gate.mjs';

const recipientSource = readFileSync(new URL('./PrivateRecipients.gs', import.meta.url), 'utf8');
const mappingSource = readFileSync(new URL('./OrderMappingDryRun.gs', import.meta.url), 'utf8');
const globals = {};
runInNewContext(recipientSource + '\n' + mappingSource, globals);
const id = n => '00000000-0000-0000-0000-' + String(n).padStart(12, '0');
const at = '2026-12-03T11:20:00+05:45';
const date = Date.parse(at);
const prior = '2026-12-03T10:20:00+05:45';
const emails = ['alice@bridge-fixtures.net', 'bob@bridge-fixtures.net', 'carol@bridge-fixtures.net'];
const record = (n, archived, email = emails[n - 1]) => ({
  id: id(n), type: 'customers', attributes: { archived, email, updated_at: at, name: 'Fixture' }
});
const response = (data, count) => ({ data, meta: { total: { count } } });
const collect = fn => globals.brRecipientCollect_(fn, at, 1);

test('collects all pages separately for active and archived customers', () => {
  const active = [record(1, false), record(2, false)];
  const archived = [record(3, true), record(4, true, null)];
  const result = collect((isArchived, page) => {
    const records = isArchived ? archived : active;
    return response([records[page - 1]], records.length);
  });
  assert.equal(result.rows.length, 4);
  assert.equal(result.counts.active, 2);
  assert.equal(result.counts.archived, 2);
  assert.equal(result.counts.missing, 1);
  assert.equal(result.rows[3][2], '');
});

test('rejects short pages, repeated pages, changing totals, bad status and empty directory', () => {
  const page1 = response([record(1, false)], 2);
  assert.throws(() => collect((_, page) => page === 1 ? page1 : response([], 2)), /short/);
  assert.throws(() => collect(() => page1), /duplicate/);
  assert.throws(() => collect((_, page) => page === 1 ? page1 : response([record(2, false)], 3)), /count/);
  assert.throws(() => collect(() => response([record(1, true)], 1)), /contract/);
  assert.throws(() => collect(() => response([], 0)), /empty/);
});

test('rejects malformed, masked and placeholder addresses and counts shared addresses', () => {
  for (const email of [null, '', 'a***@bridge-fixtures.net', 'noreply@bridge-fixtures.net',
    'mail@example.com', 'two..dots@bridge-fixtures.net', 'carol@@bridge-fixtures.net']) {
    assert.ok(globals.brRecipientEmail_(email).reason);
  }
  const result = collect((archived, page) => archived
    ? response([], 0)
    : response([record(page, false, page === 1 ? emails[0] : emails[0].toUpperCase())], 2));
  assert.equal(result.counts.shared, 1);
});

test('matches only supported exact Booqable relationships and blocks conflicts', () => {
  const makeOrder = (attributes, customer) => ({ id: id(9), type: 'orders', attributes, relationships: { customer } });
  const data = { type: 'customers', id: id(1) };
  const links = { related: 'api/4/customers/' + id(1) };
  assert.equal(globals.brInspectOrderCustomer_(makeOrder({}, { links })).id, id(1));
  assert.equal(globals.brInspectOrderCustomer_(makeOrder({ customer_id: id(1) }, { data, links })).id, id(1));
  assert.equal(globals.brInspectOrderCustomer_(makeOrder({ customer_id: id(2) }, { data })).reason, 'conflicting-customer-id');
  assert.equal(globals.brInspectOrderCustomer_(makeOrder({}, undefined)).reason, 'no-source-customer-id');
});

const snap = rows => ({ rows, rowCount: rows.length, status: 'OK', consistent: true, lastSuccess: at });
const previous = rows => ({ rows, checkedAt: prior, ordersPublishedAt: prior, complete: true });
const row = (n, status, customerId = id(n)) => ({ id: id(n), status, customerId });
const recipients = snap(emails.map((email, i) => ({ id: id(i + 1), email, valid: true })));
const build = (rows, older, directory = recipients) => planEmailDryRun({
  now: date, orders: snap(rows), recipients: directory, baseline: older ? previous(older) : null
});
const evidence = {
  sender: businessSender, hasExclusiveClaim: true, mailCheckComplete: true, manualReconciled: true,
  mappingVerified: true, processed: false, uncertainSend: false,
  sentMatch: false, draftMatch: false, manualMatch: false
};

test('rebaseline and unseen historical records are silent', () => {
  assert.equal(build([row(1, 'started')]).state, 'rebaseline');
  assert.deepEqual(build([row(1, 'started')], [row(2, 'reserved')]).candidates, []);
});

test('observed transitions produce pickup send and return draft only', () => {
  const { candidates } = build(
    [row(1, 'started'), row(2, 'stopped'), row(3, 'canceled'), row(4, 'reserved'), row(5, 'stopped')],
    [row(1, 'reserved'), row(2, 'started'), row(3, 'started'), row(4, 'reserved'), row(5, 'reserved')]
  );
  assert.deepEqual(candidates.map(x => x.action), ['send-pickup', 'draft-return']);
  assert.equal(gateEmailAction(candidates[0], { ...evidence, currentStatus: 'started' }), 'eligible-pickup-send');
  assert.equal(gateEmailAction(candidates[1], { ...evidence, currentStatus: 'stopped' }), 'eligible-return-draft');
  assert.equal(gateEmailAction(candidates[0], { ...evidence, currentStatus: 'stopped' }), 'blocked-current-status');
  assert.doesNotMatch(JSON.stringify(candidates), /@/);
});

test('delivery fails closed on duplicate, uncertain send, mailbox evidence and identity', () => {
  const candidate = build([row(1, 'started')], [row(1, 'reserved')]).candidates[0];
  for (const changes of [
    { sender: 'wrong@bridge-fixtures.net' }, { hasExclusiveClaim: false }, { processed: true },
    { uncertainSend: true }, { sentMatch: true }, { draftMatch: true }, { manualMatch: true },
    { mailCheckComplete: false }, { manualReconciled: false }, { mappingVerified: false }, { sentMatch: undefined }
  ]) {
    assert.match(gateEmailAction(candidate, { ...evidence, currentStatus: 'started', ...changes }), /^blocked/);
  }
});

test('rejects missing and conflicting mappings, unusable addresses, shared addresses and duplicate directory IDs', () => {
  const older = [row(1, 'reserved')];
  assert.equal(build([row(1, 'started', '')], older).candidates[0].match, 'blocked-mapping');
  assert.equal(build([row(1, 'started', id(2))], older).candidates[0].match, 'blocked-mapping');
  assert.equal(build([row(1, 'started', id(5))], [row(1, 'reserved', id(5))]).candidates[0].match, 'blocked-recipient');
  assert.equal(build([row(1, 'started')], older,
    snap([{ id: id(1), valid: true, email: 'a***@bridge-fixtures.net' }])).candidates[0].match, 'blocked-recipient');
  assert.equal(build([row(1, 'started')], older,
    snap([{ id: id(1), valid: true, email: emails[0] }, { id: id(2), valid: true, email: emails[0].toUpperCase() }]))
    .candidates[0].match, 'blocked-shared-address');
  assert.equal(build([row(1, 'started')], older,
    snap([{ id: id(1), valid: true, email: emails[0] }, { id: id(1), valid: true, email: emails[1] }])).state,
    'blocked-duplicate-id');
});

test('blocks stale and partial snapshots from both datasets', () => {
  const args = { now: date, orders: snap([row(1, 'started')]), recipients, baseline: previous([row(1, 'reserved')]) };
  for (const key of ['orders', 'recipients']) {
    for (const changes of [{ rowCount: 10 }, { status: 'SYNCING' }, { status: 'ERROR' },
      { consistent: false }, { lastSuccess: '2026-12-03T09:20:00+05:45' }]) {
      assert.equal(planEmailDryRun({ ...args, [key]: { ...args[key], ...changes } }).state, 'blocked-snapshot');
    }
  }
});


test('blocks unauthorized recipient stores before any Sheets access', () => {
  const properties = {
    BR_PRIVATE_RECIPIENT_STORE_ID: 'test_private_store',
    BR_PRIVATE_RECIPIENT_ACCOUNTS: '["owner@bridge-fixtures.net"]'
  };
  const context = { BR: { spreadsheetId: 'test_public_store' } };
  runInNewContext(recipientSource, context);
  context.brRecipientGoogle_ = () => ({ permissions: [
    { type: 'user', role: 'owner', emailAddress: 'owner@bridge-fixtures.net' },
    { type: 'anyone', role: 'reader' }
  ] });
  const props = { getProperty: key => properties[key] };
  assert.throws(() => context.brRecipientPrivateStore_(props), /permissions/);
  properties.BR_PRIVATE_RECIPIENT_STORE_ID = 'test_public_store';
  assert.throws(() => context.brRecipientPrivateStore_(props), /not-configured/);
});

test('failed refresh only updates private status and retains the prior success receipt', () => {
  const requests = [];
  const prior = ['Recipients', 'prior-success', 'prior-attempt', 3, 'OK', ''];
  const context = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'true' }) },
    console: { warn() {} } };
  runInNewContext(recipientSource, context);
  context.brRecipientTimestamp_ = () => 'new-attempt';
  context.brRecipientPrivateStore_ = () => ({
    id: 'test_private_store',
    status: { getSheetId: () => 2, getRange: () => ({ getValues: () => [prior] }) }
  });
  context.brRecipientGoogle_ = (_, batch) => { requests.push(...batch.requests); };
  context.brRecipientFetch_ = () => context.brRecipientError_('pagination-short-or-extra-page');
  context.brRecipientRefreshLocked_();
  assert.equal(requests.length, 2);
  assert.ok(requests.every(r => r.updateCells.range.sheetId === 2));
  const data = requests[1].updateCells.rows[1].values.map(x => Object.values(x.userEnteredValue)[0]);
  assert.deepEqual(Array.from(data), ['Recipients', 'prior-success', 'new-attempt', 3, 'ERROR', 'pagination-short-or-extra-page']);
});

 test('blocks malformed rows and transitions without prior customer identity', () => {
  assert.equal(build([null], [row(1, 'reserved')]).state, 'blocked-duplicate-id');
  assert.equal(build([row(1, 'started')], [row(1, 'reserved', '')]).candidates[0].match, 'blocked-mapping');
});
