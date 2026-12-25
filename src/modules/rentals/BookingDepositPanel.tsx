import { useState } from 'react'
import { Button, SummaryRows } from '../../components/ui/Page'
import { useToast } from '../../components/ui/Toast'
import { formatMoney, type Paisa } from '../../lib/money'
import { canTakeDepositAt, depositStillDue, type BookingDeposit, type DepositMovementRow } from '../../lib/queries/deposits'
import { downloadDepositReceipt } from '../../lib/pdf/depositReceipt'
import { RecordDepositModal } from './modals/RecordDepositModal'

const MOVEMENT_WORDS = { Received: 'Received', Released: 'Returned to client', Applied: 'Used for charges' } as const

interface BookingDepositPanelProps {
  booking: { id: string; bookingNo: string; clientId: string; clientName: string; depositRequired: Paisa | null; stage: string; isCancelled: boolean }
  /** undefined while reading, null when the read failed. */
  deposit: BookingDeposit | null | undefined
  canRecord: boolean
  onRefresh: () => void
}

/** RULING 2026-12-23 (R-1223.2, O-107): the deposit on the booking page, with Record Deposit. Rendered only for money roles. */
export function BookingDepositPanel({ booking, deposit, canRecord, onRefresh }: BookingDepositPanelProps) {
  const { showSuccessToast } = useToast()
  const [open, setOpen] = useState(false)
  const [receiptError, setReceiptError] = useState<string | null>(null)

  // One form for one opening: a failed read behind it must not throw away the form and its retry key (Law 8).
  const due = deposit ? depositStillDue(booking.depositRequired, deposit, booking.stage) : (0 as Paisa)
  const receipt = (movement: DepositMovementRow) => {
    setReceiptError(null)
    downloadDepositReceipt(booking, movement).catch(() => setReceiptError(`The receipt ${movement.movementNo} could not be made. The deposit itself is saved. Press Receipt to try again.`))
  }

  if (!open && deposit === undefined) return <p role="status" style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>Reading the deposit…</p>
  if (!open && deposit === null) {
    return (
      <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--t-meta)', color: 'var(--danger-text)' }}>
        <span>Could not load the deposit</span>
        <Button variant="tertiary" size="sm" onClick={onRefresh}>Retry</Button>
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-sm)', marginTop: 'var(--sp-xs)' }}>
      {deposit && <SummaryRows
        rows={[
          { label: 'Deposit Held', value: formatMoney(deposit.held) },
          ...(due > 0 ? [{ label: 'Deposit Still Due', value: formatMoney(due) }] : []),
        ]}
      />}
      {deposit && deposit.movements.length > 0 && (
        <ul aria-label="Deposit movements" style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 'var(--t-meta)' }}>
          {deposit.movements.map((m) => (
            <li key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 'var(--tap)', borderTop: '1px solid var(--border)' }}>
              <span style={{ flex: 1, minWidth: 0, color: 'var(--text2)' }}>{MOVEMENT_WORDS[m.type]}{m.method ? ` · ${m.method}` : ''}</span>
              <span>{formatMoney(m.amount)}</span>
              {m.type !== 'Applied' && (
                <Button variant="tertiary" size="sm" aria-label={`Receipt ${m.movementNo}`} onClick={() => receipt(m)}>Receipt</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {receiptError && <p role="alert" style={{ margin: 0, fontSize: 'var(--t-meta)', color: 'var(--danger-text)' }}>{receiptError}</p>}
      {canRecord && due > 0 && canTakeDepositAt(booking.stage, booking.isCancelled) && (
        <div>
          <Button variant="secondary" size="sm" icon="cash" onClick={() => setOpen(true)}>Record Deposit</Button>
        </div>
      )}
      {open && (
        <RecordDepositModal
          bookingId={booking.id}
          bookingNo={booking.bookingNo}
          clientId={booking.clientId}
          duePaisa={due}
          // Read again on Cancel too: after a lost answer the deposit may already be stored.
          onClose={() => { setOpen(false); onRefresh() }}
          onRecorded={(r, method, reference) => {
            setOpen(false)
            showSuccessToast('Deposit recorded', `${formatMoney(r.amountPaisa)} for ${r.bookingNo}. Held: ${formatMoney(r.heldPaisa)}.`)
            receipt({ id: r.movementId, movementNo: r.movementNo, type: 'Received', amount: r.amountPaisa, method, reference, createdAt: r.createdAt })
            onRefresh()
          }}
        />
      )}
    </div>
  )
}
