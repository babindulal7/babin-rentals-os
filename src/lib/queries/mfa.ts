import type { SystemRole } from '../../types/database'
import { supabase } from '../supabase'

const MONEY_ROLES: SystemRole[] = ['Owner', 'Admin', 'Manager', 'Coordinator', 'Accounts']

export interface StaffMfaState {
  userId: string
  name: string
  role: SystemRole
  factorId: string | null
  enrolledAt: string | null
  resetAt: string | null
}

export async function listStaffMfaState(): Promise<StaffMfaState[]> {
  const [{ data: staff, error: staffError }, { data: enrollments, error: enrollmentError }] = await Promise.all([
    supabase.from('users').select('id, full_name, primary_role').eq('is_active', true),
    supabase.from('mfa_enrollments' as never).select('user_id, factor_id, enrolled_at, reset_at'),
  ])
  if (staffError) throw staffError
  if (enrollmentError) throw enrollmentError

  type Enrollment = { user_id: string; factor_id: string; enrolled_at: string; reset_at: string | null }
  const byUser = new Map(((enrollments as Enrollment[] | null) ?? []).map((row) => [row.user_id, row]))
  return (staff ?? [])
    .filter((row) => MONEY_ROLES.includes(row.primary_role as SystemRole))
    .map((row) => {
      const enrollment = byUser.get(row.id)
      return {
        userId: row.id,
        name: row.full_name,
        role: row.primary_role as SystemRole,
        factorId: enrollment?.reset_at ? null : enrollment?.factor_id ?? null,
        enrolledAt: enrollment?.reset_at ? null : enrollment?.enrolled_at ?? null,
        resetAt: enrollment?.reset_at ?? null,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}
