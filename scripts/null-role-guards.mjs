/**
 * Pure analysis behind `scripts/check-null-role-guards.mjs` (bug-review
 * 2026-12-15 #34). No database here: it reads function rows that the check
 * pulls from `pg_proc` after the whole migration chain is built, so it can be
 * unit-tested with plain strings (`scripts/check-null-role-guards.test.mjs`).
 *
 * Two rules.
 *
 * 1. NULL-unsafe role guard (the 0275 class). A role read from public.users
 *    is NULL for a caller with no active staff row (a portal client, a
 *    deactivated member). `NULL not in (...)` and `NULL <> '...'` are NULL, so
 *    `if v_role not in (...) then raise` never raises for that caller. A role
 *    variable compared that way must be wrapped in coalesce(), or the body
 *    must test `<var> is null` / `<var> is not null` itself, or the variable
 *    must come only from auth_user_role(), which never returns NULL.
 *
 * 2. Unguarded SECURITY DEFINER RPC (the bug-review #1 class). A definer
 *    function that `authenticated` may execute runs with the owner's rights,
 *    so its body must check who is calling: a role helper, auth.uid(), the
 *    caller's users row, or the request JWT. A function with none of these is
 *    reported unless it is on the commented allow-list in
 *    `allowed-unguarded-definer-functions.mjs`.
 */

/** Words in a body that count as "checks who is calling". */
const CALLER_CHECK = [
  /\bauth_user_role\s*\(/i,
  /\bauth_is_staff\s*\(/i,
  /\bauth_can_view_money\s*\(/i,
  /\bauth_is_finance_or_admin\s*\(/i,
  /\bauth_is_aal2\s*\(/i,
  /\bauth_[a-z_]*role[a-z_]*\s*\(/i,
  // The repo's identity helpers: auth_user_id(), auth_is_manager_or_above(),
  // auth_may_perform_operation(), auth_driver_has_open_booking(), ...
  /\bauth_[a-z_]+\s*\(/i,
  /\bauth\.uid\s*\(/i,
  /\bauth\.role\s*\(/i,
  /\bauth\.jwt\s*\(/i,
  /request\.jwt\.claim/i,
  // 0320's request_jwt_role(): reads request.jwt.claim.role and request.jwt.claims.
  /\brequest_jwt_role\s*\(/i,
  /app\.current_user_id/i,
  /\bprimary_role\b/i,
  /\bcurrent_user_(?:id|role|is_[a-z_]+)\s*\(/i,
  /\bassert_[a-z_]*(?:role|staff|owner|permission|access)[a-z_]*\s*\(/i,
  /\brequire_[a-z_]*(?:role|staff|owner|permission|access)[a-z_]*\s*\(/i,
]

/** Strip `-- ...` line comments and string-free block comments, so a guard that is only mentioned in a comment does not count. */
export function stripComments(src) {
  return String(src)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
}

export function hasCallerCheck(src) {
  const body = stripComments(src)
  return CALLER_CHECK.some((re) => re.test(body))
}

/** Variables that hold a role: names containing "role". */
function roleVariables(body) {
  const names = new Set()
  for (const m of body.matchAll(/\b(v_[a-z0-9_]*role[a-z0-9_]*|l_[a-z0-9_]*role[a-z0-9_]*|_?caller_role|actor_role)\b/gi)) {
    names.add(m[1].toLowerCase())
  }
  return [...names]
}

function nameOf(signature) {
  return String(signature).replace(/^public\./, '').replace(/\(.*$/, '').toLowerCase()
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** True when every assignment of `name` comes from auth_user_role() (never NULL). */
function onlyFromAuthUserRole(body, name) {
  const n = escapeRe(name)
  const assigns = [
    ...body.matchAll(new RegExp(`\\b${n}\\b[^;:=]*?:=\\s*([^;]+);`, 'gi')),
    ...body.matchAll(new RegExp(`\\bselect\\b([^;]*?)\\binto\\s+(?:strict\\s+)?${n}\\b`, 'gi')),
  ]
  if (assigns.length === 0) return false
  return assigns.every((m) => /^\s*\(?\s*(?:select\s+)?(?:public\.)?auth_user_role\s*\(\s*\)(?:::\s*text)?\s*\)?\s*$/i.test(m[1]))
}

/**
 * Find NULL-unsafe role comparisons in one function body.
 * Returns a list of `{ variable, snippet }`.
 */
export function findNullUnsafeRoleGuards(src) {
  const body = stripComments(src)
  const findings = []
  for (const name of roleVariables(body)) {
    const n = escapeRe(name)
    const nullTested =
      new RegExp(`\\b${n}\\s+is\\s+(?:not\\s+)?null\\b`, 'i').test(body) ||
      // `if not found or v_role not in (...)` after a select into v_role: no
      // row means NOT FOUND, so the role is never NULL past that guard.
      new RegExp(`\\bnot\\s+found\\s+or\\s+${n}\\b`, 'i').test(body)
    if (nullTested) continue
    if (onlyFromAuthUserRole(body, name)) continue
    const unsafe = new RegExp(`(?<!coalesce\\(\\s*)(?<![.\\w])${n}(?:::\\s*\\w+)?\\s+(?:not\\s+in\\s*\\(|<>|!=)`, 'gi')
    for (const m of body.matchAll(unsafe)) {
      const at = m.index ?? 0
      findings.push({ variable: name, snippet: body.slice(Math.max(0, at - 20), at + 60).replace(/\s+/g, ' ').trim() })
    }
  }
  return findings
}

/**
 * Analyse function rows.
 * @param {Array<{signature: string, src: string, definer: boolean, authenticatedCanExecute: boolean, returnsTrigger: boolean}>} fns
 * @param {Record<string, string>} allowUnguarded signature -> reason
 */
export function analyse(fns, allowUnguarded = {}) {
  // An overload that only forwards to a same-named function whose body checks
  // the caller (cancel_booking(uuid, text, uuid) -> cancel_booking(jsonb)) is
  // guarded by that body.
  const guardedNames = new Set(fns.filter((f) => hasCallerCheck(f.src)).map((f) => nameOf(f.signature)))
  const delegatesToGuarded = (fn) =>
    guardedNames.has(nameOf(fn.signature)) &&
    new RegExp(`\\b(?:public\\.)?${escapeRe(nameOf(fn.signature))}\\s*\\(`, 'i').test(stripComments(fn.src))
  const nullUnsafe = []
  const unguarded = []
  const staleAllow = new Set(Object.keys(allowUnguarded))
  for (const fn of fns) {
    for (const f of findNullUnsafeRoleGuards(fn.src)) nullUnsafe.push({ signature: fn.signature, ...f })
    if (!fn.definer || !fn.authenticatedCanExecute || fn.returnsTrigger) continue
    if (hasCallerCheck(fn.src) || delegatesToGuarded(fn)) continue
    if (Object.prototype.hasOwnProperty.call(allowUnguarded, fn.signature)) {
      staleAllow.delete(fn.signature)
      continue
    }
    unguarded.push({ signature: fn.signature })
  }
  // An allow-list entry is stale when the function no longer exists, is no
  // longer executable by authenticated, or now has a caller check.
  return { nullUnsafe, unguarded, staleAllow: [...staleAllow].sort() }
}
