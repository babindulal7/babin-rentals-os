/**
 * Staff profile reads and the one write (0336). Nothing here writes `users` directly:
 * `set_staff_profile` is Owner-only and records the audit row in the same transaction.
 */
import { supabase, IS_MOCK } from '../supabase'
import type { Json } from '../../types/database'

export interface WorkingDay { start: string; end: string }
export type WorkingSchedule = Partial<Record<string, WorkingDay | null>>

export interface StaffProfile {
  userId: string
  fullName: string
  mobile: string
  employeeCode: string
  department: string
  role: string
  branchId: string
  jobTitle: string
  reportingManagerId: string | null
  weeklyHolidays: number[]
  workingSchedule: WorkingSchedule
}

export interface StaffChange { id: string; at: string; summary: string }

export type StaffProfileResult =
  | { kind: 'ok'; profile: StaffProfile; branches: { id: string; name: string }[]; history: StaffChange[] }
  | { kind: 'error'; message: string }

const MOCK_REFUSAL = 'Staff profiles need the live Supabase project (VITE_DATA_SOURCE=mock).'

export async function fetchStaffProfile(userId: string): Promise<StaffProfileResult> {
  if (IS_MOCK) return { kind: 'error', message: MOCK_REFUSAL }
  try {
    const [profile, branches, history] = await Promise.all([
      supabase.from('staff_profile_v').select('*').eq('user_id', userId).single(),
      supabase.from('branches').select('id, name').order('name'),
      supabase.from('audit_events').select('id, created_at, reason')
        .in('table_name', ['users', 'staff_profiles']).eq('record_id', userId)
        .order('created_at', { ascending: false }).limit(20),
    ])
    const failed = profile.error ?? branches.error ?? history.error
    if (failed || !profile.data) return { kind: 'error', message: failed?.message ?? 'No staff row for that person.' }
    const p = profile.data
    return {
      kind: 'ok',
      profile: {
        userId,
        fullName: p.full_name ?? '',
        mobile: p.mobile ?? '',
        employeeCode: p.employee_code ?? '',
        department: p.department ?? '',
        role: p.primary_role ?? '',
        branchId: p.branch_id ?? '',
        jobTitle: p.job_title ?? '',
        reportingManagerId: p.reporting_manager_id ?? null,
        weeklyHolidays: p.weekly_holidays ?? [],
        workingSchedule: (p.working_schedule ?? {}) as unknown as WorkingSchedule,
      },
      branches: branches.data ?? [],
      history: (history.data ?? []).map((h) => ({ id: h.id, at: h.created_at, summary: h.reason ?? 'Change recorded' })),
    }
  } catch (cause) {
    return { kind: 'error', message: cause instanceof Error ? cause.message : 'The profile could not be loaded.' }
  }
}

/** Mobile and job title by person, for the directory's search. Empty when it cannot be read. */
export async function fetchStaffContacts(): Promise<Record<string, { mobile: string; jobTitle: string }>> {
  if (IS_MOCK) return {}
  try {
    const { data } = await supabase.from('staff_profile_v').select('user_id, mobile, job_title')
    return Object.fromEntries((data ?? []).map((r) => [r.user_id, { mobile: r.mobile ?? '', jobTitle: r.job_title ?? '' }]))
  } catch {
    return {}
  }
}

export async function saveStaffProfile(
  input: StaffProfile & { clientUuid: string },
): Promise<{ error: string | null }> {
  if (IS_MOCK) return { error: MOCK_REFUSAL }
  try {
    const { error } = await supabase.rpc('set_staff_profile', {
      p_user_id: input.userId,
      p_client_uuid: input.clientUuid,
      p_full_name: input.fullName,
      p_mobile: input.mobile,
      p_employee_code: input.employeeCode,
      p_department: input.department,
      p_branch_id: input.branchId,
      p_job_title: input.jobTitle,
      p_reporting_manager_id: input.reportingManagerId,
      p_weekly_holidays: input.weeklyHolidays,
      p_working_schedule: input.workingSchedule as unknown as Json,
    })
    return { error: error ? error.message : null }
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : 'The profile could not be saved.' }
  }
}
