import { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from 'react'
import { supabase, IS_MOCK, newClientUuid, createStaffSwitchClient } from './supabase'
import { verifyStaffSwitchCandidate, type StaffSwitchPinResult } from './staffSwitch'
import { getSetting } from './settingsStore'
import { hydrateSharedSettings } from './settingsSync'
import { hydrateUserLanguage } from './languagePreferences'
import { useSharedGlossary } from './useSharedGlossary'
import { recordLogin, recordLogout } from './authAudit'
import { captureError } from './monitoring'
import { countUnsentOutboxWork, purgeDeviceReadCaches } from './devicePurge'
import { loadFailureReason } from './queries/useLoad'
import {
  type RosterEntry,
  type LimboState,
  getRoster,
  storeSession,
  getAndDecryptSession,
  removeSession,
  removeRosterEntry,
  clearAllSessions,
  clearRoster,
  touchRosterEntry,
  updateRosterLockout,
  updateRosterPinStatus,
  createRosterEntryFromUser,
  onTokenRefreshed,
} from './deviceSession'

export type { RosterEntry, LimboState }

// A tab interrupted after target refresh may still have A's persistent global
// session. Never rehydrate that session on reload without a fresh sign-in.
const STAFF_SWITCH_FENCE = 'babin.staff-switch.incomplete'
function hasUnfinishedStaffSwitch(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' &&
      sessionStorage.getItem(STAFF_SWITCH_FENCE) === '1'
  } catch {
    return true // unreadable device state: refuse a privileged auto-restore
  }
}
function beginStaffSwitchFence(): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return false
    sessionStorage.setItem(STAFF_SWITCH_FENCE, '1')
    return true
  } catch {
    return false
  }
}
function clearStaffSwitchFence(): void {
  try { sessionStorage.removeItem(STAFF_SWITCH_FENCE) } catch { /* remains fail-closed on reload */ }
}


/**
 * The session role IS the system role. They were separate unions until 8 Aug 2026,
 * which forced a lossy shim on every screen that needed a capability check.
 * `SystemRole` is now the business 8, so there is one vocabulary and no mapping.
 */
export type { SystemRole as Role } from '../types/database'
import type { SystemRole } from '../types/database'
type Role = SystemRole

export interface AuthUser {
  id: string
  name: string
  role: Role
  isSharedDevice: boolean
}

/**
 * The verdict from `verify_staff_pin` (migration 0066).
 *
 * `ok` is the ONLY field that may unlock anything, and it is true only when the
 * database compared a bcrypt hash and it matched. Every other shape — no
 * session, no PIN enrolled, locked out, deactivated staff row, malformed input,
 * or a network failure that never reached Postgres — resolves to `ok: false`.
 * There is deliberately no third state: a lock that cannot verify must stay
 * locked, and an `undefined` would eventually be read as falsy-but-fine by
 * somebody.
 */
export type PinRejection =
  | 'no_session'
  | 'no_pin'
  | 'locked'
  | 'inactive'
  | 'malformed'
  | 'incorrect'
  | 'unavailable'

export interface PinVerdict {
  ok: boolean
  // `| undefined` is spelled out on every optional field below because this
  // project runs `exactOptionalPropertyTypes: true` — "absent" and "present and
  // undefined" are different types, and the RPC mapper produces the latter.
  reason?: PinRejection | undefined
  attemptsRemaining?: number | undefined
  lockedUntil?: string | null | undefined
  /** Present only for `unavailable` — the underlying failure, for the screen to show verbatim. */
  message?: string | undefined
}

/** What `staff_pin_status` reports about the caller's own PIN. Never a hash. */
export interface PinStatus {
  hasPin: boolean
  setAt?: string | null | undefined
  lockedUntil?: string | null | undefined
  lastUsedAt?: string | null | undefined
  /**
   * Set when the status check itself FAILED — the reason, worded for an
   * operator. `hasPin` is still `false` in that case (the under-claim below
   * stands, and the lock trigger reads only `hasPin`), but the Settings row can
   * now say "could not check" instead of a bare "Not set" it does not know.
   */
  unavailable?: string | undefined
}

/** Result of a user-switch attempt (T1-15). */
export interface SwitchOutcome {
  success: boolean
  error?: string
  userId?: string
}

