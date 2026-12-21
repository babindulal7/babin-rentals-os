import { useState } from 'react'
import Icon from '../../../components/ui/Icon'
import { Card } from '../../../components/ui/Page'
import { readManagerApprovalRouting } from '../../../lib/settingsStore'
import { saveSettings } from '../../../lib/settingsSync'
import type { ManagerApprovalRouting } from '../../../lib/rbac'
import { useAuth } from '../../../lib/auth'
import { canManageSettings } from '../../../lib/rbac'
import type { SystemRole } from '../../../types/database'

/**
 * **Manager-Level Approvals Routing Card (R-22.1 / R-22.8, O-33)**
 * 
 * Allows the business owner to decide who authorizes Manager-level decisions:
 * - 'owner_only' (default, R-22.8): routes the approval types strictly to the Owner.
 * - 'standard': decided by Manager, Admin, or Owner under the threshold rules.
 *
 * CFG-01 A032: the choice is the shared `managerApprovalsToOwner` setting that the
 * database enforces (0266), saved through `set_setting`. It used to be written to
 * this device only, under a different key, so the server never saw it.
 */
export function ManagerApprovalRoutingCard() {
  const { user } = useAuth()
  const role = (user?.role as SystemRole) || 'Warehouse'
  const isAuthorized = canManageSettings(role)

  const [routing, setRouting] = useState<ManagerApprovalRouting>(() => readManagerApprovalRouting())
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const handleSelect = async (mode: ManagerApprovalRouting) => {
    if (!isAuthorized || saving || mode === routing) return
    setSaving(true)
    setSaveError(null)
    setSavedFeedback(null)
    try {
      // The server decides; the screen shows the new mode only after it accepts.
      await saveSettings({ managerApprovalsToOwner: mode === 'owner_only' ? 'true' : 'false' })
      setRouting(mode)
      setSavedFeedback(mode === 'owner_only' ? 'Approvals routed strictly to Owner' : 'Standard Manager threshold restored')
      setTimeout(() => setSavedFeedback(null), 3000)
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the approval routing.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card
      title="Manager-Level Approvals Routing"
      action={
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-xs)' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: 'var(--t-th, 11px)',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 'var(--r-full, 9999px)',
              backgroundColor: routing === 'owner_only' ? 'var(--warning-surface, rgba(234, 179, 8, 0.15))' : 'var(--surface-sunken, rgba(0, 0, 0, 0.05))',
              color: routing === 'owner_only' ? 'var(--warning, #eab308)' : 'var(--muted, #64748b)',
              border: `1px solid ${routing === 'owner_only' ? 'var(--warning-border, rgba(234, 179, 8, 0.3))' : 'var(--border, #e2e8f0)'}`,
            }}
          >
            <Icon name={routing === 'owner_only' ? 'lock' : 'check'} size={12} fill />
            {routing === 'owner_only' ? 'Owner Only' : 'Standard Ladder'}
          </span>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md, 16px)' }}>
        <p style={{ margin: 0, fontSize: 'var(--t-body, 14px)', color: 'var(--text2, #64748b)', lineHeight: 1.5 }}>
          Determines authorization authority for management-level operational decisions (R-22.1 / R-22.8).
          In single-owner mode, all four approval categories route strictly to the Owner seat.
        </p>

        {/* Mode Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--sp-sm, 12px)' }}>
          {/* Standard Mode */}
          <button
            type="button"
            onClick={() => void handleSelect('standard')}
            disabled={!isAuthorized || saving}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 6,
              padding: '14px 16px',
              borderRadius: 'var(--r-md, 8px)',
              border: `2px solid ${routing === 'standard' ? 'var(--accent, #0f172a)' : 'var(--border, #e2e8f0)'}`,
              backgroundColor: routing === 'standard' ? 'var(--accent-subtle, rgba(15, 23, 42, 0.04))' : 'var(--card, #ffffff)',
              cursor: isAuthorized ? 'pointer' : 'not-allowed',
              textAlign: 'left',
              minHeight: 56,
              transition: 'all var(--dur-fast) ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  border: `2px solid ${routing === 'standard' ? 'var(--accent, #0f172a)' : 'var(--muted, #94a3b8)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {routing === 'standard' && (
                  <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--accent, #0f172a)' }} />
                )}
              </span>
              <span style={{ fontWeight: 700, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
                Standard Role Hierarchy
              </span>
            </div>
            <span style={{ fontSize: 'var(--t-fine, 12px)', color: 'var(--text2, #64748b)', paddingLeft: 24 }}>
              Active Manager, Admin, or Owner may approve within standard thresholds.
            </span>
          </button>

          {/* Owner Only Mode */}
          <button
            type="button"
            onClick={() => void handleSelect('owner_only')}
            disabled={!isAuthorized || saving}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 6,
              padding: '14px 16px',
              borderRadius: 'var(--r-md, 8px)',
              border: `2px solid ${routing === 'owner_only' ? 'var(--accent, #0f172a)' : 'var(--border, #e2e8f0)'}`,
              backgroundColor: routing === 'owner_only' ? 'var(--accent-subtle, rgba(15, 23, 42, 0.04))' : 'var(--card, #ffffff)',
              cursor: isAuthorized ? 'pointer' : 'not-allowed',
              textAlign: 'left',
              minHeight: 56,
              transition: 'all var(--dur-fast) ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
              <span
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  border: `2px solid ${routing === 'owner_only' ? 'var(--accent, #0f172a)' : 'var(--muted, #94a3b8)'}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {routing === 'owner_only' && (
                  <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: 'var(--accent, #0f172a)' }} />
                )}
              </span>
              <span style={{ fontWeight: 700, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
                Route All to Owner (R-22.1)
              </span>
            </div>
            <span style={{ fontSize: 'var(--t-fine, 12px)', color: 'var(--text2, #64748b)', paddingLeft: 24 }}>
              Manager-level decisions route strictly to the Owner. Single-owner launch mode.
            </span>
          </button>
        </div>

        {/* 4 Covered Approval Categories (R-22.8) */}
        <div style={{ borderTop: '1px solid var(--border, #e2e8f0)', paddingTop: 12 }}>
          <span style={{ display: 'block', fontSize: 'var(--t-th, 11px)', fontWeight: 700, color: 'var(--muted, #64748b)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
            Governed Approval Categories (R-22.8 / O-33)
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
              <Icon name="check" size={14} fill style={{ color: 'var(--success, #16a34a)' }} />
              <span>1. Damage findings &lt; Rs 25,000</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
              <Icon name="check" size={14} fill style={{ color: 'var(--success, #16a34a)' }} />
              <span>2. Late-fee waivers</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
              <Icon name="check" size={14} fill style={{ color: 'var(--success, #16a34a)' }} />
              <span>3. Extension clashes (T3-29)</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--t-meta, 13px)', color: 'var(--text, #0f172a)' }}>
              <Icon name="check" size={14} fill style={{ color: 'var(--success, #16a34a)' }} />
              <span>4. Approvals inbox (T5-10)</span>
            </div>
          </div>
        </div>

        {/* Errors inline (house rule); the success note stays below. */}
        {saveError && (
          <div role="alert" style={{ fontSize: 'var(--t-meta, 13px)', color: 'var(--danger, #dc2626)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="alert_circle" size={14} />
            <span>{saveError}</span>
          </div>
        )}

        {/* Feedback Alert */}
        {savedFeedback && (
          <div
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--r-sm, 6px)',
              backgroundColor: 'var(--success-surface, rgba(22, 163, 74, 0.1))',
              color: 'var(--success, #16a34a)',
              fontSize: 'var(--t-meta, 13px)',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Icon name="check" size={14} fill />
            <span>{savedFeedback}</span>
          </div>
        )}
      </div>
    </Card>
  )
}
