import { auditMigration, type MigrationWorkerResponse } from './booqableMigration'

// Browser-local computation only. No persistence, network requests or raw error payloads.
self.onmessage = (event: MessageEvent<{ input: Record<string, string>; targetText: string }>) => {
  let response: MigrationWorkerResponse
  try {
    response = { ok: true, report: auditMigration(event.data.input, event.data.targetText) }
  } catch {
    response = { ok: false }
  }
  self.postMessage(response, {})
}
