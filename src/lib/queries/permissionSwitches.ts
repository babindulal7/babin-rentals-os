import { supabase } from '../supabase'
import type { SwitchRow, SwitchableAction } from '../permissionSwitches'
import type { SystemRole } from '../../types/database'

export async function fetchPermissionSwitches(): Promise<SwitchRow[]> {
  const { data, error } = await supabase
    .from('permission_switches')
    .select('action_key, target_role, target_user_id, is_off')
  if (error) throw new Error(error.message)
  return ((data ?? []) as Array<{ action_key: string; target_role: string | null; target_user_id: string | null; is_off: boolean }>)
    .map(r => ({
      action: r.action_key as SwitchableAction,
      role: r.target_role as SystemRole | null,
      userId: r.target_user_id,
      off: r.is_off,
    }))
}
