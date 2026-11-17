import { useState, useId, useMemo } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Button'
import Icon from '../../../components/ui/Icon'
import { useAuth } from '../../../lib/auth'
import { canViewMoney } from '../../../lib/rbac'
import { BS_MONTHS, toBs } from '../../../lib/bs'
import { downloadZip } from '../../../lib/zip'
import {
  resolvePackPeriod,
  generateMonthlyPack,
  type MonthlyPackPeriod,
  type MonthlyPackResult,
} from '../../../lib/reports/monthlyPack'
import { formatMoney } from '../../../lib/money'

export interface MonthlyPackModalProps {
  isOpen: boolean
  onClose: () => void
}

export function MonthlyPackModal({ isOpen, onClose }: MonthlyPackModalProps) {
  const { user } = useAuth()
  const canSeeMoney = user?.role ? canViewMoney(user.role) : false

  const currentBs = useMemo(() => toBs(new Date()) ?? { year: 2083, month: 6, day: 1 }, [])

  const [mode, setMode] = useState<'bs' | 'ad'>('bs')
  const [bsYear, setBsYear] = useState<number>(currentBs.year)
  const [bsMonth, setBsMonth] = useState<number>(currentBs.month)
  const [adYear, setAdYear] = useState<number>(new Date().getFullYear())
  const [adMonth, setAdMonth] = useState<number>(new Date().getMonth() + 1)

  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<MonthlyPackResult | null>(null)

  const modeId = useId()
  const yearId = useId()
  const monthId = useId()

  const selectedPeriod: MonthlyPackPeriod = useMemo(
    () =>
      mode === 'bs'
        ? { mode: 'bs', year: bsYear, month: bsMonth }
        : { mode: 'ad', year: adYear, month: adMonth },
    [mode, bsYear, bsMonth, adYear, adMonth]
  )

  const resolved = useMemo(() => resolvePackPeriod(selectedPeriod), [selectedPeriod])

  const handleDownload = async () => {
    setGenerating(true)
    setError(null)

    try {
      const pack = await generateMonthlyPack(selectedPeriod)
      setPreview(pack)
      downloadZip(pack.zipBytes, pack.filename)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate monthly pack.')
    } finally {
      setGenerating(false)
    }
  }

  if (!canSeeMoney) {
    return (
      <Modal isOpen={isOpen} onClose={onClose} title="Monthly Accountant Pack" size="md">
        <div className="py-8 text-center text-muted">
          <Icon name="lock" size={32} className="mx-auto mb-2 text-warning" />
          <p className="font-semibold text-sm">Access Restricted</p>
          <p className="text-xs mt-1">
            Financial reports and statutory tax registers are restricted to financial roles.
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Monthly Pack for the Accountant" size="md">
      <div className="space-y-4 text-sm" style={{ color: 'var(--text)' }}>
        {error && (
          <div
            role="alert"
            className="p-3 rounded text-sm flex items-center gap-2"
            style={{
              background: 'var(--red-tint, rgba(239, 68, 68, 0.1))',
              color: 'var(--red, #ef4444)',
              border: '1px solid var(--red-border, rgba(239, 68, 68, 0.2))',
            }}
          >
            <Icon name="alert_triangle" size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor={modeId}
              className="block text-xs font-semibold mb-1"
              style={{ color: 'var(--text-muted)' }}
            >
              Calendar
            </label>
            <select
              id={modeId}
              value={mode}
              onChange={(e) => {
                setMode(e.target.value as 'bs' | 'ad')
                setPreview(null)
              }}
              className="w-full px-3 py-2 rounded border text-sm"
              style={{
                background: 'var(--card)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              <option value="bs">Bikram Sambat (BS)</option>
              <option value="ad">Gregorian (AD)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor={yearId}
              className="block text-xs font-semibold mb-1"
              style={{ color: 'var(--text-muted)' }}
            >
              Year
            </label>
            {mode === 'bs' ? (
              <select
                id={yearId}
                value={bsYear}
                onChange={(e) => {
                  setBsYear(Number(e.target.value))
                  setPreview(null)
                }}
                className="w-full px-3 py-2 rounded border text-sm"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                {[2080, 2081, 2082, 2083, 2084, 2085].map((y) => (
                  <option key={y} value={y}>
                    {y} BS
                  </option>
                ))}
              </select>
            ) : (
              <select
                id={yearId}
                value={adYear}
                onChange={(e) => {
                  setAdYear(Number(e.target.value))
                  setPreview(null)
                }}
                className="w-full px-3 py-2 rounded border text-sm"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                {[2024, 2025, 2026, 2027].map((y) => (
                  <option key={y} value={y}>
                    {y} AD
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label
              htmlFor={monthId}
              className="block text-xs font-semibold mb-1"
              style={{ color: 'var(--text-muted)' }}
            >
              Month
            </label>
            {mode === 'bs' ? (
              <select
                id={monthId}
                value={bsMonth}
                onChange={(e) => {
                  setBsMonth(Number(e.target.value))
                  setPreview(null)
                }}
                className="w-full px-3 py-2 rounded border text-sm"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                {BS_MONTHS.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {idx + 1} - {m}
                  </option>
                ))}
              </select>
            ) : (
              <select
                id={monthId}
                value={adMonth}
                onChange={(e) => {
                  setAdMonth(Number(e.target.value))
                  setPreview(null)
                }}
                className="w-full px-3 py-2 rounded border text-sm"
                style={{
                  background: 'var(--card)',
                  borderColor: 'var(--border)',
                  color: 'var(--text)',
                }}
              >
                {[
                  'January',
                  'February',
                  'March',
                  'April',
                  'May',
                  'June',
                  'July',
                  'August',
                  'September',
                  'October',
                  'November',
                  'December',
                ].map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {idx + 1} - {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div
          className="p-3 rounded border text-xs space-y-2"
          style={{ background: 'var(--card2)', borderColor: 'var(--border)' }}
        >
          <div className="font-semibold text-sm flex items-center justify-between">
            <span>Package Contents ({resolved.label})</span>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted text-muted">
              5 Files (ZIP)
            </span>
          </div>
          <ul className="space-y-1.5 list-none pl-0">
            <li className="flex items-center gap-2">
              <Icon name="check" size={14} className="text-success" />
              <span>
                <strong>Sales & VAT Register:</strong> Standard 13% VAT, non-taxable, PAN numbers
                (CSV)
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" size={14} className="text-success" />
              <span>
                <strong>Payments & Refunds:</strong> Monotonic receipts, methods, bank settlements
                (CSV)
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" size={14} className="text-success" />
              <span>
                <strong>Expenses Register:</strong> Category breakdown &amp; bill photo links (CSV)
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" size={14} className="text-success" />
              <span>
                <strong>Crew Payouts &amp; TDS:</strong> Statutory tax withholding &amp; net payouts
                (CSV)
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Icon name="check" size={14} className="text-success" />
              <span>
                <strong>Monthly Financial Summary:</strong> Executive sign-off document (PDF)
              </span>
            </li>
          </ul>
        </div>

        {preview && (
          <div
            className="p-3 rounded border text-xs grid grid-cols-2 gap-2"
            style={{ background: 'var(--card)', borderColor: 'var(--accent)' }}
          >
            <div>
              <span className="text-muted block">Total Invoiced:</span>
              <span className="font-mono font-semibold">
                {formatMoney(preview.metrics.totalInvoiced)}
              </span>
            </div>
            <div>
              <span className="text-muted block">Output 13% VAT:</span>
              <span className="font-mono font-semibold">
                {formatMoney(preview.metrics.totalVat)}
              </span>
            </div>
            <div>
              <span className="text-muted block">Total Payments Received:</span>
              <span className="font-mono font-semibold">
                {formatMoney(preview.metrics.totalCollected)}
              </span>
            </div>
            <div>
              <span className="text-muted block">TDS Withheld:</span>
              <span className="font-mono font-semibold">
                {formatMoney(preview.metrics.totalTds)}
              </span>
            </div>
          </div>
        )}

        <div
          className="flex justify-end gap-2 pt-2 border-t"
          style={{ borderColor: 'var(--border)' }}
        >
          <Button variant="outline" onClick={onClose} disabled={generating}>
            Close
          </Button>
          <Button variant="primary" onClick={handleDownload} disabled={generating}>
            <Icon name="download" size={15} className="mr-1.5" />
            {generating ? 'Assembling ZIP Pack…' : 'Download Monthly Pack (.ZIP)'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
