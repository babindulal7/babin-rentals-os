import { useEffect, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Page'
import { Input } from '../../../components/ui/Input'
import { Select } from '../../../components/ui/Select'
import { ChoiceCards } from '../../../components/ui/ChoiceCards'
import { useAuth } from '../../../lib/auth'
import { generateClientUuid } from '../../../lib/dataAccess'
import { formatMoney, rupees, toRupees, type Paisa } from '../../../lib/money'
import { listBankAccounts, type BankAccountRow } from '../../../lib/queries/bankAccounts'
import { lastPaymentMethodForClient, PAYMENT_METHOD_LABELS, type PaymentMethodLabel } from '../../../lib/queries/finance'
import { recordDeposit, type RecordDepositResult } from '../../../actions/finance/recordDeposit'

interface RecordDepositModalProps {
  bookingId: string
  bookingNo: string
  clientId: string
  duePaisa: Paisa
  onClose: () => void
  onRecorded: (result: RecordDepositResult, method: PaymentMethodLabel, reference: string | null) => void
}

/** Mounted only while open, so each opening is one deposit with one key (Law 8). */
export function RecordDepositModal({ bookingId, bookingNo, clientId, duePaisa: dueNow, onClose, onRecorded }: RecordDepositModalProps) {
  const { user } = useAuth()
  // Kept as it was on opening: after a lost answer the page may already count this deposit, and the same request must go again.
  const [duePaisa] = useState(dueNow)
  const [clientUuid] = useState(() => generateClientUuid())
  const [amount, setAmount] = useState(() => String(toRupees(duePaisa)))
  const [method, setMethod] = useState<PaymentMethodLabel | null>(null)
  const [accounts, setAccounts] = useState<BankAccountRow[]>([])
  const [accountId, setAccountId] = useState('')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    // Both are conveniences: without them the method is one tap and the account stays unrecorded.
    lastPaymentMethodForClient(clientId).then((last) => { if (active) setMethod((now) => now ?? last) }, () => {})
    listBankAccounts().then((rows) => { if (active) setAccounts(rows) }, () => {})
    return () => { active = false }
  }, [clientId])

  const paisa = rupees(Number(amount))
  const submit = async () => {
    if (saving) return
    if (amount.trim() === '' || !Number.isFinite(paisa) || paisa <= 0) return setError('Enter the deposit amount in rupees. It must be above 0.')
    if (paisa > duePaisa) return setError(`Only ${formatMoney(duePaisa)} of the deposit is still due.`)
    if (!method) return setError('Choose how the deposit was paid.')
    if (!user) return setError('Sign in again to record a deposit.')
    setSaving(true)
    setError(null)
    try {
      const cash = method === 'Cash'
      const result = await recordDeposit(
        { bookingId, amountPaisa: paisa, method, clientUuid, bankAccountId: cash ? undefined : accountId, reference: cash ? undefined : reference },
        { userId: user.id, role: user.role },
      )
      onRecorded(result, method, cash ? null : reference.trim() || null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => { if (!saving) onClose() }}
      title="Record Deposit"
      subtitle={`${bookingNo} · ${formatMoney(duePaisa)} still due`}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={saving}>{saving ? 'Recording…' : 'Record Deposit'}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit() }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
        <Input label="Amount (Rs)" type="number" inputMode="decimal" min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <ChoiceCards<PaymentMethodLabel> legend="Paid by" name="deposit-method" options={PAYMENT_METHOD_LABELS.map((label) => ({ value: label, label }))} value={method} onChange={setMethod} required />
        {method && method !== 'Cash' && (
          <>
            <Select
              label="Into account (optional)"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              options={[{ value: '', label: 'No account recorded' }, ...accounts.map((a) => ({ value: a.id, label: `${a.bankName} · ${a.accountName}` }))]}
            />
            <Input label="Reference (optional)" value={reference} onChange={(e) => setReference(e.target.value)} />
          </>
        )}
        {error && <p role="alert" style={{ margin: 0, color: 'var(--danger-text)', fontSize: 'var(--t-meta)' }}>{error}</p>}
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: 'var(--t-meta)' }}>
          Refundable, and kept apart from the rental bill. A receipt downloads when it is saved.
        </p>
      </form>
    </Modal>
  )
}
