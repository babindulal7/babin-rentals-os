// Dry-run cleanup planning only; never executes Docker commands.
import { disposableProjectId, ownedResourceIds } from './windows-disposable-ownership.mjs'

function typedId(kind, id) {
  if (typeof id !== 'string' ||
      !((['container', 'network'].includes(kind) && /^[a-f0-9]{64}$/.test(id)) || (kind === 'volume' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(id)))) {
    throw new Error('Invalid resource identifier')
  }
  return kind + ':' + id
}
function inventory(ids) {
  if (!Array.isArray(ids)) throw new Error('Missing inventory')
  const keys = ids.map(key => {
    if (typeof key !== 'string') throw new Error('Invalid inventory key')
    const colon = key.indexOf(':')
    return typedId(key.slice(0, colon), key.slice(colon + 1))
  })
  if (new Set(keys).size !== keys.length) throw new Error('Duplicate inventory')
  return new Set(keys)
}
export function planDisposableCleanup({ runId, attempt, beforeIds, afterIds, resources }) {
  const projectId = disposableProjectId(runId, attempt)
  const before = inventory(beforeIds), after = inventory(afterIds)
  if ([...before].some(key => !after.has(key))) throw new Error('Baseline changed; cleanup refused')
  const added = new Set([...after].filter(key => !before.has(key)))
  if (!Array.isArray(resources)) throw new Error('Missing inspected resources')
  const typed = resources.map(r => ({ ...r, id: typedId(r?.kind, r?.id) }))
  const owned = ownedResourceIds({ projectId, runId, attempt, beforeIds: [...before], resources: typed })
  if (owned.length !== added.size || owned.some(r => !added.has(r.id))) {
    throw new Error('Inventory and ownership evidence disagree; cleanup refused')
  }
  const order = { container: 0, network: 1, volume: 2 }
  return owned.map(r => ({ kind: r.kind, id: r.id.slice(r.kind.length + 1) }))
    .sort((a, b) => order[a.kind] - order[b.kind] || a.id.localeCompare(b.id))
}
