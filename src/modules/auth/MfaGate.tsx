import { useState } from 'react'
import { Button, Input } from '../../components/ui'
import { ErrorBanner } from '../../components/ui/StateViews'
import { useAuth } from '../../lib/auth'

export function MfaGate() {
  const { mfa, beginMfaEnrollment, confirmMfaEnrollment, verifyMfa, logout } = useAuth()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    const result = mfa.needsEnrollment
      ? await confirmMfaEnrollment(code)
      : await verifyMfa(code)
    setBusy(false)
    if (result.error) setError(result.error)
  }

  return (
    <main style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--app)' }}>
      <section aria-labelledby="mfa-title" style={{ width: 'min(100%, 440px)', padding: 28, borderRadius: 16, background: 'var(--card)', border: '1px solid var(--border)' }}>
        <h1 id="mfa-title" style={{ marginTop: 0 }}>Two-step sign-in required</h1>
        {mfa.needsEnrollment && !mfa.qrCode ? (
          <>
            <p>Set up an authenticator app before viewing money or continuing.</p>
            <Button type="button" variant="primary" onClick={() => void beginMfaEnrollment()} disabled={busy}>Set up two-step sign-in</Button>
          </>
        ) : (
          <>
            {mfa.qrCode && <img src={mfa.qrCode} alt="QR code for Babin Rentals two-step sign-in" style={{ display: 'block', width: 220, height: 220, margin: '16px auto' }} />}
            {mfa.secret && <p><strong>Can’t scan?</strong> Enter this setup key manually: <code>{mfa.secret}</code></p>}
            <p>Enter the six-digit code from your authenticator app.</p>
            <label htmlFor="mfa-code">Authenticator code</label>
            <Input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
            {error && <ErrorBanner title="Two-step sign-in could not continue" message={error} />}
            <Button type="button" variant="primary" onClick={() => void submit()} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : mfa.qrCode ? 'Finish setup' : 'Continue'}</Button>
          </>
        )}
        <button type="button" onClick={logout} style={{ display: 'block', marginTop: 18, minHeight: 44 }}>Sign out</button>
      </section>
    </main>
  )
}
