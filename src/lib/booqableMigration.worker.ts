import { auditMigration, type MigrationWorkerResponse } from './booqableMigration'
import { previewReconciliationEvidence } from '../../scripts/booqable-email-bridge/reconciliation-plan.mjs'

// Browser-local computation only. No persistence, network requests or raw error payloads.
self.onmessage = (event: MessageEvent<{ input: Record<string, string>; targetText: string; reconciliationText?: string }>) => {
  let response: MigrationWorkerResponse
  try {
    const report = auditMigration(event.data.input, event.data.targetText)
    if (event.data.reconciliationText !== undefined) {
      report.reconciliationPreview = previewReconciliationEvidence(event.data.reconciliationText)
    }
    response = { ok: true, report }
  } catch {
    response = { ok: false }
  }
  self.postMessage(response, {})
}
