// Provider adapter: explicit acceptance, no redirects, bounded request and
// an idempotency key independent of mutable email content. No automatic retry.
export type ProviderOutcome = {
  auditStatus: 'sent' | 'failed' | 'pending'
  status: 'sent' | 'failed' | 'uncertain'
  error: string | null
  providerId: string | null
}
export async function dispatchDigestEmail(
  apiKey: string, staffId: string, date: string, email: string, subject: string, html: string,
  transport: typeof fetch = fetch,
): Promise<ProviderOutcome> {
  const uncertain = (error: string): ProviderOutcome => ({auditStatus:'pending',status:'uncertain',error,providerId:null})
  try {
    const res = await transport('https://api.resend.com/emails', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
      headers:{
        'Content-Type':'application/json',
        Authorization:'Bearer '+apiKey,
        'Idempotency-Key':'morning-digest/'+date+'/'+staffId,
      },
      body:JSON.stringify({from:'Babin Rentals <no-reply@babinrentals.com>',to:[email],subject,html}),
    })
    if (!res.ok) {
      const error = 'Email provider returned HTTP '+res.status
      if (res.status >= 500 || [408,409].includes(res.status)) return uncertain(error)
      return {auditStatus:'failed',status:'failed',error,providerId:null}
    }
    const data: unknown = await res.json().catch(()=>null)
    const id = data && typeof data === 'object' && 'id' in data ? data.id : null
    if(typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return uncertain('Email provider acceptance receipt unavailable')
    return {auditStatus:'sent',status:'sent',error:null,providerId:id}
  } catch {
    return uncertain('Email provider request outcome unknown')
  }
}
