import { formatAd } from '../../lib/bs'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader, KpiStrip, cardStyle } from '../../components/ui/Page'
import type { Kpi } from '../../components/ui/Page'
import { DataTableShell } from '../../components/ui/DataTable'
import { ReportToolbar, withinReportRange } from '../../components/ui/ReportToolbar'
import { PageBody } from '../../components/ui/PageBody'
import type { ReportCsvRow, ReportFilters } from '../../components/ui/ReportToolbar'
import { Donut, Legend, type Slice } from '../../components/ui/Charts'
import { ReportFamiliesNav } from '../../components/ui/ReportFamiliesNav'
import Icon from '../../components/ui/Icon'
import { formatMoney } from '../../lib/money'
import type { Paisa } from '../../lib/money'
import { useCanViewMoney } from '../../lib/moneyVisibility'
import { useViewport } from '../../lib/device'
import { useLoad } from '../../lib/queries/useLoad'
import {
  listCases,
  type Case,
  CASE_TYPE_ICON,
  CASE_PRIORITY_META,
  CASE_STATUS_META,
} from '../../lib/queries/cases'

type CasesTab = 'overview' | 'financial' | 'types' | 'register'

const th = {
  textAlign: 'left' as const,
  padding: '10px 12px',
  fontSize: 'var(--t-th)',
  fontWeight: 600,
  color: 'var(--text2)',
  whiteSpace: 'nowrap' as const,
  borderBottom: '1px solid var(--border)',
}

const td = {
  height: 'var(--row-min-h)',
  padding: '10px 12px',
  fontSize: 'var(--t-meta)',
  color: 'var(--text)',
  borderBottom: '1px solid var(--border)',
}