interface AuthContextType {
  user: AuthUser | null
  /**
   * True until the very first session lookup resolves. `Shell` must not bounce
   * to /login while this is true, or every page refresh flashes the login screen
   * before the restored session lands.
   */
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  /**
   * Send a password-reset link to `email`.
   *
   * ⚠ Read `requestPasswordReset`'s own comment before writing UI against this.
   * A `null` error does **not** mean an email was sent — Supabase answers the
   * same way for an address with no account, deliberately.
   */
  requestPasswordReset: (email: string) => Promise<{ error: string | null }>
  /** Set a new password for the session established by a recovery link. */
  updatePassword: (password: string) => Promise<{ error: string | null }>
  /**
   * True once Supabase has reported `PASSWORD_RECOVERY` for this tab — i.e. the
   * visitor arrived by clicking a reset link, and the session that now exists is
   * a recovery session rather than a normal sign-in.
   */
  isPasswordRecovery: boolean
  logout: () => void
  isLocked: boolean
  setLocked: (locked: boolean) => void
  /**
   * Draw the curtain now, without signing out.
   *
   * Refuses when this session has no PIN — locking someone behind a credential
   * they do not hold leaves them with "Sign out instead" as the only way
   * forward, which is a worse outcome than not locking. `hasPin` is exposed so
   * a caller can hide the control rather than offer one that declines.
   */
  lockNow: () => void
  /** Whether this session has a PIN enrolled, so a lock can actually be reopened. */
  hasPin: boolean
  /**
   * Enrol or rotate the current session's own PIN.
   *
   * There is no `userId` parameter and there is no admin variant here, because
   * `set_staff_pin` takes none — the subject is `auth_user_id()`. See 0066.
   */
  setStaffPin: (pin: string) => Promise<{ error: string | null }>
  /**
   * Check a PIN against the current session's enrolled one.
   *
   * ⚠ This does NOT sign anyone in and cannot. It re-admits a session that
   * already holds a JWT. A caller that treats a true verdict as authentication
   * is rebuilding `VITE_DEV_AUTH_BYPASS` — see the `signIn` comment below for
   * what that cost.
   */
  verifyStaffPin: (pin: string) => Promise<PinVerdict>
  /** Whether this session has a PIN, for the settings row. Never returns a hash. */
  staffPinStatus: () => Promise<PinStatus>
  /** Remove the current session's own PIN. */
  revokeOwnStaffPin: () => Promise<{ error: string | null }>
  /** Switch to another user on a shared device (T1-15). */
  switchUser: (targetUserId: string, pin: string) => Promise<SwitchOutcome>
  /** Current roster of users who have signed in on this device (T1-15). */
  roster: RosterEntry[]
  /** Current LIMBO state during a user switch (T1-15). */
  limboState: LimboState
  /** Remove current user (or specified user) from this device's roster and session store. */
  removeMeFromDevice: (targetUserId?: string) => Promise<void>
  /** Clear all roster entries and encrypted sessions from this device (Owner/Admin). */
  forgetThisDevice: () => Promise<void>
  /** Refresh the roster list from IndexedDB. */
  refreshRoster: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

/**
 * Real Supabase Auth, wired 11 Aug 2026 (replaced a hardcoded mock session that
 * made every visitor an Owner and made `Shell`'s existing `if (!user)` guard
 * unreachable).
 *
 * IDENTITY CONTRACT — `auth.users.id` IS `public.users.id`. Migration 0041's
 * PostgREST `db_pre_request` hook copies `auth.uid()` into the
 * `app.current_user_id` GUC that every RLS policy reads, so the role resolved
 * here and the role the database enforces are the same fact from the same row.
 * The UI gate is therefore a convenience, never the security boundary — Law 6
 * is enforced by RLS (PLAN.md §0).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  useSharedGlossary(user?.id ?? null, user?.role ?? 'Client')
  /* Latest signed-in id for `logout`, which has no dependency on render state (G6 Logout audit row). */
  const userIdRef = useRef<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [isLocked, setLocked] = useState(false)
  const [isPasswordRecovery, setPasswordRecovery] = useState(false)
  const [hasPin, setHasPin] = useState(false)

  /* ── T1-15: Roster & LIMBO (device-session switching) ─────────────────────── */
  const [roster, setRoster] = useState<RosterEntry[]>([])
  const [limboState, setLimboState] = useState<LimboState>('idle')
  const limboUserIdRef = useRef<string | null>(null)
  /* The leaving person's role for the Logout row, mirrored in the same render as `userIdRef`
     (G6 audit integrity — #575 recovery of archived #498). */
  const userRoleRef = useRef<Role | null>(null)
  const switchInProgressRef = useRef(false)
  const authGenerationRef = useRef(0)
  /** Someone is signed in on this device, but who they are could not be read yet (AUD-010). */
  const identityReadFailedRef = useRef(false)
  const passwordSignInInProgressRef = useRef(false)

  const refreshRoster = useCallback(async () => {
    try {
      const list = await getRoster()
      setRoster(list)
    } catch {
      // IndexedDB failure / fallback
    }
  }, [])

