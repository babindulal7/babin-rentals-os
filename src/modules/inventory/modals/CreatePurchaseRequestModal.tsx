import { useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Page'
import { rupees, formatMoney } from '../../../lib/money'
import type { Paisa } from '../../../lib/money'
import { getBusinessToday, toBs, formatBs } from '../../../lib/bs'
import { DomainEvents, EVENT_TYPES } from '../../../events/eventBus'
import { useAuth } from '../../../lib/auth'
import { useCanViewMoney } from '../../../lib/moneyVisibility'
import type { PRPriority, PurchaseRequest } from '../../../lib/queries/purchaseRequests'

/**
 * RULING 2026-12-20: O-71 (a) — the floor (Warehouse, Technician) drafts a purchase request without a cost; a money role fills it in later.
 *
 * This modal does not persist a draft. It emits PURCHASE_REQUEST_UPDATED, and the list keeps the
 * record in memory; no action in src writes purchase_requests yet. The refusal sentence matches the
 * one migration 0327 raises for that write (`gate.purchase.cost_not_for_floor`), so the screen and the
 * database say the same thing once a create action exists. `purchase_requests.estimated_unit_cost` and
 * `total_estimated_cost` are NOT NULL DEFAULT 0 (0004), and 0327 accepts an insert that leaves either at 0.
 * A floor draft therefore carries zero in both cost fields. `PurchaseRequest` requires the keys, and the
 * list it is prepended to hides money columns for a money-blind session.
 */
const FLOOR_COST_REFUSAL =
  'Your role may not see money, so it may not enter a purchase cost estimate. Leave the cost out and ask Owner, Admin, Manager, Coordinator or Accounts to price the request.'

export function resolveDraftCost(
  canSeeMoney: boolean,
  unitCostRupees: number,
  quantity: number,
): { unitCost: Paisa; totalCost: Paisa } {
  if (!canSeeMoney) {
    if (unitCostRupees !== 0) throw new Error(FLOOR_COST_REFUSAL)
    return { unitCost: rupees(0), totalCost: rupees(0) }
  }
  return { unitCost: rupees(unitCostRupees), totalCost: rupees(quantity * unitCostRupees) }
}

export interface CreatePurchaseRequestModalProps {
  isOpen: boolean
  onClose: () => void
  onSuccess: (pr: PurchaseRequest) => void
}

export function CreatePurchaseRequestModal({
  isOpen,
  onClose,
  onSuccess,
}: CreatePurchaseRequestModalProps) {
  const { user } = useAuth()
  // RULING 2026-12-20: O-71 (a) — same capability the purchase-request list uses (Law 6, lib/rbac canViewMoney).
  const canSeeMoney = useCanViewMoney()
  const [equipmentTitle, setEquipmentTitle] = useState('')
  const [category, setCategory] = useState('Camera Body')
  const [quantity, setQuantity] = useState<number>(1)
  const [unitCostRupees, setUnitCostRupees] = useState<number>(0)
  const [priority, setPriority] = useState<PRPriority>('Medium')
  const [turnaways, setTurnaways] = useState<number>(0)
  const [justification, setJustification] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const totalCostRs = quantity * unitCostRupees
  // RULING 2026-12-19 (R-1219.10, O-71): the floor drafts without a cost. A role that may not see money sees no
  // cost field and sends 0 (the column default); a money role enters the estimate.
  const canSeeMoney = Boolean(user && canViewMoney(user.role))

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!equipmentTitle.trim()) {
      setError('Please provide an equipment model or title.')
      return
    }
    if (justification.trim().length < 5) {
      setError('Please document the business justification / utilization need for this purchase.')
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      // RULING 2026-12-20: O-71 (a) — a cost reaching a floor session is refused here, as 0327 refuses it in the database.
      const draftCost = resolveDraftCost(canSeeMoney, unitCostRupees, quantity)
      const prNo = `PR-2026-${Math.floor(1000 + Math.random() * 9000)}`
      const payload: PurchaseRequest = {
        id: prNo,
        prNo,
        fleetItemId: `EQ-${Math.floor(100 + Math.random() * 900)}`,
        fleetItemName: equipmentTitle.trim(),
        category,
        requestedQty: Math.max(1, quantity),
        reason: 'Demand exceeded',
        estimatedUnitCost: draftCost.unitCost,
        totalEstimatedCost: draftCost.totalCost,
        totalSubRentPaid: 0 as Paisa,
        refusedCount: turnaways,
        subRentCount: 0,
        priorityScore: priority === 'High' ? 85 : priority === 'Medium' ? 60 : 40,
        priority,
        status: 'Draft',
        requestedBy: user?.name ?? 'Warehouse Lead',
        dateCreatedAD: getBusinessToday().toISOString().slice(0, 10),
        dateCreatedBS: (() => {
          const bs = toBs(getBusinessToday())
          return bs ? formatBs(bs) : ''
        })(),
        notes: justification.trim(),
        refusedBookings: [],
        subRentals: [],
      }

      await DomainEvents.emit(EVENT_TYPES.PURCHASE_REQUEST_UPDATED, payload)
      onSuccess(payload)
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create purchase request')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Equipment Purchase Request"
      subtitle="Draft a capital expenditure request backed by rental turnaways and sub-rental evidence."
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => handleSubmit()} disabled={submitting}>
            {submitting ? 'Submitting PR…' : 'Submit Purchase Request'}
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: 'var(--r-btn)',
              background: 'var(--st-danger-bg)',
              color: 'var(--st-danger-fg)',
              fontSize: 'var(--t-meta)',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--sp-md)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
              Equipment Name / Model <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Sony FE 70-200mm f/2.8 GM OSS II"
              value={equipmentTitle}
              onChange={(e) => setEquipmentTitle(e.target.value)}
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 'var(--r-btn)',
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 'var(--t-meta)',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 'var(--r-btn)',
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 'var(--t-meta)',
              }}
            >
              <option value="Camera Body">Camera Body</option>
              <option value="Cinema Lens">Cinema Lens</option>
              <option value="Lighting">Lighting / Grip</option>
              <option value="Audio">Audio / Wireless</option>
              <option value="Stabilization">Gimbal / Stabilization</option>
              <option value="Power">Power / Battery Batch</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: canSeeMoney ? '1fr 1fr 1fr' : '1fr 1fr', gap: 'var(--sp-md)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
              Quantity <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 'var(--r-btn)',
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 'var(--t-meta)',
              }}
            />
          </div>

          {/* RULING 2026-12-20: O-71 (a) — a money-blind session drafts without a cost; the input is absent, not disabled. */}
          {canSeeMoney && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
                Unit Est. Cost (Rs)
              </label>
              <input
                type="number"
                min={0}
                value={unitCostRupees === 0 ? '' : unitCostRupees}
                placeholder="0"
                onChange={(e) => setUnitCostRupees(Math.max(0, Number(e.target.value) || 0))}
                style={{
                  height: 36,
                  padding: '0 12px',
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--border)',
                  background: 'var(--card)',
                  color: 'var(--text)',
                  fontSize: 'var(--t-meta)',
                }}
              />
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
              Priority
            </label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as PRPriority)}
              style={{
                height: 36,
                padding: '0 12px',
                borderRadius: 'var(--r-btn)',
                border: '1px solid var(--border)',
                background: 'var(--card)',
                color: 'var(--text)',
                fontSize: 'var(--t-meta)',
              }}
            >
              <option value="Low">Low — Fleet expansion</option>
              <option value="Medium">Medium — High demand</option>
              <option value="High">High — Frequent turnaways</option>
            </select>
          </div>
        </div>

        {/* RULING 2026-12-20: O-71 (a) — the outlay is money; a money-blind session does not see it. */}
        {canSeeMoney && (
          <div style={{ padding: '8px 12px', borderRadius: 'var(--r-btn)', background: 'var(--card2)', border: '1px solid var(--border)', fontSize: 'var(--t-meta)' }}>
            <strong>Total Estimated Outlay:</strong> {formatMoney(rupees(totalCostRs))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
            Turnaway Count in Last 30 Days
          </label>
          <input
            type="number"
            min={0}
            value={turnaways === 0 ? '' : turnaways}
            placeholder="0"
            onChange={(e) => setTurnaways(Math.max(0, Number(e.target.value) || 0))}
            style={{
              height: 36,
              padding: '0 12px',
              borderRadius: 'var(--r-btn)',
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--text)',
              fontSize: 'var(--t-meta)',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={{ fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>
            Business Justification &amp; ROI Case <span style={{ color: 'var(--danger)' }}>*</span>
          </label>
          <textarea
            rows={3}
            placeholder="Explain why acquiring this asset delivers immediate return (e.g. Eliminates external vendor rental cost and satisfies peak wedding season demand)…"
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
            style={{
              padding: '8px 12px',
              borderRadius: 'var(--r-btn)',
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--text)',
              fontSize: 'var(--t-meta)',
              resize: 'vertical',
            }}
          />
        </div>
      </form>
    </Modal>
  )
}
