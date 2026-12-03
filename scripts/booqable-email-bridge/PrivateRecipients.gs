/**
 * Candidate extension for the bound Booqable bridge.
 * Run brRecipientDirectoryDryRun before configuring or publishing a directory.
 */
const BR_RECIPIENT_COLUMNS_ = [
  'Customer ID', 'Name', 'Email', 'Source Updated At', 'Archived', 'Retrieved At'
];
const BR_RECIPIENT_STATUS_ = [
  'Dataset', 'Last successful sync', 'Last attempt', 'Row count', 'Status', 'Detail'
];

function brRecipientError_(reason) {
  const error = new Error(reason);
  error.recipientReason = reason;
  throw error;
}

function brRecipientEmail_(value) {
  const email = typeof value === 'string' ? value.trim() : '';
  if (!email) return { reason: 'missing' };
  if (/[*•●…]/u.test(email) || /^x{3,}(?:[.@]|$)/i.test(email)) return { reason: 'masked' };
  const [local, domain] = email.split('@');
  const validDomain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
  if (email.length > 254 || !local || local.length > 64 || !domain ||
      email.split('@').length !== 2 ||
      !/^[a-z0-9!#$%&'+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'+/=?^_`{|}~-]+)*$/i.test(local) ||
      !validDomain.test(domain)) return { reason: 'invalid' };
  if (/^(?:test|unknown|none|noemail|noreply|no-reply|placeholder)$/i.test(local) ||
      /(?:^|\.)(?:example\.(?:com|net|org)|invalid|test|localhost)$/i.test(domain)) {
    return { reason: 'placeholder' };
  }
  return { email };
}

function brRecipientTimestamp_(date) {
  return Utilities.formatDate(date, 'Asia/Kathmandu', "yyyy-MM-dd'T'HH:mm:ssXXX");
}

function brRecipientCollect_(requestPage, retrievedAt, pageSize) {
  const rows = [];
  const seenIds = new Set();
  const addresses = new Map();
  const counts = { active: 0, archived: 0, missing: 0, masked: 0, invalid: 0, placeholder: 0, shared: 0 };
  for (const archived of [false, true]) {
    let expected;
    let previousId = '';
    let retrieved = 0;
    for (let page = 1; ; page++) {
      if (page > 120) brRecipientError_('pagination-limit');
      const body = requestPage(archived, page);
      const reportedCount = body?.meta?.total?.count;
      if (!Array.isArray(body?.data) || !Number.isSafeInteger(reportedCount) || reportedCount < 0) {
        brRecipientError_('pagination-response-contract');
      }
      if (page === 1) expected = reportedCount;
      if (reportedCount !== expected) brRecipientError_('pagination-count-changed');
      if (body.data.length !== Math.min(pageSize, expected - retrieved)) {
        brRecipientError_('pagination-short-or-extra-page');
      }
      for (const record of body.data) {
        const id = record?.id;
        const attr = record?.attributes;
        if (record?.type !== 'customers' || typeof id !== 'string' ||
            !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ||
            attr?.archived !== archived || typeof attr.name !== 'string' ||
            !Object.hasOwn(attr, 'email') || (attr.email !== null && typeof attr.email !== 'string') ||
            typeof attr.updated_at !== 'string' || !Number.isFinite(Date.parse(attr.updated_at))) {
          brRecipientError_('customer-response-contract');
        }
        if (seenIds.has(id)) brRecipientError_('duplicate-customer-id');
        if (id <= previousId) brRecipientError_('pagination-order-changed');
        seenIds.add(id);
        previousId = id;
        const result = brRecipientEmail_(attr.email);
        if (result.reason) counts[result.reason]++;
        else {
          const key = result.email.toLowerCase();
          addresses.set(key, (addresses.get(key) || 0) + 1);
        }
        rows.push([id, attr.name, result.email || '', attr.updated_at, archived, retrievedAt]);
      }
      retrieved += body.data.length;
      if (retrieved === expected) break;
    }
    counts[archived ? 'archived' : 'active'] = retrieved;
  }
  if (!rows.length) brRecipientError_('empty-directory');
  counts.shared = [...addresses.values()].filter(count => count > 1).length;
  return { rows, counts };
}

function brRecipientFetch_(retrievedAt) {
  const config = brCredentials_();
  const pageSize = 25;
  return brRecipientCollect_((archived, page) => {
    const url = 'https://' + config.slug + '.booqable.com/api/4/customers' +
      '?filter%5Barchived%5D%5Beq%5D=' + archived +
      '&fields%5Bcustomers%5D=name,email,updated_at,archived' +
      '&meta%5Btotal%5D%5B%5D=count&sort=id' +
      '&page%5Bsize%5D=' + pageSize + '&page%5Bnumber%5D=' + page;
    try {
      return brRequest_(url, config.token);
    } catch (error) {
      const match = /^Booqable API returned HTTP (\d{3})$/.exec(error.message);
      brRecipientError_(match ? 'booqable-http-' + match[1] : 'booqable-request-failed');
    }
  }, retrievedAt, pageSize);
}

function brRecipientDirectoryDryRun() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) brRecipientError_('bridge-busy');
  try {
    const { counts, rows } = brRecipientFetch_(brRecipientTimestamp_(new Date()));
    console.log(JSON.stringify({ rowCount: rows.length, counts }));
    return { rowCount: rows.length, counts };
  } catch (error) {
    brRecipientError_(error.recipientReason || 'dry-run-failed');
  } finally {
    lock.releaseLock();
  }
}