  /**
   * Resolve the staff row for a signed-in identity. The role must come from
   * `users.primary_role` — never from JWT metadata, which the client could
   * tamper with and which no RLS policy consults.
   */
  const loadProfile = useCallback(async (authId: string, fallbackEmail: string | undefined) => {
    const generation = authGenerationRef.current
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, primary_role')
      .eq('id', authId)
      .maybeSingle()

    // A pre-switch / pre-logout read must never restore its former role after
    // verification has begun, even if that HTTP response arrives very late.
    if (generation !== authGenerationRef.current || limboUserIdRef.current !== null) return

    /*
     * ⛔ THE READ FAILED. This is NOT the same fact as "there is no staff row",
     * and until 16 Aug 2026 this function treated them identically
     * (`if (error || !data)`), which silently demoted the signed-in Owner to
     * `Client`.
     *
     * Found by driving the app, not by reading it. `loadProfile` runs again on
     * every `onAuthStateChange` — including `TOKEN_REFRESHED`, roughly hourly.
     * When that re-read failed, the header changed from "Babin Dulal · Owner" to
     * "babindulal7@gmail.com · Client" mid-session and `/finance` began saying
     * *"Access restricted. Your role (Client) does not have access to this
     * module."* to the owner of the business. A page reload restored Owner,
     * which is what makes it so hard to report: it looks like a fluke.
     *
     * The demotion also explains the shape of the two `PROGRESS.md` incidents on
     * 12 Aug — "signed in, everything empty" — and migrations 0056/0059 were
     * both written chasing that symptom at the RLS layer. This is the same
     * symptom arriving from the client side.
     *
     * A failed read tells us NOTHING about who this session is, so it must not
     * answer the question. Keep whatever identity we had already resolved: the
     * role is a fact about the staff row, not about the health of one request,
     * and it cannot have changed because a fetch timed out. If nothing was
     * resolved yet, stay `null` — `Shell` sends an unresolved session to /login,
     * which is honest, rather than rendering a Client UI over an Owner account.
     */
    if (error) {
      captureError(error, { where: 'auth.reReadStaffRow', authId })
      identityReadFailedRef.current = true
      setUser((previous) => previous)
      return
    }
    identityReadFailedRef.current = false

    if (!data) {
      // Authenticated against Supabase but carrying no staff row — a real state
      // (an auth user created outside the staff table), and now genuinely
      // distinguishable from the branch above. Deliberately NOT defaulted to a
      // working role: an unknown identity gets `Client`, the portal-only role
      // every staff policy already excludes.
      setUser({
        id: authId,
        // Empty, NOT 'Unknown user'. See the note below.
        name: fallbackEmail ?? '',
        role: 'Client' as Role,
        isSharedDevice: false,
      })
      return
    }

    /*
     * `name` falls back to the EMPTY STRING, never to a placeholder.
     *
     * It was `?? 'Unknown user'`, and that is the most dangerous shape of this
     * defect because it is at the SOURCE: every screen downstream reads
     * `user.name` and stamps it as the actor on a record — a damage approval, a
     * late-fee waiver, a cleaning attribution, a CSV export's provenance row.
     * Those screens now guard by asking whether a name exists, and
     * `'Unknown user'` is a non-empty string, so it sails through every one of
     * them and lands in the record as though someone signed it.
     *
     * An empty string fails those guards, which is the point: a session whose
     * staff row carries no name and no email cannot attribute work, and the
     * screens refuse rather than writing a name nobody has. The identity is
     * still valid for reading — `id` and `role` are real and RLS answers to
     * them; it is only attribution that is withheld.
     *
     * RESOLVED 12 Aug 2026 — this was a `TODO(decision)` asking whether a staff
     * row may exist with no `full_name`. It may not: `users.full_name` is
     * **NOT NULL** on the live database (checked directly, alongside `email` and
     * `primary_role`, all three NOT NULL). So for a row that EXISTS, `full_name`
     * is always present and the `?? fallbackEmail ?? ''` chain never degrades.
     *
     * The empty string is kept anyway, and is not dead defence: the branch above
     * — an authenticated user carrying NO staff row at all — has no `full_name`
     * to read, and `fallbackEmail` is itself optional. That is the case the
     * empty string exists for, and it is a real state (an auth user created
     * outside the staff table).
     */
    setUser({
      id: data.id,
      name: data.full_name ?? fallbackEmail ?? '',
      role: data.primary_role as Role,
      isSharedDevice: false,
    })
    void createRosterEntryFromUser({
      id: data.id,
      name: data.full_name,
      email: fallbackEmail,
    }).then(() => void refreshRoster())
  }, [refreshRoster])

  useEffect(() => {
    let cancelled = false

    void refreshRoster()

    if (hasUnfinishedStaffSwitch()) {
      // Recovering from a crashed/closed tab during an unfinished switch:
      // a prior Owner token is not authority to reopen the business app.
      authGenerationRef.current += 1
      setUser(null)
      setLoading(false)
      void supabase.auth.signOut({ scope: 'local' }).then(({ error }) => {
        if (!error) clearStaffSwitchFence()
      }).catch(() => { /* keep fence on refusal */ })
    } else {
      const generation = authGenerationRef.current
      supabase.auth.getSession().then(({ data, error }) => {
      if (cancelled || hasUnfinishedStaffSwitch() || generation !== authGenerationRef.current) return
      if (error) identityReadFailedRef.current = true
      const session = data.session
      hydrateUserLanguage(session?.user.id ?? null, session?.user.user_metadata)
      if (!session) {
        setUser(null)
        setLoading(false)
        return
      }
      void loadProfile(session.user.id, session.user.email).finally(() => {
        if (!cancelled) setLoading(false)
      })
      })
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled || limboUserIdRef.current !== null) return
      if (hasUnfinishedStaffSwitch() && !passwordSignInInProgressRef.current) {
        // Crashed switch is not a signed-in actor, regardless of broadcast.
        setUser(null)
        setLoading(false)
        return
      }

      // Supabase broadcasts auth changes across tabs. A verified B session in
      // one tab must NOT silently promote another tab that is still Owner A.
      // Only an explicit password sign-in or this tab's verified PIN path may
      // authorize an identity change here. The other tab fails closed.
      if (session && userIdRef.current && session.user.id !== userIdRef.current &&
          !passwordSignInInProgressRef.current) {
        authGenerationRef.current += 1
        setUser(null)
        setLocked(true)
        void supabase.auth.signOut({ scope: 'local' })
        return
      }
      hydrateUserLanguage(session?.user.id ?? null, session?.user.user_metadata)

      /*
       * A recovery link is the ONLY way `PASSWORD_RECOVERY` fires. Supabase
       * establishes a real session when the link is followed, so without this
       * flag `/reset-password` cannot tell "arrived by clicking the emailed
       * link" from "already signed in and typed the URL". The first may set a
       * new password without knowing the old one; the second is a stranger at
       * an unattended desk. `setPasswordRecovery(false)` is deliberately NOT
       * called on other events — the flag is cleared by `updatePassword`
       * succeeding or by `logout`, so a token refresh mid-form does not eject
       * someone from the screen they are legitimately using.
       */
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (event === 'SIGNED_IN' && session) {
        recordLogin(session.user.id, session.user.last_sign_in_at)
        // T1-15: Store session (encrypted refresh token) and create roster entry
        if (session.refresh_token) {
          void storeSession(session.user.id, session.refresh_token)
          void createRosterEntryFromUser(session.user).then(() => {
            void refreshRoster()
          })
        }
      }

      if (event === 'TOKEN_REFRESHED' && session?.refresh_token) {
        // T1-15: Re-encrypt and store the new refresh token on rotation
        void onTokenRefreshed(session.user.id, session.refresh_token)
      }

      if (!session) {
        // A sign-out, here or in another tab, also ends any read still on its way for the person who left.
        if (event === 'SIGNED_OUT') {
          authGenerationRef.current += 1
          identityReadFailedRef.current = false
        }
        setUser(null)
        setLoading(false)
        return
      }
      void loadProfile(session.user.id, session.user.email).finally(() => {
        if (!cancelled) setLoading(false)
      })
    })

