import { useCallback, useEffect, useState } from 'react'
import { Card } from '../../../components/ui/Page'
import { LoadingSkeleton, ErrorBanner, EmptyState } from '../../../components/ui/StateViews'
import { listLiveBranches, type LiveBranch } from '../../../lib/queries/branches'

/**
 * The Branches tab of the live app: only what the database holds. The demo build keeps
 * `BranchesPane`, whose counts, revenue and Add Branch have no query behind them.
 */
export function LiveBranchesPane({ directory }: { directory: boolean }) {
  const [rows, setRows] = useState<LiveBranch[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    setError(null)
    setRows(null)
    listLiveBranches(directory)
      .then(setRows)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not read the branches.'))
  }, [directory])
  useEffect(load, [load])

  if (error) return <ErrorBanner title="Branches did not load" message={error} onRetry={load} />
  if (!rows) return <LoadingSkeleton />
  if (rows.length === 0) return <EmptyState title="No branches" description="No branch is recorded yet." />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)', minWidth: 0 }}>
      {rows.map((b) => (
        <Card key={b.id} title={b.name}>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content minmax(0,1fr)', gap: '6px 14px', fontSize: 'var(--t-meta)' }}>
            {(
              [
                ['Code', b.code],
                ['Status', b.isActive ? 'Active' : 'Inactive'],
                ...(directory ? ([['Address', b.address], ['Phone', b.phone]] as const) : []),
                ['Warehouses', b.warehouses.map((w) => w.name).join(', ') || 'None'],
              ] as ReadonlyArray<readonly [string, string]>
            ).map(([label, value]) => (
              <div key={label} style={{ display: 'contents' }}>
                <dt style={{ color: 'var(--muted)' }}>{label}</dt>
                <dd style={{ margin: 0, color: 'var(--text)' }}>{value || '—'}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
    </div>
  )
}
