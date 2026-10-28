import { useState, useEffect, useCallback } from 'react'
import { Button } from '../../../components/ui/Page'
import { Input } from '../../../components/ui'
import { useToast } from '../../../components/ui/Toast'
import { formatMoney, rupees, toRupees } from '../../../lib/money'
import { useCanViewMoney } from '../../../lib/moneyVisibility'
import { useAuth } from '../../../lib/auth'
import {
  fetchDeliveryZones,
  updateDeliveryZone,
  type DeliveryZone,
  type DeliveryZoneCode,
} from '../../../lib/queries/deliveryZones'

/**
 * Settings ▸ Operations ▸ Delivery zones table (T4-07, Rulings W48, W85, L6, O-15).
 * Allows Owner/Admin/Manager to configure Kathmandu delivery zone fees.
 * Law 6: Hides monetary figures from money-blind roles (Warehouse, Technician, Driver, Client).
 */
export function DeliveryZonesControl() {
  const { user } = useAuth()
  const canViewMoney = useCanViewMoney()
  const { showSuccessToast } = useToast()

  const [zones, setZones] = useState<DeliveryZone[]>([])
  const [loading, setLoading] = useState(true)
  const [editingCode, setEditingCode] = useState<DeliveryZoneCode | null>(null)
  const [editFeeRupees, setEditFeeRupees] = useState<string>('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canEdit = canViewMoney && (user?.role === 'Owner' || user?.role === 'Admin' || user?.role === 'Manager')

  const loadZones = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchDeliveryZones({ canViewMoney })
      setZones(data)
    } catch (err) {
      console.error('Failed to load delivery zones:', err)
    } finally {
      setLoading(false)
    }
  }, [canViewMoney])

  useEffect(() => {
    void loadZones()
    const handleUpdated = () => void loadZones()
    window.addEventListener('babin:delivery-zones-updated', handleUpdated)
    return () => window.removeEventListener('babin:delivery-zones-updated', handleUpdated)
  }, [loadZones])

  const startEdit = (zone: DeliveryZone) => {
    setEditingCode(zone.code)
    setEditFeeRupees(zone.feePaisa !== null ? String(toRupees(zone.feePaisa)) : '3500')
    setError(null)
  }

  const cancelEdit = () => {
    setEditingCode(null)
    setEditFeeRupees('')
    setError(null)
  }

  const handleSave = async (code: DeliveryZoneCode) => {
    const num = Number(editFeeRupees)
    if (!Number.isFinite(num) || num < 0) {
      setError('Fee must be a non-negative number')
      return
    }

    setSaving(true)
    setError(null)
    try {
      const feePaisa = rupees(num)
      await updateDeliveryZone(code, feePaisa)
      showSuccessToast('Delivery fee updated', `Updated fee for zone to Rs ${num.toLocaleString('en-IN')}`)
      setEditingCode(null)
      await loadZones()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update fee')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%' }}>
      {error && (
        <div style={{ color: 'var(--danger)', fontSize: 'var(--t-meta, 13px)', padding: '6px 0' }}>
          {error}
        </div>
      )}

      <div
        style={{
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius, 8px)',
          overflow: 'hidden',
          background: 'var(--surface)',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--t-meta, 13px)' }}>
          <thead>
            <tr style={{ background: 'var(--card2)', borderBottom: '1px solid var(--border)' }}>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Zone</th>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Coverage Area</th>
              <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'right' }}>
                {canViewMoney ? 'Standard Fee' : 'Fee'}
              </th>
              {canEdit && <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'center', width: 90 }}>Action</th>}
            </tr>
          </thead>
          <tbody>
            {loading && zones.length === 0 ? (
              <tr>
                <td colSpan={canEdit ? 4 : 3} style={{ padding: '16px', textAlign: 'center', color: 'var(--muted)' }}>
                  Loading delivery zones…
                </td>
              </tr>
            ) : (
              zones.map((zone) => {
                const isEditing = editingCode === zone.code
                return (
                  <tr
                    key={zone.code}
                    style={{
                      borderBottom: '1px solid var(--border)',
                      background: isEditing ? 'color-mix(in srgb, var(--primary) 4%, transparent)' : undefined,
                    }}
                  >
                    <td style={{ padding: '10px 14px', fontWeight: 600, color: 'var(--text)' }}>
                      {zone.name}
                    </td>
                    <td style={{ padding: '10px 14px', color: 'var(--text2)', fontSize: '12px' }}>
                      {zone.description}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {!canViewMoney ? (
                        <span style={{ color: 'var(--muted)', fontStyle: 'italic' }}>Hidden (Law 6)</span>
                      ) : zone.isCustomQuote ? (
                        <span style={{ color: 'var(--text2)', fontWeight: 500 }}>Quoted per trip</span>
                      ) : isEditing ? (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Rs</span>
                          <Input
                            type="number"
                            min={0}
                            value={editFeeRupees}
                            onChange={(e) => setEditFeeRupees(e.target.value)}
                            style={{ width: 85, height: 32, padding: '0 6px', textAlign: 'right' }}
                            autoFocus
                          />
                        </div>
                      ) : (
                        <strong className="font-mono tabular-nums" style={{ color: 'var(--text)' }}>
                          {zone.feePaisa !== null ? formatMoney(zone.feePaisa) : '—'}
                        </strong>
                      )}
                    </td>
                    {canEdit && (
                      <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                        {zone.isCustomQuote ? (
                          <span style={{ color: 'var(--muted)', fontSize: '11px' }}>Per booking</span>
                        ) : isEditing ? (
                          <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={saving}
                              onClick={() => void handleSave(zone.code)}
                              style={{ minHeight: 28, padding: '0 8px', fontSize: '11px' }}
                            >
                              Save
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={saving}
                              onClick={cancelEdit}
                              style={{ minHeight: 28, padding: '0 6px', fontSize: '11px' }}
                            >
                              ✕
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => startEdit(zone)}
                            style={{ minHeight: 28, padding: '0 8px', fontSize: '12px' }}
                          >
                            Edit
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: '11px', color: 'var(--muted)', lineHeight: 1.4 }}>
        Kathmandu valley zones (Inside Ring Road, Outside Ring Road, Far valley) apply standard delivery fees.
        Outside valley trips require custom quoting on each booking (Ruling W48, L6).
      </div>
    </div>
  )
}