    /* AUD-010: opened without a connection, the session is still on this device but the staff row could not be read, so
       nobody is signed in (we never guess a role). Read it again when the connection returns instead of asking someone
       who is already signed in for their password. No session, a locked switch or a known user: nothing to do. */
    const retryProfile = () => {
      if (!identityReadFailedRef.current) return
      if (cancelled || userIdRef.current || limboUserIdRef.current !== null || hasUnfinishedStaffSwitch()) return
      const generation = authGenerationRef.current
      void supabase.auth.getSession().then(({ data }) => {
        const session = data.session
        if (cancelled || userIdRef.current || !session || hasUnfinishedStaffSwitch() || generation !== authGenerationRef.current) return
        void loadProfile(session.user.id, session.user.email)
      }).catch(() => { /* still offline: the next 'online' tries again */ })
    }
    window.addEventListener('online', retryProfile)

    return () => {
      cancelled = true
      window.removeEventListener('online', retryProfile)
      sub.subscription.unsubscribe()
    }
  }, [loadProfile, refreshRoster])

  /**
   * Supabase Auth, and nothing else.
   *
   * ⛔ There were two dev doors here — `VITE_DEV_AUTH_BYPASS` (Owner on page
   * load, no credentials) and a credential fallback (Owner for
   * `owner@babinrentals.com` / `babindulal7@gmail.com` with `123`). Both were
   * removed 12 Aug 2026. Do not reintroduce either.
   *
   * They set the React `user` without signing in to Supabase, so there was no
   * JWT: every query went out as `anon`, RLS denied it, and the app rendered a
   * header reading "Owner" over empty lists — HTTP 200, no error, correct-looking
   * empty states. That failure has no symptom, and it cost a full session: a
   * database holding 120 seeded bookings was twice diagnosed as an empty
   * database, and two migrations were written against the wrong cause before the
   * request logs settled it.
   *
   * Both doors carried a loud `console.warn` saying exactly this would happen.
   * It was not enough — which is the argument against any replacement.
   *
   * The convenience they bought is real but narrow: driving layout, gating and
   * refusal paths. Anything about data arriving needs a session RLS will answer,
   * and only this call produces one.
   */
  const signIn = useCallback(async (email: string, password: string) => {
    passwordSignInInProgressRef.current = true
    try {
      // UAT23-01 / UAT23-02: Live mode authenticates through the `auth-login-gate` Edge Function
      // so `check_login_lockout` and `record_login_attempt` run server-side with service_role.
      if (import.meta.env.VITE_DATA_SOURCE !== 'mock') {
        const { data: gateData, error: gateError } = await supabase.functions.invoke('auth-login-gate', {
          body: { email, password },
        })
        if (gateError) {
          return { error: gateError.message || 'Invalid login credentials' }
        }
        const payload = gateData as {
          access_token?: string
          refresh_token?: string
          error?: string
        } | null
        if (!payload || payload.error || !payload.access_token || !payload.refresh_token) {
          return { error: payload?.error ?? 'Invalid login credentials' }
        }
        const { error: sessionErr } = await supabase.auth.setSession({
          access_token: payload.access_token,
          refresh_token: payload.refresh_token,
        })
        if (!sessionErr) clearStaffSwitchFence()
        return { error: sessionErr ? sessionErr.message : null }
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (!error) clearStaffSwitchFence() // explicit password replaces an interrupted switch
      // onAuthStateChange populates `user`; only the failure path is reported here.
      return { error: error ? error.message : null }
    } finally {
      passwordSignInInProgressRef.current = false
    }
  }, [])

  /**
   * Email a password-reset link. Built 15 Aug 2026.
   *
   * ## ⚠ A `null` error here does NOT mean an email was sent
   *
   * `resetPasswordForEmail` answers identically for an address that has an
   * account and one that does not — that is deliberate on Supabase's side, and
   * it is the correct behaviour: an endpoint that distinguishes them is an
   * account-enumeration oracle, and the accounts in question are staff of a
   * business whose client list is commercially sensitive.
   *
   * The consequence for this app is specific and it is the whole reason this
   * comment is long: **the screen must not say "we sent you an email."** It
   * cannot know that. `ForgotPassword.tsx` says "if that address has an account"
   * instead, which is the true statement and costs the operator nothing. Writing
   * the confident sentence here would put a fresh entry in
   * `SUCCESS_FABRICATION_REGISTER_2026-08-12.md` — a screen reporting an
   * outcome it did not verify — three days after that register was closed.
   *
   * ## `redirectTo` is not enough on its own
   *
   * The link only returns to this app if the URL is in the project's **Auth →
   * URL Configuration → Redirect URLs** allow-list. It is not set from code and
   * no migration can set it; an unlisted URL silently falls back to the Site
   * URL, which sends the operator somewhere else entirely with a valid token in
   * the address bar. Add `http://localhost:3000/reset-password` for development
   * and the deployed origin for production.
   */
  const requestPasswordReset = useCallback(async (email: string) => {
    /*
     * The mock data source's auth stub implements getSession, signInWithPassword,
     * onAuthStateChange and signOut, and nothing else — reasonably, since it
     * accepts any password for three known addresses and so has no password to
     * reset. Calling straight through would be a TypeError in the console and a
     * spinner that never resolves on the screen. Refused by name instead.
     */
    if (typeof supabase.auth.resetPasswordForEmail !== 'function') {
      return {
        error:
          'Password reset needs the live Supabase project, and this build is running on the mock data ' +
          'source (VITE_DATA_SOURCE=mock). Mock sign-in accepts any password, so there is nothing to reset.',
      }
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    return { error: error ? error.message : null }
  }, [])

  /**
   * Set a new password on the session a recovery link established.
   *
   * Supabase requires a session for this call and the recovery link provides
   * one, which is why there is no "old password" field: possession of the link
   * sent to the address on the staff row IS the proof. It will also succeed for
   * an ordinary signed-in session, which is what makes `isPasswordRecovery`
   * necessary on the screen rather than here — this function's job is the write,
   * not deciding who may reach it.
   */
  const updatePassword = useCallback(async (password: string) => {
    // Same reason as `requestPasswordReset` — the mock stub has no `updateUser`.
    if (typeof supabase.auth.updateUser !== 'function') {
      return {
        error:
          'Setting a password needs the live Supabase project, and this build is running on the mock data ' +
          'source (VITE_DATA_SOURCE=mock).',
      }
    }

    const { error } = await supabase.auth.updateUser({ password })
    if (!error) setPasswordRecovery(false)
    return { error: error ? error.message : null }
  }, [])

  /*
   * ── the staff PIN (migration 0066) ────────────────────────────────────────
   *
   * Four thin bindings. Every rule that matters — the 6-digit shape, the weak-PIN
   * list, the 5-attempt ceiling, the 15-minute lockout, "one live PIN per person"
   * — lives in the database, not here. That is not tidiness: this file runs in the
   * browser, so anything it enforces is a suggestion. The RPCs are reachable with
   * a fetch and no numpad.
   *
   * The mock data source implements `rpc()` and answers unimplemented functions
   * with PostgREST error 42883, so calling straight through would technically
   * work and would surface `[mock] rpc("verify_staff_pin") is not implemented`.
   * That is honest but it reads as a bug. Refused by name instead, matching
   * `requestPasswordReset` above.
   */

  const setStaffPin = useCallback(async (pin: string) => {
    if (IS_MOCK) {
      return {
        error:
          'Setting a PIN needs the live Supabase project, and this build is running on the mock data ' +
          'source (VITE_DATA_SOURCE=mock). The mock store has no staff_auth_pins table to write to.',
      }
    }

    // Wrapped for the same reason `verifyStaffPin` is: a thrown fetch must
    // become a returned error, not a rejected promise. The Settings test suite
    // caught this shape as an unhandled rejection while every assertion still
    // passed — a partial auth mock left the RPC undefined and the failure
    // surfaced nowhere the screen could show it.
    try {
      const { error } = await supabase.rpc('set_staff_pin', { p_pin: pin })
      // The database raises with the operator-facing sentence already written
      // ("That PIN is six identical digits. Choose another."), so it is passed
      // through rather than restated — one wording, one place to change it.
      if (!error) {
        setHasPin(true)
        if (userIdRef.current) void updateRosterPinStatus(userIdRef.current, true).then(() => void refreshRoster())
      }
      return { error: error ? error.message : null }
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : 'The PIN could not be set.' }
    }
  }, [refreshRoster])

  const verifyStaffPin = useCallback(async (pin: string): Promise<PinVerdict> => {
    if (IS_MOCK) {
      return {
        ok: false,
        reason: 'unavailable',
        message:
          'PIN unlock needs the live Supabase project, and this build is running on the mock data ' +
          'source (VITE_DATA_SOURCE=mock). Sign in with your password.',
      }
    }

    /*
     * FAILS CLOSED, and the try/catch is the reason this is not a one-liner.
     *
     * A thrown fetch — offline tablet, dead Wi-Fi in the warehouse, Kong
     * restarting — must not escape to the caller as a rejected promise. The
     * lock overlay awaits this; an unhandled rejection there leaves the numpad
     * disabled with no message, which an operator reads as "the tablet froze"
     * and resolves by force-quitting into a still-live session on a shared
     * device. So every failure becomes an explicit `ok: false`.
     */
    try {
      const { data, error } = await supabase.rpc('verify_staff_pin', { p_pin: pin })

      if (error) {
        return { ok: false, reason: 'unavailable', message: error.message }
      }

      const verdict = (data ?? {}) as Record<string, unknown>

      // `ok` is read strictly. A truthy-but-not-true value (a string "false", a
      // 1, a null) is not a match, and this is the one comparison in the app
      // where being lenient would open a lock.
      return {
        ok: verdict['ok'] === true,
        reason: verdict['reason'] as PinVerdict['reason'],
        attemptsRemaining:
          typeof verdict['attempts_remaining'] === 'number'
            ? (verdict['attempts_remaining'] as number)
            : undefined,
        lockedUntil: (verdict['locked_until'] as string | null) ?? null,
      }
    } catch (cause) {
      return {
        ok: false,
        reason: 'unavailable',
        message: cause instanceof Error ? cause.message : 'The PIN could not be checked.',
      }
    }
  }, [])

  const staffPinStatus = useCallback(async (): Promise<PinStatus> => {
    if (IS_MOCK) return { hasPin: false }

    /*
     * `hasPin: false` on every failure, and that default is chosen rather than
     * convenient.
     *
     * This drives a settings row that offers either "Set a PIN" or
     * "Change / Remove". Defaulting the other way — assuming a PIN exists
     * because the check failed — would offer Remove for something that may not
     * be there and hide the only action that helps. Under-claiming is the safe
     * direction for a credential the caller cannot see.
     *
     * It does NOT gate the lock screen; `verifyStaffPin` answers that
     * separately, and it fails closed.
     */
    try {
      const { data, error } = await supabase.rpc('staff_pin_status')
      if (error) return { hasPin: false, unavailable: loadFailureReason(error.message) }
      if (!data) return { hasPin: false, unavailable: 'The PIN status check returned nothing.' }

      const status = data as Record<string, unknown>
      return {
        hasPin: status['has_pin'] === true,
        setAt: (status['set_at'] as string | null) ?? null,
        lockedUntil: (status['locked_until'] as string | null) ?? null,
        lastUsedAt: (status['last_used_at'] as string | null) ?? null,
      }
    } catch (cause) {
      return { hasPin: false, unavailable: loadFailureReason(cause) }
    }
  }, [])

  const revokeOwnStaffPin = useCallback(async () => {
    if (IS_MOCK) {
      return { error: 'Removing a PIN needs the live Supabase project (VITE_DATA_SOURCE=mock).' }
    }
    try {
      const { error } = await supabase.rpc('revoke_own_staff_pin')
      // Keeps `hasPin` — and therefore the idle branch between lock and
      // sign-out — correct without waiting for the next status read.
      if (!error) {
        setHasPin(false)
        if (userIdRef.current) void updateRosterPinStatus(userIdRef.current, false).then(() => void refreshRoster())
      }
      return { error: error ? error.message : null }
    } catch (cause) {
      return { error: cause instanceof Error ? cause.message : 'The PIN could not be removed.' }
    }
  }, [refreshRoster])

  /**
   * Kept synchronous-looking because existing call sites (`Header`,
   * `HandoverSheet`) call it and then navigate in the same tick. Clearing local
   * state immediately is the honest behaviour — the network sign-out that
   * follows cannot fail in a way that should keep the session on screen.
   */
  const logout = useCallback(() => {
    const leavingId = userIdRef.current
    const leavingRole = userRoleRef.current
    // Nothing still on its way for this person may sign them back in.
    authGenerationRef.current += 1
    identityReadFailedRef.current = false
    hydrateUserLanguage(null)
    setUser(null)
    setLocked(false)
    setPasswordRecovery(false)
    setHasPin(false)
    /* G6: the Logout row is written while the session is still valid, then the sign-out follows (bounded). */
    /* G6: the Logout row is written while the session is still valid, then the sign-out follows (bounded).
       The leaving role is passed, so the row is not held behind a staff-row read that could outlast the bound. */
    void recordLogout(leavingId, leavingRole).finally(() => void supabase.auth.signOut())
    /*
     * Law 6 — the identity is leaving the device, so its rows must leave with
     * it. Workbox keys its two PostgREST caches on URL alone, so without this an
     * Owner's cached booking bodies (deposit_paisa, total_paisa) are served by
     * NetworkFirst to the money-blind user who signs in next on the same
     * warehouse tablet, where RLS can no longer reach them. The outbox is
     * deliberately spared — see `devicePurge.ts`.
     *
     * Fire-and-forget for the same reason `signOut()` is: this function is
     * called and then navigated away from in the same tick, and a sign-out must
     * never be blocked by a cache API.
     */
    void purgeDeviceReadCaches()
  }, [])

  /**
   * Switch on shared devices: refresh and verify B through a separate,
   * non-persistent Supabase client. The shared client stays A until PIN,
   * identity, profile, cache and audit checks have ALL succeeded.
   *
   * The App unmounts its entire business workspace for any LIMBO state. Even a
   * late old profile response cannot reactivate A because of authGenerationRef.
   * An aborted attempt signs out locally and requires password sign-in; it
   * NEVER silently reopens the previous Owner session.
   */
  const switchUser = useCallback(
    async (targetUserId: string, pin: string): Promise<SwitchOutcome> => {
      if (switchInProgressRef.current || limboState !== 'idle') {
        return { success: false, error: 'Another staff switch is already in progress.' }
      }
      if (IS_MOCK) return { success: false, error: 'Staff PIN switching requires real server verification.' }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return { success: false, error: 'Offline. Sign in with your password when the connection returns.' }
      }
      if (!targetUserId || targetUserId === userIdRef.current) {
        return { success: false, error: 'Select another staff member to switch.' }
      }

      if (!beginStaffSwitchFence()) {
        return { success: false, error: 'This browser cannot securely remember a pending switch. Sign in with your password.' }
      }
      switchInProgressRef.current = true
      const previousUserId = userIdRef.current
      authGenerationRef.current += 1
      limboUserIdRef.current = targetUserId
      setLimboState('restoring')
      setUser(null)
      setLocked(true)
      setHasPin(false)

      let safeToExitLimbo = false
      try {
        const refreshToken = await getAndDecryptSession(targetUserId)
        if (!refreshToken) throw new Error('No stored staff session. Sign in with email and password.')

        const isolated = createStaffSwitchClient()
        setLimboState('verifying')
        const decision = await verifyStaffSwitchCandidate(targetUserId, pin, refreshToken, {
          refreshTarget: async (token) => {
            const { data, error } = await isolated.auth.refreshSession({ refresh_token: token })
            if (error) throw new Error('Stored staff session expired. Sign in with your password.')
            return { session: data.session, userId: data.user?.id ?? null }
          },
          saveRotatedToken: storeSession,
          verifyTargetPin: async (entered) => {
            const { data, error } = await isolated.rpc('verify_staff_pin', { p_pin: entered })
            if (error) throw new Error('Unable to verify PIN on the server. Sign in with your password.')
            return (data ?? {}) as StaffSwitchPinResult
          },
        })

        if (decision.status === 'denied') {
          if (decision.reason === 'locked' && decision.lockedUntil) {
            await updateRosterLockout(targetUserId, decision.lockedUntil)
          }
          throw new Error(decision.message)
        }

        const { data: staff, error: staffError } = await isolated
          .from('users')
          .select('id, full_name, primary_role, is_active')
          .eq('id', targetUserId)
          .maybeSingle()
        if (
          staffError || !staff || staff.id !== targetUserId ||
          staff.is_active !== true || !staff.full_name ||
          !staff.primary_role || staff.primary_role === 'Client'
        ) {
          throw new Error('Verified PIN but no active staff profile was available. Sign in with your password.')
        }

        // Count unsent work BEFORE purging anything (bug-review #2): the purge
        // also clears in-progress floor checklists, so refusing after it would
        // destroy work the refusal exists to protect.
        const unsent = await countUnsentOutboxWork()
        if (unsent !== 0) {
          throw new Error('Device has unsent work or unreadable caches. Finish the pending work and sign in again.')
        }

        // Workbox and Dexie reads may contain the former Owner's financial data.
        // Never adopt B while an old read cache or unsynced A write survives.
        const purge = await purgeDeviceReadCaches()
        if (purge.failures.length || purge.pendingLeft > 0) {
          throw new Error('Device has unsent work or unreadable caches. Finish the pending work and sign in again.')
        }

        // Verified server-side audit under B's isolated JWT, not the former A
        // session. Do not claim a successful switch if attribution was refused.
        const { error: auditError } = await isolated.from('audit_events').insert({
          client_uuid: newClientUuid(),
          event_class: 'session',
          category: 'Authentication',
          module: 'Authentication',
          action: 'Login',
          severity: 'Informational',
          status: 'Success',
          table_name: 'auth.sessions',
          record_id: targetUserId,
          actor_id: targetUserId,
          actor_role: staff.primary_role,
          device_type: 'Desktop',
          new_values: { event: 'auth.switch', from_user_id: previousUserId },
        })
        if (auditError) throw new Error('Switch could not be audited. Sign in with your password.')

        // The ONLY shared-client session activation, after all checks succeed.
        const { data: adopted, error: adoptError } = await supabase.auth.setSession({
          access_token: decision.session.access_token,
          refresh_token: decision.session.refresh_token,
        })
        if (adoptError || adopted.session?.user.id !== targetUserId) {
          throw new Error('Verified staff session could not be activated. Sign in with your password.')
        }

        await updateRosterLockout(targetUserId, null)
        await touchRosterEntry(targetUserId)
        await refreshRoster()
        hydrateUserLanguage(targetUserId, adopted.session.user.user_metadata)
        userIdRef.current = targetUserId
        setUser({
          id: targetUserId,
          name: staff.full_name as string,
          role: staff.primary_role as Role,
          isSharedDevice: true,
        })
        setLocked(false)
        safeToExitLimbo = true
        clearStaffSwitchFence()
        return { success: true, userId: targetUserId }
      } catch (cause) {
        // Failed PIN, stale token, audit failure, cache failure or network loss:
        // sign out the previous A session locally and refuse either identity.
        const message = cause instanceof Error ? cause.message : 'Staff verification failed. Sign in again.'
        let signedOut = false
        try {
          const result = await supabase.auth.signOut({ scope: 'local' })
          signedOut = !result.error
        } catch {
          // Failure retains the full-screen LIMBO curtain (no business mount).
        }
        hydrateUserLanguage(null)
        setUser(null)
        setHasPin(false)
        setLocked(false)
        safeToExitLimbo = signedOut
        if (signedOut) clearStaffSwitchFence()
        return {
          success: false,
          error: signedOut ? message : 'Local sign-out failed. Close the app and sign in again on a trusted device.',
        }
      } finally {
        limboUserIdRef.current = null
        switchInProgressRef.current = false
        setLimboState(safeToExitLimbo ? 'idle' : 'aborted')
      }
    },
    [limboState, refreshRoster],
  )

  const removeMeFromDevice = useCallback(
    async (targetUserId?: string) => {
      const idToRemove = targetUserId ?? user?.id
      if (!idToRemove) return
      await removeSession(idToRemove)
      await removeRosterEntry(idToRemove)
      await refreshRoster()
    },
    [user?.id, refreshRoster],
  )

  const forgetThisDevice = useCallback(async () => {
    await clearAllSessions()
    await clearRoster()
    await refreshRoster()
  }, [refreshRoster])

  /*
   * ── the lock trigger ──────────────────────────────────────────────────────
   *
   * Added 24 Aug 2026. Until then NOTHING in the app ever called
   * `setLocked(true)`: `App.tsx` rendered `ScreenLock` when `isLocked` and
   * cleared it on unlock, `HandoverSheet` called `logout()` rather than locking,
   * and `sessionTimeoutMinutes` — an editable, persisted setting reading
   * "Signed out after this long idle" — was read by no code at all. So the
   * screen lock was unreachable and the timeout was decoration.
   *
   * ## It locks. It never signs out. And it is OFF unless switched on.
   *
   * **Ruled by the owner, 25 Aug 2026**, overriding the sign-out fallback this
   * comment used to argue for. Two rules, both load-bearing:
   *
   *   1. **The idle lock is OFF by default.** `sessionTimeoutMinutes` stores `0`
   *      for off, and an absent/NaN/nonsense value is read as off too. The
   *      failure direction matters: a misread setting must not start
   *      interrupting people who never asked for it.
   *   2. **The PIN re-locks the screen; nothing here ever calls `logout()`.**
   *      With no PIN there is nothing to unlock with, so the timer does nothing
   *      at all rather than signing the operator out.
   *
   * The earlier reasoning — that a PIN-less session "cannot be reopened, so
   * locking would strand the operator at a curtain whose only exit is the
   * sign-out they were going to get anyway" — is sound about the curtain and
   * wrong about the cost. A packer signed out mid-Handover loses the session's
   * work; an unlocked screen in a warehouse does not. Given that trade the owner
   * ruled for the unlocked screen.
   *
   * This was not academic. `staffPinStatus()` returns `hasPin: false` whenever
   * the PIN RPCs are missing, which is the case on the live project today
   * (`0066`–`0068` are unapplied). Shipping the old branch would have signed
   * every production user out after 30 idle minutes — a behaviour nobody has
   * today, arriving with no lock screen and no Lock button.
   *
   * ## A timestamp plus one interval, not a timer per event
   *
   * Re-arming a `setTimeout` on every `mousemove` is thousands of timer
   * operations a minute on a page an operator is actively using. Recording a
   * number is free, and one 15-second interval does the comparison.
   *
   * It also behaves correctly when the tab is backgrounded, which the timer
   * approach does not: browsers throttle timers in hidden tabs, so a 30-minute
   * `setTimeout` can fire late or not at all. Comparing wall-clock time means a
   * tablet asleep for an hour locks on the first check after it wakes.
   */
  /*
   * Whether this session holds a PIN, resolved once per identity.
   *
   * The lock trigger below has to know BEFORE the timeout fires — asking at
   * that moment would mean an await between "idle" and "locked", and a failed
   * lookup there would have to choose between locking someone out of a session
   * they can reopen and leaving an idle tablet open. Resolving it up front makes
   * the timeout branch synchronous and certain.
   */
  useEffect(() => {
    if (!user) {
      setHasPin(false)
      return
    }
    let cancelled = false
    void staffPinStatus().then((status) => {
      if (!cancelled) setHasPin(status.hasPin)
    })
    return () => {
      cancelled = true
    }
  }, [user, staffPinStatus])

  const lastActivityAt = useRef(Date.now())

  const lockNow = useCallback(() => {
    if (!hasPin) return
    setLocked(true)
  }, [hasPin])

  /* G1: shared settings load once a staff session exists — before that, RLS would return nothing. */
  const signedInId = user?.id ?? null
  userIdRef.current = signedInId
  userRoleRef.current = user?.role ?? null
  useEffect(() => {
    if (signedInId) void hydrateSharedSettings()
  }, [signedInId])

  useEffect(() => {
    // Nothing to lock when signed out, and no point re-arming while the curtain
    // is already drawn.
    if (!user || isLocked) return

    const minutes = Number(getSetting('sessionTimeoutMinutes'))
    // 0 is how the store spells "off", and off is the default (ruled 25 Aug
    // 2026). Anything unreadable is treated as off for the same reason: this
    // reads a value a user can edit, and the safe direction for a misread is
    // "do not start locking people out", not "fall back to 30 minutes".
    if (!Number.isFinite(minutes) || minutes < 1) return
    const timeoutMs = minutes * 60_000

    const note = () => {
      lastActivityAt.current = Date.now()
    }

    const EVENTS = ['mousedown', 'mousemove', 'keydown', 'touchstart', 'scroll', 'wheel'] as const
    for (const e of EVENTS) window.addEventListener(e, note, { passive: true })

    const id = window.setInterval(() => {
      if (Date.now() - lastActivityAt.current < timeoutMs) return
      // Lock only. No `logout()` branch — see the ruling above. A PIN-less
      // session simply keeps running; the alternative loses a packer's work.
      if (hasPin) setLocked(true)
    }, 15_000)

    // Start the clock from now rather than from whenever the last event was, so
    // enabling the lock does not immediately fire on a stale timestamp.
    note()

    return () => {
      window.clearInterval(id)
      for (const e of EVENTS) window.removeEventListener(e, note)
    }
  }, [user, isLocked, hasPin, logout])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        requestPasswordReset,
        updatePassword,
        isPasswordRecovery,
        logout,
        isLocked,
        setLocked,
        lockNow,
        hasPin,
        setStaffPin,
        verifyStaffPin,
        staffPinStatus,
        revokeOwnStaffPin,
        switchUser,
        roster,
        limboState,
        removeMeFromDevice,
        forgetThisDevice,
        refreshRoster,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

