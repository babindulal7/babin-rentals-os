import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from '../../../components/ui/Modal'
import { Button } from '../../../components/ui/Page'
import { Input } from '../../../components/ui/Input'
import { ErrorBanner, LoadingSkeleton } from '../../../components/ui/StateViews'
import { useToast } from '../../../components/ui/Toast'
import { newClientUuid } from '../../../lib/supabase'
import { formatAdDateTime } from '../../../lib/bs'
import { fetchStaffProfile, saveStaffProfile } from '../../../lib/queries/staffProfile'
import type { StaffProfile, StaffProfileResult } from '../../../lib/queries/staffProfile'

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const control = {
  minHeight: 40,
  padding: '0 10px',
  borderRadius: 'var(--r-btn)',
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--text)',
  fontFamily: 'inherit',
  width: '100%',
} as const

interface Props {
  userId: string
  /** Active staff who can be a reporting manager. */
  managers: { id: string; name: string }[]
  onClose: () => void
  onSaved: () => void
}

/** Owner edit of one staff profile, with its change history. The role is changed in the directory. */
export function StaffProfileModal({ userId, managers, onClose, onSaved }: Props) {
  const { showSuccessToast } = useToast()
  const [result, setResult] = useState<StaffProfileResult | null>(null)
  const [form, setForm] = useState<StaffProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // One key per opened form, so a repeated save is recognised (Law 8).
  const clientUuid = useRef(newClientUuid())

  const load = useCallback(async () => {
    setResult(null)
    const next = await fetchStaffProfile(userId)
    setResult(next)
    if (next.kind === 'ok') setForm(next.profile)
  }, [userId])

  useEffect(() => {
    void load()
  }, [load])

  const set = <K extends keyof StaffProfile>(key: K, value: StaffProfile[K]) => {
    clientUuid.current = newClientUuid()
    setForm((f) => (f ? { ...f, [key]: value } : f))
  }

  const toggleHoliday = (day: number) => {
    if (!form) return
    const off = form.weeklyHolidays.includes(day)
    set('weeklyHolidays', off ? form.weeklyHolidays.filter((d) => d !== day) : [...form.weeklyHolidays, day].sort())
    // A holiday cannot also carry hours.
    if (!off) set('workingSchedule', { ...form.workingSchedule, [DAYS[day]!]: null })
  }

  const setHours = (day: string, part: 'start' | 'end', value: string) => {
    if (!form) return
    const current = form.workingSchedule[day] ?? { start: '', end: '' }
    const next = { ...current, [part]: value }
    set('workingSchedule', { ...form.workingSchedule, [day]: next.start || next.end ? next : null })
  }

  const save = async () => {
    if (!form) return
    setSaving(true)
    setError(null)
    const { error: refused } = await saveStaffProfile({ ...form, clientUuid: clientUuid.current })
    setSaving(false)
    if (refused) {
      setError(refused)
      return
    }
    showSuccessToast('Profile saved', `${form.fullName}'s profile is updated and recorded in the audit trail.`)
    onSaved()
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Staff profile"
      size="lg"
      footer={
        <div style={{ display: 'flex', gap: 'var(--sp-sm)', justifyContent: 'flex-end', width: '100%' }}>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={!form || saving}>{saving ? 'Saving…' : 'Save profile'}</Button>
        </div>
      }
    >
      {result === null ? (
        <LoadingSkeleton />
      ) : result.kind === 'error' || !form ? (
        <ErrorBanner message={result.kind === 'error' ? result.message : 'The profile could not be loaded.'} onRetry={() => void load()} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-md)' }}>
          {error && <ErrorBanner title="Not saved" message={error} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--sp-sm)' }}>
            <Input label="Full name" value={form.fullName} onChange={(e) => set('fullName', e.target.value)} />
            <Input label="Mobile" type="tel" value={form.mobile} onChange={(e) => set('mobile', e.target.value)} />
            <Input label="Employee code" value={form.employeeCode} onChange={(e) => set('employeeCode', e.target.value)} />
            <Input label="Job title" value={form.jobTitle} onChange={(e) => set('jobTitle', e.target.value)} />
            <Input label="Department" value={form.department} onChange={(e) => set('department', e.target.value)} />
            <label style={{ fontSize: 'var(--t-meta)' }}>
              Branch
              <select style={control} value={form.branchId} onChange={(e) => set('branchId', e.target.value)}>
                {result.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 'var(--t-meta)' }}>
              Reports to
              <select style={control} value={form.reportingManagerId ?? ''} onChange={(e) => set('reportingManagerId', e.target.value || null)}>
                <option value="">Nobody</option>
                {managers.filter((m) => m.id !== userId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          </div>

          <div style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
            Permissions follow the role: {form.role}. Change the role or the account status in the directory.
          </div>

          <fieldset style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-btn)', padding: 'var(--sp-sm)' }}>
            <legend style={{ fontSize: 'var(--t-meta)' }}>Week</legend>
            {DAYS.map((day, i) => {
              const off = form.weeklyHolidays.includes(i)
              return (
                <div key={day} style={{ display: 'flex', gap: 'var(--sp-sm)', alignItems: 'center', flexWrap: 'wrap', minHeight: 40 }}>
                  <span style={{ width: 90 }}>{DAY_NAMES[i]}</span>
                  <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    <input type="checkbox" checked={off} onChange={() => toggleHoliday(i)} /> Holiday
                  </label>
                  {!off && (['start', 'end'] as const).map((part) => (
                    <input
                      key={part}
                      type="time"
                      aria-label={`${DAY_NAMES[i]} ${part}`}
                      value={form.workingSchedule[day]?.[part] ?? ''}
                      onChange={(e) => setHours(day, part, e.target.value)}
                      style={{ ...control, width: 120 }}
                    />
                  ))}
                </div>
              )
            })}
          </fieldset>

          <div>
            <div style={{ fontSize: 'var(--t-meta)', fontWeight: 600 }}>Change history</div>
            {result.history.length === 0 ? (
              <div style={{ color: 'var(--muted)', fontSize: 'var(--t-meta)' }}>No changes recorded yet.</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--t-meta)' }}>
                {result.history.map((h) => <li key={h.id}>{formatAdDateTime(h.at)}: {h.summary}</li>)}
              </ul>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