function brRecipientGoogle_(url, payload) {
  try {
    const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
    const options = { headers, followRedirects: false, muteHttpExceptions: true };
    if (payload) Object.assign(options, {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(payload)
    });
    const response = UrlFetchApp.fetch(url, options);
    const code = response.getResponseCode();
    if (code !== 200) brRecipientError_('google-http-' + code);
    return JSON.parse(response.getContentText());
  } catch (error) {
    brRecipientError_(error.recipientReason || 'google-request-failed');
  }
}

function brRecipientPrivateStore_(props) {
  const id = props.getProperty('BR_PRIVATE_RECIPIENT_STORE_ID');
  const allow = JSON.parse(props.getProperty('BR_PRIVATE_RECIPIENT_ACCOUNTS') || '[]');
  if (!id || id === BR.spreadsheetId || !/^[a-zA-Z0-9_-]+$/.test(id) ||
      !Array.isArray(allow) || !allow.length || allow.some(account => typeof account !== 'string')) {
    brRecipientError_('private-store-not-configured');
  }
  const permissions = brRecipientGoogle_('https://www.googleapis.com/drive/v3/files/' + id +
    '/permissions?fields=nextPageToken,permissions(type,role,emailAddress,deleted,permissionDetails)&pageSize=100');
  const actual = permissions.permissions;
  if (permissions.nextPageToken || !Array.isArray(actual) || actual.length !== allow.length ||
      actual.filter(p => p.role === 'owner').length !== 1 ||
      new Set(actual.map(p => p.emailAddress?.toLowerCase())).size !== actual.length ||
      actual.some(p => p.type !== 'user' || p.deleted || !p.emailAddress ||
        !['owner', 'reader'].includes(p.role) ||
        p.permissionDetails?.some(detail => detail.inherited) ||
        !allow.includes(p.emailAddress.toLowerCase()))) {
    brRecipientError_('private-store-permissions');
  }
  const ss = SpreadsheetApp.openById(id);
  const directory = ss.getSheetByName('Recipients');
  const status = ss.getSheetByName('Recipient_Sync_Status');
  if (!directory || !status) brRecipientError_('private-store-tabs');
  return { id, directory, status };
}

function brRecipientUpdateCells_(sheet, values, endRowIndex, startColumnIndex = 0) {
  return { updateCells: {
    range: {
      sheetId: sheet.getSheetId(), startRowIndex: 0, endRowIndex,
      startColumnIndex, endColumnIndex: startColumnIndex + values[0].length
    },
    rows: values.map(row => ({ values: row.map(value => ({
      userEnteredValue: typeof value === 'boolean' ? { boolValue: value } :
        typeof value === 'number' ? { numberValue: value } : { stringValue: value }
    })) })),
    fields: 'userEnteredValue'
  } };
}

function brRecipientWriteStatus_(store, previous, attempt, state, detail) {
  const rows = [
    BR_RECIPIENT_STATUS_,
    ['Recipients', previous[1] || '', attempt, previous[3] || 0, state, detail]
  ];
  brRecipientGoogle_('https://sheets.googleapis.com/v4/spreadsheets/' + store.id + ':batchUpdate', {
    requests: [brRecipientUpdateCells_(store.status, rows, rows.length)]
  });
}

// The existing Orders handler already holds a script lock. The manual entry point
// below takes the same lock. Never call this directly from a second trigger.
function brRecipientRefreshLocked_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('BR_PRIVATE_RECIPIENT_REFRESH_ENABLED') !== 'true') return;
  const attempt = brRecipientTimestamp_(new Date());
  let store;
  let previous;
  let attemptedPublish = false;
  try {
    store = brRecipientPrivateStore_(props);
    previous = store.status.getRange('A2:F2').getValues()[0];
    brRecipientWriteStatus_(store, previous, attempt, 'SYNCING', '');
    const { rows, counts } = brRecipientFetch_(attempt);
    const success = brRecipientTimestamp_(new Date());
    const directory = [BR_RECIPIENT_COLUMNS_, ...rows];
    const status = [BR_RECIPIENT_STATUS_, ['Recipients', success, attempt, rows.length, 'OK', JSON.stringify(counts)]];
    const endRow = Math.max(directory.length, store.directory.getLastRow());
    const requests = [];
    const extraRows = endRow - store.directory.getMaxRows();
    if (extraRows > 0) requests.push({ appendDimension: {
      sheetId: store.directory.getSheetId(), dimension: 'ROWS', length: extraRows
    } });
    requests.push(brRecipientUpdateCells_(store.directory, directory, endRow),
      brRecipientUpdateCells_(store.status, status, status.length));
    attemptedPublish = true;
    brRecipientGoogle_('https://sheets.googleapis.com/v4/spreadsheets/' + store.id + ':batchUpdate', { requests });
  } catch (error) {
    const reason = error.recipientReason || 'recipient-refresh-failed';
    // Only definitive pre-publication failures overwrite SYNCING. A batch with
    // a lost response leaves either SYNCING or its atomic OK receipt.
    if (store && previous && !attemptedPublish) {
      try {
        brRecipientWriteStatus_(store, previous, attempt, 'ERROR', reason);
      } catch (statusError) {
        console.warn('Recipient sync status unavailable');
      }
    }
    console.warn('Recipient sync blocked: ' + reason);
  }
}

function brRecipientRefresh() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) brRecipientError_('bridge-busy');
  try {
    brRecipientRefreshLocked_();
  } finally {
    lock.releaseLock();
  }
}