const FALLBACK_AUTH_CONTEXT: AuthContextType = {
  user: null,
  loading: true,
  signIn: async () => ({ error: 'Auth not initialized' }),
  requestPasswordReset: async () => ({ error: 'Auth not initialized' }),
  updatePassword: async () => ({ error: 'Auth not initialized' }),
  isPasswordRecovery: false,
  logout: () => {},
  isLocked: false,
  setLocked: () => {},
  lockNow: () => {},
  hasPin: false,
  setStaffPin: async () => ({ error: 'Auth not initialized' }),
  verifyStaffPin: async () => ({ ok: false, reason: 'unavailable', message: 'Auth not initialized' }),
  staffPinStatus: async () => ({ hasPin: false }),
  revokeOwnStaffPin: async () => ({ error: 'Auth not initialized' }),
  switchUser: async () => ({ success: false, error: 'Auth not initialized' }),
  roster: [],
  limboState: 'idle',
  removeMeFromDevice: async () => {},
  forgetThisDevice: async () => {},
  refreshRoster: async () => {},
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    if (import.meta.env.DEV) {
      console.warn('[useAuth] Called outside AuthProvider or during HMR re-evaluation. Returning fallback loading state.')
    }
    return FALLBACK_AUTH_CONTEXT
  }
  return context
}
