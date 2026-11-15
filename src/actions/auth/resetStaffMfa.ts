import { newClientUuid, supabase } from '../../lib/supabase'

export async function resetStaffMfa(input: { userId: string; factorId: string }): Promise<void> {
  const { data, error } = await supabase.functions.invoke('reset-staff-mfa', {
    body: { ...input, clientUuid: newClientUuid() },
  })
  if (error) throw new Error(error.message || 'The authenticator could not be reset.')
  if (!data || data.factorAbsent !== true) throw new Error('The authenticator reset was not confirmed.')
}