export default function CasesReport() {
  const money = useCanViewMoney()
  const viewport = useViewport()
  const [activeTab, setActiveTab] = useState<CasesTab>('overview')
  const [filters, setFilters] = useState<ReportFilters>({})
  /*
   * Phase 6. The read used to be `void listCases().then(...)` with no catch:
   * `listCases` throws on a failed read (as it should), so a failure left the
   * page "Loading…" forever behind KPIs that read 0. `useLoad` turns the throw
   * into the Error state with Retry (worded as offline when it is).
   *
   * The toolbar's date range never narrowed anything — `listCases` was called
   * without it and does not apply `dateRange`. It is applied here, on the
   * client, with the toolbar's own comparison, so "no cases in this range" is
   * a real no-results state rather than the full register under a range that
   * says otherwise.
   */
  const load = useLoad(() => listCases())
  const allCases = useMemo<Case[]>(() => load.data?.rows ?? [], [load.data])
  const cases = useMemo(
    () => allCases.filter((c) => withinReportRange(c.openedAd, filters.dateRange)),
    [allCases, filters.dateRange],
  )

  // KPIs
  const kpis = useMemo<Kpi[]>(() => {
    const openCount = cases.filter((c) => !['Resolved', 'Closed'].includes(c.status)).length
    const totalAssessed = cases.reduce((sum, c) => sum + (c.assessedPaisa as number), 0) as Paisa
    const totalRecovered = cases.reduce(
      (sum, c) =>
        sum +
        (c.chargedToClientPaisa as number) +
        (c.depositAppliedPaisa as number) +
        (c.insuranceClaimedPaisa as number) +
        (c.recoveredFromPartnerPaisa as number),
      0,
    ) as Paisa
    const totalAbsorbed = cases.reduce((sum, c) => sum + (c.absorbedPaisa as number), 0) as Paisa
    const resolutionRate = cases.length > 0
      ? Math.round(((cases.length - openCount) / cases.length) * 100)
      : 0

    return [
      {
        label: 'Open Incident Cases',
        value: String(openCount),
        icon: 'alert_triangle',
        accent: openCount > 0 ? 'warn' : 'neutral',
        note: `${cases.length} total recorded cases`,
      },
      {
        label: 'Assessed Exposure',
        value: money ? formatMoney(totalAssessed) : '—',
        icon: 'dollar',
        accent: 'danger',
        note: money ? 'Total hardware risk evaluated' : /* Restricted (Law 6) */ "Restricted",
      },
      {
        label: 'Recovered Claims',
        value: money ? formatMoney(totalRecovered) : '—',
        icon: 'check',
        accent: 'success',
        note: money ? `${resolutionRate}% resolution rate` : /* Restricted (Law 6) */ "Restricted",
      },
      {
        label: 'Absorbed Loss',
        value: money ? formatMoney(totalAbsorbed) : '—',
        icon: 'arrow_down',
        accent: (totalAbsorbed as number) > 0 ? 'danger' : 'neutral',
        note: money ? 'Losses absorbed by Babin Rentals' : /* Restricted (Law 6) */ "Restricted",
      },
    ]
  }, [cases, money])

  // Priority Donut slices
  const prioritySlices: Slice[] = useMemo(() => {
    const counts: Record<string, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 }
    cases.forEach((c) => {
      counts[c.priority] = (counts[c.priority] ?? 0) + 1
    })
    return Object.entries(counts).map(([pri, cnt]) => ({
      label: pri,
      value: cnt,
      display: `${cnt} cases`,
      percent: cases.length > 0 ? `${Math.round((cnt / cases.length) * 100)}%` : '0%',
    }))
  }, [cases])

  // Type Donut slices
  const typeSlices: Slice[] = useMemo(() => {
    const counts: Record<string, number> = {}
    cases.forEach((c) => {
      counts[c.type] = (counts[c.type] ?? 0) + 1
    })
    return Object.entries(counts).map(([type, cnt]) => ({
      label: type,
      value: cnt,
      display: `${cnt} cases`,
      percent: cases.length > 0 ? `${Math.round((cnt / cases.length) * 100)}%` : '0%',
    }))
  }, [cases])

  // Status breakdown
  const statusBreakdown = useMemo(() => {
    const counts: Record<string, number> = {}
    cases.forEach((c) => {
      counts[c.status] = (counts[c.status] ?? 0) + 1
    })
    return Object.entries(counts).map(([status, cnt]) => ({
      status,
      count: cnt,
      share: cases.length > 0 ? Math.round((cnt / cases.length) * 100) : 0,
    }))
  }, [cases])

  // CSV rows
  function getCsvRows(): ReportCsvRow[] {
    if (activeTab === 'financial') {
      return [
        ['Incident Cases Financial Impact Report'],
        ['Case No', 'Title', 'Assessed Cost', 'Charged Client', 'Deposit Applied', 'Insurance', 'Warranty', 'Absorbed'],
        ...cases.map((c): ReportCsvRow => [
          c.id,
          c.title,
          money ? formatMoney(c.assessedPaisa) : 'Restricted',
          money ? formatMoney(c.chargedToClientPaisa) : 'Restricted',
          money ? formatMoney(c.depositAppliedPaisa) : 'Restricted',
          money ? formatMoney(c.insuranceClaimedPaisa) : 'Restricted',
          money ? formatMoney(c.warrantyCoveredPaisa) : 'Restricted',
          money ? formatMoney(c.absorbedPaisa) : 'Restricted',
        ]),
      ]
    } else {
      return [
        ['Incident Cases Register'],
        ['Case No', 'Type', 'Title', 'Counterparty', 'Priority', 'Status', 'Opened Date', 'Assessed', 'Absorbed'],
        ...cases.map((c): ReportCsvRow => [
          c.id,
          c.type,
          c.title,
          c.counterpartyName,
          c.priority,
          c.status,
          formatAd(c.openedAd),
          money ? formatMoney(c.assessedPaisa) : 'Restricted',
          money ? formatMoney(c.absorbedPaisa) : 'Restricted',
        ]),
      ]
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
      <PageHeader
        icon="alert_triangle"
        title="Cases & Incident Reports"
        description="Incident logs, damage assessments, repair quotes, warranty claims, and client loss recovery."
      />

      <ReportFamiliesNav current="Cases" />

      <ReportToolbar
        title="Cases & Incident Reports"
        value={filters}
        onChange={setFilters}
        dateColumn="opened_at"
        csv={{
          filename: `cases-${activeTab}`,
          build: getCsvRows,
        }}
      >
        <div
          role="group"
          aria-label="Cases report views"
          className="report-view-toggle"
          style={{ display: 'inline-flex' }}
        >
          {([
            ['Incident Overview', 'overview'],
            ['Financial Impact', 'financial'],
            ['Incident Types', 'types'],
            ['Cases Register', 'register'],
          ] as const).map(([label, tab]) => {
            const active = activeTab === tab
            return (
              <button
                key={tab}
                type="button"
                className="tap"
                onClick={() => setActiveTab(tab)}
                aria-pressed={active}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  fontSize: 'var(--t-meta)',
                  fontWeight: active ? 600 : 400,
                  border: '1px solid var(--border)',
                  background: active ? 'var(--select-bg)' : 'transparent',
                  color: active ? 'var(--select-fg)' : 'var(--text2)',
                  borderRadius:
                    tab === 'overview'
                      ? 'var(--rad-sm) 0 0 var(--rad-sm)'
                      : tab === 'register'
                        ? '0 var(--rad-sm) var(--rad-sm) 0'
                        : 0,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            )
          })}
        </div>
      </ReportToolbar>

      <PageBody
        noun="cases"
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        hasRows={allCases.length > 0}
        skeleton="kpi"
        empty={load.data !== null && cases.length === 0}
        emptyIsFiltered={allCases.length > 0}
        onClearFilters={() => setFilters({})}
        {...(allCases.length === 0
          ? {
              emptyTitle: 'No incident cases yet',
              emptyMessage: 'Cases are opened from a return, a damage finding or the Cases queue. None has been opened.',
            }
          : { emptyTitle: 'No cases opened in this range' })}
      >
      {/* KPI Strip */}
      <KpiStrip items={kpis} columns={viewport === 'phone' ? 1 : viewport === 'tablet' ? 2 : 4} />

      {activeTab === 'overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: viewport === 'phone' ? '1fr' : '320px 1fr', gap: 'var(--sp-md)', alignItems: 'start' }}>
          <div style={{ ...cardStyle, padding: 'var(--sp-md)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <h4 style={{ margin: '0 0 var(--sp-md)', alignSelf: 'flex-start', fontSize: 'var(--t-h4)', color: 'var(--text)' }}>
              Priority Distribution
            </h4>
            <Donut slices={prioritySlices} size={180} />
            <div style={{ marginTop: 'var(--sp-md)', width: '100%' }}>
              <Legend slices={prioritySlices} />
            </div>
          </div>

          <DataTableShell ariaLabel="Active cases status distribution and workflow stage">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Status</th>
                  <th style={th}>Case Count</th>
                  <th style={th}>Share of Total</th>
                  <th style={th}>Resolution State</th>
                </tr>
              </thead>
              <tbody>
                {statusBreakdown.map((s) => (
                  <tr key={s.status}>
                    <td style={td}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '2px 8px',
                          borderRadius: 'var(--rad-sm)',
                          fontSize: 'var(--t-micro)',
                          fontWeight: 600,
                          background:
                            s.status === 'Resolved' || s.status === 'Closed'
                              ? 'var(--success-surface)'
                              : s.status === 'Under Review' || s.status === 'Awaiting Decision'
                                ? 'var(--warn-surface)'
                                : 'var(--danger-surface)',
                          color:
                            s.status === 'Resolved' || s.status === 'Closed'
                              ? 'var(--success)'
                              : s.status === 'Under Review' || s.status === 'Awaiting Decision'
                                ? 'var(--warn)'
                                : 'var(--danger)',
                        }}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td style={td} className="figure">{s.count}</td>
                    <td style={td} className="figure">{s.share}%</td>
                    <td style={td}>
                      {['Resolved', 'Closed'].includes(s.status) ? (
                        <span style={{ color: 'var(--success)' }}>Resolved</span>
                      ) : (
                        <span style={{ color: 'var(--warn)' }}>Pending Action</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}

      {activeTab === 'financial' && (
        <DataTableShell ariaLabel="Financial settlement, client billing, deposit coverage, and loss absorption">
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={th}>Case No</th>
                <th style={th}>Incident Title</th>
                <th style={th}>Assessed Cost</th>
                <th style={th}>Billed to Client</th>
                <th style={th}>Deposit Applied</th>
                <th style={th}>Insurance / Partner</th>
                <th style={th}>Absorbed Loss</th>
              </tr>
            </thead>
            <tbody>
              {cases.map((c) => (
                <tr key={c.id}>
                  <td style={td}><strong>{c.id}</strong></td>
                  <td style={td}>{c.title}</td>
                  <td style={td} className="figure">{money ? formatMoney(c.assessedPaisa) : 'Restricted'}</td>
                  <td style={{ ...td, color: 'var(--success)' }} className="figure">
                    {money ? formatMoney(c.chargedToClientPaisa) : 'Restricted'}
                  </td>
                  <td style={td} className="figure">
                    {money ? formatMoney(c.depositAppliedPaisa) : 'Restricted'}
                  </td>
                  <td style={td} className="figure">
                    {money
                      ? formatMoney(((c.insuranceClaimedPaisa as number) + (c.recoveredFromPartnerPaisa as number)) as Paisa)
                      : 'Restricted'}
                  </td>
                  <td
                    style={{ ...td, color: (c.absorbedPaisa as number) > 0 ? 'var(--danger)' : 'var(--text2)' }}
                    className="figure"
                  >
                    {money ? formatMoney(c.absorbedPaisa) : 'Restricted'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {activeTab === 'types' && (
        <div style={{ display: 'grid', gridTemplateColumns: viewport === 'phone' ? '1fr' : '320px 1fr', gap: 'var(--sp-md)', alignItems: 'start' }}>
          <div style={{ ...cardStyle, padding: 'var(--sp-md)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <h4 style={{ margin: '0 0 var(--sp-md)', alignSelf: 'flex-start', fontSize: 'var(--t-h4)', color: 'var(--text)' }}>
              Incident Types
            </h4>
            <Donut slices={typeSlices} size={180} />
            <div style={{ marginTop: 'var(--sp-md)', width: '100%' }}>
              <Legend slices={typeSlices} />
            </div>
          </div>

          <DataTableShell ariaLabel="Breakdown of incident categories and occurrence volume">
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Incident Category</th>
                  <th style={th}>Total Incidents</th>
                  <th style={th}>Share of Total</th>
                  <th style={th}>Severity Profile</th>
                </tr>
              </thead>
              <tbody>
                {typeSlices.map((t) => (
                  <tr key={t.label}>
                    <td style={td}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Icon name={CASE_TYPE_ICON[t.label as keyof typeof CASE_TYPE_ICON] ?? 'alert_triangle'} size={15} />
                        <strong>{t.label}</strong>
                      </span>
                    </td>
                    <td style={td} className="figure">{t.value}</td>
                    <td style={td} className="figure">{t.percent}</td>
                    <td style={td}>{t.label === 'Damage' ? 'Hardware Repairs' : t.label === 'Theft' ? 'Asset Replacement' : 'Operational Triage'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </div>
      )}

      {activeTab === 'register' && (
        <DataTableShell ariaLabel="Exhaustive register of all incident cases and claim settlements">
          {/* Loading and empty are drawn once, by the PageBody above. */}
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={th}>Case No</th>
                  <th style={th}>Type</th>
                  <th style={th}>Title</th>
                  <th style={th}>Counterparty</th>
                  <th style={th}>Priority</th>
                  <th style={th}>Status</th>
                  <th style={th}>Opened Date</th>
                  <th style={th}>Assessed Cost</th>
                  <th style={th}>Action</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((c) => (
                  <tr key={c.id}>
                    <td style={td}><strong>{c.id}</strong></td>
                    <td style={td}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Icon name={CASE_TYPE_ICON[c.type] ?? 'alert_triangle'} size={14} />
                        {c.type}
                      </span>
                    </td>
                    <td style={td}>{c.title}</td>
                    <td style={td}>{c.counterpartyName}</td>
                    <td style={td}>
                      <span style={{ color: `var(--${CASE_PRIORITY_META[c.priority]?.token ?? 'neutral'})` }}>
                        {c.priority}
                      </span>
                    </td>
                    <td style={td}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '2px 8px',
                          borderRadius: 'var(--rad-sm)',
                          fontSize: 'var(--t-micro)',
                          fontWeight: 600,
                          background: 'var(--card-subtle)',
                        }}
                      >
                        <Icon name={CASE_STATUS_META[c.status]?.icon ?? 'flag'} size={12} />
                        {c.status}
                      </span>
                    </td>
                    <td style={td}>{formatAd(c.openedAd)}</td>
                    <td style={td} className="figure">{money ? formatMoney(c.assessedPaisa) : 'Restricted'}</td>
                    <td style={td}>
                      {c.linked?.linkedRecordId ? (
                        <Link
                          to={`/rentals/${c.linked.linkedRecordId}`}
                          style={{ color: 'var(--link)', fontWeight: 600, textDecoration: 'none' }}
                        >
                          View Booking
                        </Link>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
        </DataTableShell>
      )}
      </PageBody>
    </div>
  )
}
