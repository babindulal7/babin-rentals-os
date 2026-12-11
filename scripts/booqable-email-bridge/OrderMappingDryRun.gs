// Exact Booqable API v4 order-to-customer data. Missing or conflicting evidence
// remains blocked in the delivery workflow.
function brInspectOrderCustomer_(order) {
  const attr = order?.attributes;
  if (order?.type !== 'orders' || typeof order.id !== 'string' || !attr) {
    return { reason: 'order-response-contract' };
  }
  const relation = order.relationships?.customer;
  const related = relation?.links?.related;
  const fromLink = typeof related === 'string'
    ? /^(?:\/?api\/4\/customers\/)([0-9a-f-]{36})$/.exec(related)?.[1]
    : undefined;
  const ids = [attr.customer_id, relation?.data?.id, fromLink].filter(value => value != null && value !== '');
  if ((related != null && !fromLink) ||
      (relation?.data != null && (relation.data.type !== 'customers' || !relation.data.id)) ||
      ids.some(id => typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id))) {
    return { reason: 'customer-id-response-contract' };
  }
  if (relation?.data === null && ids.length) return { reason: 'conflicting-customer-id' };
  if (new Set(ids).size > 1) return { reason: 'conflicting-customer-id' };
  return ids.length ? { id: ids[0] } : { reason: 'no-source-customer-id' };
}

// Read only exact order IDs from private project configuration.
function brOrderMappingDryRun() {
  const raw = PropertiesService.getScriptProperties().getProperty('BR_ORDER_MAPPING_TARGETS');
  const targets = JSON.parse(raw || '[]');
  const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
  if (!Array.isArray(targets) || !targets.length || targets.length > 20 ||
      targets.some(target => !Array.isArray(target) || target.length !== 2 ||
        typeof target[0] !== 'string' || !/^\d+$/.test(target[0]) ||
        typeof target[1] !== 'string' || !validId.test(target[1]))) {
    throw new Error('Configure a bounded list of order numbers and exact IDs in Script Properties');
  }
  const config = brCredentials_();
  const api = 'https://' + config.slug + '.booqable.com/api/4/';
  const result = targets.map(([number, orderId]) => {
    const row = { orderNumber: number, orderId };
    let record;
    try {
      record = brRequest_(api + 'orders/' + orderId, config.token).data;
    } catch (error) {
      const code = /^(?:Booqable API returned HTTP )(\d{3})$/.exec(error.message)?.[1];
      return { ...row, order: code ? 'http-' + code : 'request-failed' };
    }
    if (record?.id !== orderId) return { ...row, order: 'id-mismatch' };
    const mapping = brInspectOrderCustomer_(record);
    if (!mapping.id) return { ...row, mapping: mapping.reason };
    try {
      const customer = brRequest_(api + 'customers/' + mapping.id +
        '?fields%5Bcustomers%5D=archived', config.token).data;
      if (customer?.id !== mapping.id || customer.type !== 'customers' ||
          typeof customer.attributes?.archived !== 'boolean') {
        return { ...row, mapping: 'customer-response-contract' };
      }
      return { ...row, mapping: customer.attributes.archived ? 'archived' : 'active' };
    } catch (error) {
      const code = /^(?:Booqable API returned HTTP )(\d{3})$/.exec(error.message)?.[1];
      return { ...row, mapping: code ? 'customer-http-' + code : 'customer-request-failed' };
    }
  });
  console.log(JSON.stringify(result));
  return result;
}
