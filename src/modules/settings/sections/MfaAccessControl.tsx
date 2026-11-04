import { useEffect, useState } from 'react'
import { useAuth } from '../../../lib/auth'
import { supabase } from '../../../lib/supabase'

type Enrollment = { enrolled_at: string; reset_at: string | null }

export function MfaAccessControl() {
  const { user, mfa } = useAuth()
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    void supabase.from('mfa_enrollments' as never).select('enrolled_at, reset_at').eq('user_id', user.id).maybeSingle()
      .then(({ data, error: queryError }) => {
        if (cancelled) return
        if (queryError) setError(queryError.message)
        else setEnrollment((data as Enrollment | null) ?? null)
      })
    return () => { cancelled = true }
  }, [user])

  if (!user) return null
  const enrolled = Boolean(enrollment) && !enrollment?.reset_at
  return (
    <div role="status">
      <strong>{enrolled ? 'Two-step sign-in is set up' : 'Two-step sign-in is not set up'}</strong>
      <p>{enrolled ? `Enrolled ${new Date(enrollment?.enrolled_at ?? '').toLocaleDateString()}.` : 'Set up an authenticator app before this control is armed.'}</p>
      {mfa.required && <p>Two-step sign-in is currently required for this session.</p>}
      {error && <p role="alert">Could not check two-step sign-in status: {error}</p>}
    </div>
  )
}
