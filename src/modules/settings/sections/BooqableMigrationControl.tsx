import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../lib/auth'
import { canManageSettings } from '../../../lib/rbac'
import { MAX_SNAPSHOT_BYTES, SOURCE_TABS, migrationDatasetLabel, migrationSourceFileHint, type MigrationReport, type MigrationWorkerResponse } from '../../../lib/booqableMigration'

export function BooqableMigrationControl() {
  const { user } = useAuth()
  if (!user || !canManageSettings(user.role)) return <span>Owner-only local reconciliation.</span>
  return <MigrationWorkspace key={user.id} />
}

function MigrationWorkspace() {
  const [report, setReport] = useState<MigrationReport | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [page, setPage] = useState(0)
  const version = useRef(0)
  const workerRef = useRef<Worker | null>(null)
  useEffect(() => () => {
    version.current++
    workerRef.current?.terminate()
  }, [])
  const source = useRef<HTMLInputElement>(null)
  const target = useRef<HTMLInputElement>(null)
  const reconciliation = useRef<HTMLInputElement>(null)
  const clear = () => {
    version.current++
    workerRef.current?.terminate()
    workerRef.current = null
    setReport(null)
    setError('')
    setBusy(false)
    setPage(0)
  }
  const run = async () => {
    clear()
    const request = version.current
    setBusy(true)
    try {
      const csvFiles = Array.from(source.current?.files ?? [])
      const os = target.current?.files?.[0]
      const evidence = reconciliation.current?.files?.[0]
      if (!os || csvFiles.length !== SOURCE_TABS.length || (evidence && evidence.size > 1024 * 1024) || csvFiles.reduce((n, f) => n + f.size, os.size + (evidence?.size ?? 0)) > MAX_SNAPSHOT_BYTES) {
        throw new Error('Select six named CSV exports and one OS JSON snapshot within the size limit.')
      }
      const input: Record<string, string> = {}
      for (const tab of SOURCE_TABS) {
        const hits = csvFiles.filter(f => f.name === tab + '.csv')
        const file = hits[0]
        if (hits.length !== 1 || !file) throw new Error('Required CSV files are missing or incorrectly named.')
        input[tab] = await file.text()
      }
      const targetText = await os.text()
      const reconciliationText = evidence ? await evidence.text() : undefined
      if (request !== version.current) return
      const worker = new Worker(new URL('../../../lib/booqableMigration.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker
      const finish = (response: MigrationWorkerResponse) => {
        if (request !== version.current) return
        worker.terminate()
        workerRef.current = null
        if (response.ok) setReport(response.report)
        else setError('Unable to reconcile these files. Check exact filenames, required columns, snapshot schema and file size. No records changed.')
        setBusy(false)
      }
      worker.onmessage = (event: MessageEvent<MigrationWorkerResponse>) => finish(event.data)
      worker.onerror = event => { event.preventDefault(); finish({ ok: false }) }
      worker.onmessageerror = () => finish({ ok: false })
      worker.postMessage({ input, targetText, reconciliationText })
    } catch {
      if (request === version.current) {
        workerRef.current?.terminate()
        workerRef.current = null
        setError('Unable to reconcile these files. Check exact filenames, required columns, snapshot schema and file size. No records changed.')
        setBusy(false)
      }
    }
  }
  const blockers = report?.exceptions.filter(e => e.severity === 'blocker').length ?? 0
  const pageSize = 25
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, minWidth: 0, width: '100%', overflowWrap: 'anywhere' }}>
      <p>Local dry run only. Select fresh exports from the Booqable bridge and an authorized OS snapshot. No network calls, imports, holds, or payments are created.</p>
      <label style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0, gap: 4 }}>
        Booqable CSV exports (six files)
        <input ref={source} type="file" accept=".csv,text/csv" multiple onChange={clear} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }} />
      </label>
      <p style={{ overflowWrap: 'anywhere' }}>{SOURCE_TABS.map(migrationSourceFileHint).join(', ')}. Keep all original export filenames.</p>
      <label style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', minWidth: 0, gap: 4 }}>
        OS reconciliation snapshot (JSON)
        <input ref={target} type="file" accept=".json,application/json" onChange={clear} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', width: '100%', boxSizing: 'border-box' }} />
      </label>
      <label style={{ display: 'grid', minWidth: 0, gap: 4 }}>
        Optional reconciliation evidence (JSON, local preview only, 1 MB maximum)
        <input ref={reconciliation} type="file" accept=".json,application/json" onChange={clear} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%' }} />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={() => void run()} disabled={busy} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}> {busy ? 'Reading exports…' : 'Run read-only reconciliation'} </button>
        <button type="button" onClick={() => { clear(); if (source.current) source.current.value = ''; if (target.current) target.current.value = ''; if (reconciliation.current) reconciliation.current.value = '' }} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>Clear files and report</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Reading selected files. Import remains unavailable.</p>}
      {!report && !busy && !error && <p role="status">No reconciliation yet.</p>}
      {report && <>
        <p role="status"><strong>{blockers} blockers · {report.exceptions.length - blockers} review items</strong></p>
        <p>Open rentals: {report.activeOrders} · planning rows: {report.activePlans} · exact quantity hold matches: {report.exactHoldMatches}</p>
        <p><strong>Import locked.</strong> This local snapshot is not proof of live availability, complete exports, approved identity, serial custody or accounting integrity.</p>
        <div style={{ display: 'grid', gap: 8 }}>
          {Object.entries(report.matching).map(([dataset, summary]) => (
            <div key={dataset} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-input)', padding: 10, overflowWrap: 'anywhere' }}>
              <strong>{migrationDatasetLabel(dataset)}</strong>
              <div>{summary.mapped} mapped · {summary.candidate} candidates · {summary.ambiguous} ambiguous · {summary.unmatched} unmatched</div>
            </div>
          ))}
        </div>
        <details><summary>Snapshot row counts</summary>
          <dl>{Object.entries(report.counts).map(([label, count]) => <div key={label}><dt>{migrationDatasetLabel(label)}</dt><dd>{count}</dd></div>)}</dl>
        </details>
        {report.reconciliationPreview && <p><strong>Local evidence preview: {report.reconciliationPreview.state}</strong> · {report.reconciliationPreview.reason}. Evidence is not authenticated. No writes or confirmation permitted.</p>}
        <h3>Exception register</h3>
        {report.exceptions.length === 0 ? <p>No exceptions found in these inputs. Import is still locked.</p> : <>
          <ol start={page * pageSize + 1} style={{ display: 'grid', gap: 8, paddingInlineStart: 24 }}>
            {report.exceptions.slice(page * pageSize, (page + 1) * pageSize).map((e, i) => (
              <li key={page * pageSize + i} style={{ overflowWrap: 'anywhere' }}>
                <strong>{e.severity === 'blocker' ? 'Blocker' : 'Review'} · {e.code}</strong>
                <div>{migrationDatasetLabel(e.dataset)} · row {e.row}</div>
                <div>{e.detail}</div>
              </li>
            ))}
          </ol>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button type="button" disabled={page === 0} onClick={() => setPage(p => p - 1)} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>Previous</button>
            <span>Page {page + 1} of {Math.ceil(report.exceptions.length / pageSize)}</span>
            <button type="button" disabled={(page + 1) * pageSize >= report.exceptions.length} onClick={() => setPage(p => p + 1)} style={{ minHeight: 44, minWidth: 0, maxWidth: '100%', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>Next</button>
          </div>
        </>}
      </>}
    </div>
  )
}
