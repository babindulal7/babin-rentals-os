import { createAction } from '../core'
import { supabase } from '../../lib/supabase'
import { SWITCHABLE_ACTIONS, SWITCHABLE_ROLES, type SwitchableAction } from '../../lib/permissionSwitches'
import type { SystemRole } from '../../types/database'

interface Input {
  clientUuid: string
  action: SwitchableAction
  role: SystemRole | null
  userId: string | null
  off: boolean
}

/** R-1222.20: switch one action off (or back on) for one role or one person. */
export const setPermissionSwitch = createAction<Input, { off: boolean }>({
  name: 'setPermissionSwitch',
  permissions: ['permissions.switch'],
  implemented: true,
  validate(input) {
    if (!SWITCHABLE_ACTIONS.some(a => a.key === input.action)) throw new Error('Choose an action from the list.')
    if ((input.role === null) === (input.userId === null)) throw new Error('Choose one role or one person.')
    if (input.role && !SWITCHABLE_ROLES.includes(input.role)) throw new Error('That role cannot be switched.')
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.clientUuid)) {
      throw new Error('Reload the page before changing a switch.')
    }
  },
  async execute(input) {
    const { error } = await supabase.rpc('set_permission_switch', {
      p_payload: {
        client_uuid: input.clientUuid, action_key: input.action,
        target_role: input.role, target_user_id: input.userId, is_off: input.off,
      },
    })
    if (error) throw new Error(error.message)
    return { result: { off: input.off }, events: [] }
  },
})
