// Pure Windows disposable migration target selection. No Docker calls or SQL writes.
export function selectWindowsMigrationTarget({ projectId, runId, attempt, beforeIds, containers }) {
  if (![runId, attempt].every(v => typeof v === 'string' && /^[1-9][0-9]{0,15}$/.test(v)) ||
      projectId !== `babin-e2e-${runId}-${attempt}`) throw new Error('Invalid disposable identity')
  if (!Array.isArray(beforeIds) || !Array.isArray(containers)) throw new Error('Missing inventory')
  const matching = containers.filter(c => c?.name === `supabase_db_${projectId}`)
  if (matching.length !== 1) throw new Error('Expected exactly one disposable database')
  const db = matching[0]
  if (typeof db.id !== 'string' || !/^[a-f0-9]{64}$/.test(db.id) || beforeIds.includes(`container:${db.id}`) ||
      db.projectId !== projectId || db.runId !== runId || db.attempt !== attempt || db.running !== true) {
    throw new Error('Unproven disposable database ownership')
  }
  return db.id
}
