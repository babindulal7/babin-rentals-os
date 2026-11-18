import { useEffect, useState } from 'react'
import { driverPaymentWarning, fetchDeliveryPaymentOutstanding } from '../../lib/deliveryPaymentFlag'

/*
 * RULING 2026-11-09 (R-9.8): the payment-outstanding warning reaches the driver with
 * NO amount shown. The flag is a boolean from the database (migration 0245).
 * A read failure is stated, never shown as "nothing owed".
 */

type FlagState = 'loading' | 'outstanding' | 'clear' | 'unavailable'

export function DriverPaymentWarning({ jobId }: { jobId: string }) {
  const [state, setState] = useState<FlagState>('loading')

  useEffect(() => {
    let cancelled = false
    setState('loading')
    fetchDeliveryPaymentOutstanding(jobId)
      .then((outstanding) => {
        if (!cancelled) setState(outstanding ? 'outstanding' : 'clear')
      })
      .catch(() => {
        if (!cancelled) setState('unavailable')
      })
    return () => {
      cancelled = true
    }
  }, [jobId])

  if (state === 'loading' || state === 'clear') return null
  if (state === 'unavailable') {
    return (
      <div role="status" style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>
        Payment status could not be read. Check with the office before you hand over.
      </div>
    )
  }
  const text = driverPaymentWarning(true)
  return (
    <div role="status" style={{ fontSize: 12, fontWeight: 600, color: 'var(--st-danger-fg)', marginTop: 4 }}>
      {text}
    </div>
  )
}
