import { useMemo, useState } from 'react'
import { PageHeader, KpiStrip, cardStyle } from '../../components/ui/Page'
import type { Kpi } from '../../components/ui/Page'
import { PageBody } from '../../components/ui/PageBody'
import { DataTableShell } from '../../components/ui/DataTable'
import { ReportToolbar } from '../../components/ui/ReportToolbar'
import type { ReportCsvRow, ReportFilters } from '../../components/ui/ReportToolbar'
import { formatMoney } from '../../lib/money'
import { useCanViewMoney } from '../../lib/moneyVisibility'
import { useAuth } from '../../lib/auth'
import { useLoad } from '../../lib/queries/useLoad'
import { reportFilterOptions, hasReportFilters } from './reportStates'
import { getCrewTdsReport, rateStatusOf, type CrewTdsReportData } from '../../lib/queries/crewTdsReport'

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

export default function CrewTdsReport() {
  const money = useCanViewMoney()
  const { user } = useAuth()
  const [filters, setFilters] = useState<ReportFilters>({})
  const filtered = hasReportFilters(filters)

  const load = useLoad(() => getCrewTdsReport(reportFilterOptions(filters)), {
    key: JSON.stringify(filters),
    enabled: money,
  })
  const data: CrewTdsReportData | null = load.data

  const kpis = useMemo<Kpi[]>(() => {
    if (!data) return []
    const m = data.metrics
    return [
      {
        label: 'Total Gross Payouts',
        value: formatMoney(m.totalGross),
        icon: 'dollar',
        accent: 'primary',
        note: `${m.payoutCount} crew assignments (${m.paidCount} paid, ${m.pendingCount} pending)`,
        definition: 'Total gross liability for crew days booked across confirmed shoots.',
      },
      // RULING 2026-12-22 R-1222.15: recorded and estimated TDS are separate figures, and the
      // estimate uses the staff or freelance rate. Only the recorded figure is withholding.
      {
        label: 'TDS Estimate Rates',
        value: rateStatusOf(m.configuredRate, m.configuredStaffRate),
        icon: 'receipt',
        accent: m.configuredRate !== null && m.configuredStaffRate !== null ? 'neutral' : 'warn',
        note: m.configuredRate !== null && m.configuredStaffRate !== null
          ? 'Configured in Settings ▸ Financial'
          : 'Ruled 15% freelance, 1.5% staff (O-5); accountant confirms before setting',
        definition: 'Rates used only to estimate TDS on payouts that have no recorded figure.',
      },
      {
        label: 'TDS Recorded',
        value: formatMoney(m.totalTdsRecorded),
        icon: 'file',
        accent: 'success',
        note: 'Saved on paid payouts',
        definition: 'TDS amounts stored on paid crew payouts. This is the figure for IRD.',
      },
      {
        label: 'TDS Estimated',
        value: m.totalTdsEstimated !== null ? formatMoney(m.totalTdsEstimated) : 'Rate not set',
        icon: 'file',
        accent: 'warn',
        note: m.totalTdsEstimated !== null ? 'Forecast at the estimate rates, not withheld' : 'No estimate without a rate',
        definition: 'TDS expected on payouts with no recorded figure. Not evidence of withholding.',
      },
      {
        label: 'Net Payable / Paid',
        value: m.totalNet !== null ? formatMoney(m.totalNet) : 'TDS: rate not set',
        icon: 'check',
        accent: 'neutral',
        note: m.totalNet !== null ? 'Net disbursement to crew' : 'Awaiting accountant rate configuration',
        definition: 'Gross crew payouts minus statutory TDS deduction.',
      },
    ]
  }, [data])

  const getCsvRows = (): ReportCsvRow[] => {
    if (!data) return []
    return [
      ['Crew Payouts & TDS Withholding Report (Nepal IRD)'],
      ['Metric', 'Value'],
      ['Total Gross Payouts', formatMoney(data.metrics.totalGross)],
      ['TDS Estimate Rates', rateStatusOf(data.metrics.configuredRate, data.metrics.configuredStaffRate)],
      ['TDS Recorded', formatMoney(data.metrics.totalTdsRecorded)],
      ['TDS Estimated', data.metrics.totalTdsEstimated !== null ? formatMoney(data.metrics.totalTdsEstimated) : 'Rate not set'],
      ['Total Net Payable', data.metrics.totalNet !== null ? formatMoney(data.metrics.totalNet) : 'TDS: rate not set'],
      ['Total Assignments', String(data.metrics.payoutCount)],
      ['Paid Assignments', String(data.metrics.paidCount)],
      ['Pending Assignments', String(data.metrics.pendingCount)],
      [],
      ['Monthly IRD TDS Schedule (Bikram Sambat Fiscal Periods)'],
      ['Month (AD)', 'BS Month', 'Payouts', 'Gross Payouts', 'TDS Recorded', 'TDS Estimated', 'Net Paid', 'Rate Status'],
      ...data.monthlySchedule.map((m): ReportCsvRow => [
        m.monthAd,
        m.monthBs,
        m.payoutCount,
        formatMoney(m.grossPayouts),
        formatMoney(m.tdsRecorded),
        m.tdsEstimated !== null ? formatMoney(m.tdsEstimated) : 'Rate not set',
        m.netPaid !== null ? formatMoney(m.netPaid) : 'TDS: rate not set',
        m.rateStatus,
      ]),
      [],
      ['Crew Payouts Register'],
      ['Booking No', 'Crew Member', 'Position', 'Start Date (AD)', 'Start Date (BS)', 'Days', 'Gross', 'Crew Type', 'TDS %', 'TDS', 'TDS Basis', 'Net Payout', 'Status', 'Paid At', 'Notes'],
      ...data.payouts.map((p): ReportCsvRow => [
        p.crewBookingNo,
        p.crewMemberName,
        p.position,
        p.startDateAd,
        p.startDateBs,
        p.days,
        formatMoney(p.grossPayout),
        p.isInternalStaff ? 'Staff' : 'Freelance',
        p.tdsRatePercent !== null ? `${p.tdsRatePercent}%` : 'Rate not set',
        p.tdsAmount !== null ? formatMoney(p.tdsAmount) : 'TDS: rate not set',
        p.tdsAmount === null ? '—' : p.tdsIsRecorded ? 'Recorded' : 'Estimated',
        p.netPayout !== null ? formatMoney(p.netPayout) : 'TDS: rate not set',
        p.payoutStatus,
        p.paidAt || '—',
        p.notes || '—',
      ]),
    ]
  }

  // Law 6: money roles only (Owner, Admin, Manager, Accounts)
  if (!money) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
        <PageHeader icon="receipt" title="Crew TDS Report" description="Monthly crew payouts, recorded and estimated TDS, and net payable for the accountant." />
        <PageBody
          restricted
          restrictedReason="Crew payout rates and TDS deductions are restricted to money roles."
          restrictedRequiredRole="Owner, Admin, Manager, or Accounts"
        >
          {null}
        </PageBody>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
      <PageHeader
        icon="receipt"
        title="Crew TDS Report"
        description="Monthly crew payouts, recorded and estimated TDS, and net payable for the accountant (Ruling D25 / O-5, R-1222.15)."
      />

      <ReportToolbar
        title="Crew TDS Report"
        value={filters}
        onChange={setFilters}
        dateColumn="start_date"
        csv={{
          filename: 'crew-tds-report',
          build: getCsvRows,
          ...(user?.name ? { generatedBy: user.name } : {}),
        }}
      />

      <PageBody
        noun="crew TDS payouts"
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        empty={!data || data.payouts.length === 0}
        emptyIsFiltered={filtered}
        onClearFilters={() => setFilters({})}
      >
        {data && (
          <>
            <KpiStrip items={kpis} />

            {/* Monthly TDS Schedule */}
            <div style={cardStyle}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                <h3 style={{ margin: 0, fontSize: 'var(--t-h3)', fontWeight: 600 }}>Monthly TDS Withholding Schedule</h3>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>
                  Aggregated per Bikram Sambat fiscal month for Nepal IRD filing reconciliation.
                </p>
              </div>

              <DataTableShell ariaLabel="Monthly TDS Withholding Schedule">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Month (AD)</th>
                      <th style={th}>BS Month</th>
                      <th style={{ ...th, textAlign: 'right' }}>Payouts</th>
                      <th style={{ ...th, textAlign: 'right' }}>Gross Payouts (Rs)</th>
                      <th style={{ ...th, textAlign: 'right' }}>TDS Recorded (Rs)</th>
                      <th style={{ ...th, textAlign: 'right' }}>TDS Estimated (Rs)</th>
                      <th style={{ ...th, textAlign: 'right' }}>Net Paid (Rs)</th>
                      <th style={th}>TDS Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.monthlySchedule.map((m) => (
                      <tr key={m.monthKey}>
                        <td style={td}>{m.monthAd}</td>
                        <td style={td}>
                          <span className="eyebrow-pill" style={{ textTransform: 'none', fontSize: 'var(--t-th)' }}>
                            {m.monthBs}
                          </span>
                        </td>
                        <td style={{ ...td, textAlign: 'right' }}>{m.payoutCount}</td>
                        <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{formatMoney(m.grossPayouts)}</td>
                        <td style={{ ...td, textAlign: 'right' }}>{formatMoney(m.tdsRecorded)}</td>
                        <td style={{ ...td, textAlign: 'right', color: m.tdsEstimated !== null ? 'var(--text)' : 'var(--muted)' }}>
                          {m.tdsEstimated !== null ? formatMoney(m.tdsEstimated) : 'Rate not set'}
                        </td>
                        <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: m.netPaid !== null ? 'var(--text)' : 'var(--muted)' }}>
                          {m.netPaid !== null ? formatMoney(m.netPaid) : 'TDS: rate not set'}
                        </td>
                        <td style={td}>
                          <span style={{ fontSize: 'var(--t-th)', color: m.rateStatus.includes('not set') ? 'var(--warn-fg, #b45309)' : 'var(--text2)' }}>
                            {m.rateStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            </div>

            {/* Detailed Payouts Register */}
            <div style={cardStyle}>
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)' }}>
                <h3 style={{ margin: 0, fontSize: 'var(--t-h3)', fontWeight: 600 }}>Crew Payouts Register</h3>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--t-meta)', color: 'var(--text2)' }}>
                  Recorded TDS is saved on paid payouts. Every other TDS figure is an estimate.
                </p>
              </div>

              <DataTableShell ariaLabel="Detailed Crew Payouts Register">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Booking</th>
                      <th style={th}>Crew Member</th>
                      <th style={th}>Role</th>
                      <th style={th}>Date</th>
                      <th style={{ ...th, textAlign: 'right' }}>Days</th>
                      <th style={{ ...th, textAlign: 'right' }}>Gross (Rs)</th>
                      <th style={{ ...th, textAlign: 'right' }}>TDS (Rs)</th>
                      <th style={{ ...th, textAlign: 'right' }}>Net Payable (Rs)</th>
                      <th style={th}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.payouts.map((p) => (
                      <tr key={p.id}>
                        <td style={{ ...td, fontWeight: 600 }}>{p.crewBookingNo}</td>
                        <td style={td}>
                          <div>{p.crewMemberName}</div>
                          <div style={{ fontSize: 'var(--t-th)', color: 'var(--muted)' }}>{p.phone || 'No phone'}</div>
                        </td>
                        <td style={td}>{p.position}</td>
                        <td style={td}>
                          <div>{p.startDateAd}</div>
                          <div style={{ fontSize: 'var(--t-th)', color: 'var(--muted)' }}>{p.startDateBs}</div>
                        </td>
                        <td style={{ ...td, textAlign: 'right' }}>{p.days}</td>
                        <td style={{ ...td, textAlign: 'right', fontWeight: 600 }}>{formatMoney(p.grossPayout)}</td>
                        <td style={{ ...td, textAlign: 'right', color: p.tdsAmount !== null ? 'var(--text)' : 'var(--muted)' }}>
                          {p.tdsAmount !== null ? formatMoney(p.tdsAmount) : 'TDS: rate not set'}
                          {p.tdsRatePercent !== null && (
                            <span style={{ marginLeft: 4, fontSize: 'var(--t-th)', color: 'var(--muted)' }}>
                              ({p.tdsRatePercent}%)
                            </span>
                          )}
                          {p.tdsAmount !== null && (
                            <div style={{ fontSize: 'var(--t-th)', color: 'var(--muted)' }}>
                              {p.tdsIsRecorded ? 'Recorded' : `Estimated · ${p.isInternalStaff ? 'staff' : 'freelance'}`}
                            </div>
                          )}
                        </td>
                        <td style={{ ...td, textAlign: 'right', fontWeight: 600, color: p.netPayout !== null ? 'var(--text)' : 'var(--muted)' }}>
                          {p.netPayout !== null ? formatMoney(p.netPayout) : 'TDS: rate not set'}
                        </td>
                        <td style={td}>
                          <span
                            className="eyebrow-pill"
                            style={{
                              textTransform: 'none',
                              background: p.payoutStatus === 'Paid' ? 'var(--success-bg, #ecfdf5)' : 'var(--badge-bg)',
                              color: p.payoutStatus === 'Paid' ? 'var(--success-fg, #065f46)' : 'var(--text2)',
                            }}
                          >
                            {p.payoutStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DataTableShell>
            </div>
          </>
        )}
      </PageBody>
    </div>
  )
}
