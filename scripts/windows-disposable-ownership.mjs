// Pure policy helpers for a future self-hosted disposable runner.
// No Docker commands, filesystem mutations, network calls, or authorization to start a stack.
export function disposableProjectId(runId, attempt) {
  for (const value of [runId, attempt]) {
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,15}$/.test(value)) {
      throw new Error('Invalid CI run identity')
    }
  }
  return 'babin-e2e-' + runId + '-' + attempt
}

// A trusted runtime adapter must collect the inventory and ownership labels
// directly from the pinned local daemon, under an exclusive host lock.
export function ownedResourceIds({ projectId, runId, attempt, beforeIds, resources }) {
  if (projectId !== disposableProjectId(runId, attempt)) throw new Error('Project identity mismatch')
  if (!Array.isArray(beforeIds) || !Array.isArray(resources)) throw new Error('Missing resource inventory')
  if (beforeIds.some(id => typeof id !== 'string' || !id) || new Set(beforeIds).size !== beforeIds.length) {
    throw new Error('Invalid baseline inventory')
  }
  const baseline = new Set(beforeIds)
  const seen = new Set()
  return resources.map(resource => {
    if (!resource || typeof resource.id !== 'string' || !resource.id ||
        !['container', 'volume', 'network'].includes(resource.kind) ||
        baseline.has(resource.id) || seen.has(resource.id)) {
      throw new Error('Existing, duplicate, or invalid resource; cleanup refused')
    }
    if (resource.projectId !== projectId || resource.runId !== runId || resource.attempt !== attempt) {
      throw new Error('Unproven resource ownership; cleanup refused')
    }
    seen.add(resource.id)
    return { kind: resource.kind, id: resource.id }
  })
}
