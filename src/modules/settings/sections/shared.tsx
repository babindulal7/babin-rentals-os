import { csvCell } from '../../../lib/csv'
import { createContext, useContext, useEffect, useState } from 'react'
import { recordExport } from '../../../lib/exportAudit'
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import '../settings.css'
import Icon from '../../../components/ui/Icon'
import type { IconName } from '../../../components/ui/Icon'
import { Card, Button, cardStyle } from '../../../components/ui/Page'
import { STATUS, BRAND, BRAND_ON } from '../../../lib/status'
import type { StatusKey, BrandKey } from '../../../lib/status'
import { SETTING_SPECS, formatSetting, getSetting } from '../../../lib/settingsStore'
import type { SettingKey, SettingValue, SettingsRecord } from '../../../lib/settingsStore'
import { useTheme } from '../../../lib/theme'
import { useViewport } from '../../../lib/device'
import { TEXT_SIZES, applyTextSize, readTextSize } from '../../../lib/textSize'
import type { TextSize } from '../../../lib/textSize'
import type { UseEditModeResult } from '../../../lib/edit/useEditMode'
import type { Dest, TabKey, TabDef, ActivityEntry, QuickAction } from '../../../lib/queries/settings'
import { isDestVisible } from '../../../lib/queries/settings'
import type { SystemRole } from '../../../lib/rbac'
import { useAuth } from '../../../lib/auth'
import { readSettingHistory, type SettingChange } from '../../../lib/queries/settingHistory'
import { formatAdDateTime } from '../../../lib/bs'

/**
 * **Settings — the atoms every section is built from.**
 *
 * `11_SETTINGS.md`'s closing note: *"Settings is currently one 2,502-line file;
 * these eight sections are the split."* This is the part of that file that is
 * genuinely shared — the row, the destination control, the KPI card, the edit
 * plumbing — extracted once so eight section files can be read on their own.
 *
 * Nothing here is new behaviour. The `Dest` three-case rule, the `Not built`
 * marker, the read-only reason on a product law and the money-blind removals
 * are all carried across unchanged from the single file.
 */

/* ── style atoms ───────────────────────────────────────────────────────── */

/*
 * §7.3's row floor ("rows >= 56px") for every Settings section table, written
 * with the token rather than as padding arithmetic: `height` on a `<td>`
 * behaves as a MINIMUM, so short rows rise to the floor while the two-line
 * cells and the nested expander rows keep the height they compute.
 *
 * This is the fix `BranchesWarehouses.tsx` flagged and deliberately declined to
 * force from inside itself — see the note on its branch-disclosure control,
 * which reads: "These rows pitch at about 39px, short of the §7.3 'rows >= 56'
 * floor, so this target and the one in the row below overlap in a band of
 * roughly 5px and the lower row wins it. Raising the row height is the fix and
 * it belongs to `td`, which several screens share." This is that `td`, so the
 * fix lands here.
 *
 * It is a data-integrity line, not a density preference: below 56 a 44px hit
 * area cannot fit inside its own row, so it spills over the boundary, and an
 * absolutely-positioned target wins the hit test — meaning the row LATER in the
 * DOM answers a tap aimed at the row above it. On a branch list whose row
 * controls open, edit and deactivate a branch, that is the wrong branch acted
 * on, not a cosmetic wobble.
 */
export const td: CSSProperties = {
  height: 'var(--row-min-h)',
  padding: '10px',
  fontSize: 'var(--t-meta)',
  color: 'var(--text)',
  verticalAlign: 'middle',
  borderBottom: '1px solid var(--border)',
}

export const controlStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  /* ⚠ Law 15 / v4.1 §5 — NOT SATISFIED BY THIS OBJECT ALONE.

     This comment used to read "the tap area is grown with padding rather than
     the border box". It is not: `padding: '0 12px'` is HORIZONTAL only, so the
     vertical tap area is exactly the 32px below. The technique described was
     real, but was never applied on the axis that mattered — the comment
     asserted a compliance the code did not deliver, which is worse than no
     comment, because an audit reading it moves on.

     The paint genuinely should stay ~32: these are pagination arrows, section
     nav chips and "See all" links in dense settings strips, and most call sites
     already override this height downward anyway. So the fix is the one §5
     names — grow the HIT AREA, not the box — which an inline style object
     cannot express, because it needs a pseudo-element.

     Every consumer must therefore also carry `className="tap"` (theme.css).
     Where a consumer already composes a className, append it. */
  minHeight: 32,
  padding: '0 12px',
  borderRadius: 'var(--r-btn)',
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--text)',
  fontSize: 'var(--t-meta)',
  fontWeight: 600,
  textDecoration: 'none',
  fontFamily: 'inherit',
  cursor: 'pointer',
  flexShrink: 0,
}

export const linkStyle: CSSProperties = {
  marginTop: 9,
  alignSelf: 'flex-start',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 'var(--sp-xs)',
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: 'inherit',
  fontSize: 'var(--t-th)',
  fontWeight: 700,
  color: 'var(--link)',
  textDecoration: 'none',
  cursor: 'pointer',
}

/** The rail's shortcut tiles. Same shape as the Overview's Quick Access. */
export const quickTileStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  minHeight: 70,
  padding: '10px 6px',
  borderRadius: 'var(--r-card)',
  border: '1px solid var(--border)',
  background: 'var(--card2)',
  color: 'var(--text)',
  fontSize: 'var(--t-th)',
  fontWeight: 600,
  textAlign: 'center',
  textDecoration: 'none',
  fontFamily: 'inherit',
  cursor: 'pointer',
}

export function ToneChip({ tone, icon, children }: { tone: StatusKey; icon: IconName; children: ReactNode }) {
  const t = STATUS[tone]
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--sp-xs)',
        padding: '2px 8px',
        borderRadius: 'var(--r-badge)',
        background: t.bg,
        color: t.fg,
        border: t.border ? `1px solid ${t.border}` : '1px solid transparent',
        fontSize: 'var(--t-th)',
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {/* Law 11 — colour is never the sole carrier. Icon + label, always. */}
      <Icon name={icon} size={12} fill />
      {children}
    </span>
  )
}

/** Single-hue progress bar. Length encodes the figure; colour encodes nothing. */
export function Meter({ percent, tone = 'success' }: { percent: number; tone?: BrandKey }) {
  const width = Math.max(0, Math.min(100, percent))
  return (
    <span
      role="img"
      aria-label={`${width}% utilization`}
      style={{ display: 'block', height: 6, borderRadius: 'var(--r-badge)', background: 'var(--divider)', overflow: 'hidden' }}
    >
      <span style={{ display: 'block', width: `${width}%`, height: '100%', background: BRAND[tone] }} />
    </span>
  )
}

/* ── navigation between sections ───────────────────────────────────────── */

export const GoTab = createContext<(tab: TabKey) => void>(() => {})

/** The tab set this session can actually reach — Law 6 removes, never disables. */
export const VisibleTabs = createContext<readonly TabDef[]>([])

/**
 * PLAN.md §0 — *no dead controls*. One component renders all three cases a
 * `Dest` can be, so an unbuilt destination is physically unable to render as a
 * live-looking control: it comes out visibly inert with its reason attached.
 */
export function DestControl({
  dest,
  children,
  style,
  className,
  ariaLabel,
}: {
  dest: Dest
  children: ReactNode
  style: CSSProperties
  /**
   * Forwarded to the two LIVE cases only. It exists because of `tap`
   * (theme.css): a caller handing us `controlStyle` is handing us a 32px paint,
   * and Law 15 wants a 44px hit area under it — which no inline style object
   * can express, because the technique is a pseudo-element.
   *
   * The `none` case deliberately refuses it. That branch is an inert
   * `aria-disabled` span: there is nothing to hit, so a 44px invisible region
   * around it buys the operator nothing and costs something real — it reaches
   * across the gap and shadows whichever live control happens to sit beside it.
   */
  className?: string
  ariaLabel?: string
}) {
  const go = useContext(GoTab)

  if (dest.kind === 'route') {
    return (
      <Link
        to={dest.to}
        style={style}
        {...(className ? { className } : {})}
        {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
      >
        {children}
      </Link>
    )
  }
  if (dest.kind === 'tab') {
    return (
      <button
        type="button"
        onClick={() => go(dest.tab)}
        style={style}
        {...(className ? { className } : {})}
        {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
      >
        {children}
      </button>
    )
  }
  return (
    <span
      aria-disabled="true"
      title={dest.why}
      style={{ ...style, cursor: 'not-allowed', color: 'var(--muted)', background: 'transparent', borderStyle: 'dashed' }}
    >
      {children}
    </span>
  )
}

/**
 * Drops rows whose destination this session cannot reach.
 *
 * Law 6 removes the Financial tab for a money-blind session; every row still
 * pointing at it would then be a control that lands the operator back on
 * Overview. Removed for the same reason the tab is: a disabled money control is
 * still a money control.
 */
export function useVisible<T extends { dest: Dest }>(rows: readonly T[]): T[] {
  const tabs = useContext(VisibleTabs)
  return rows.filter((r) => isDestVisible(r.dest, tabs))
}

/** The trailing marker on an inert row — states *that* it is unbuilt; `title` states why. */
export function NotBuilt({ why }: { why: string }) {
  return (
    <span
      title={why}
      style={{
        fontSize: 'var(--t-th)',
        fontWeight: 600,
        color: 'var(--muted)',
        border: '1px dashed var(--border)',
        borderRadius: 'var(--r-badge)',
        padding: '1px 6px',
        whiteSpace: 'nowrap',
      }}
    >
      Not built
    </span>
  )
}

/**
 * A panel with no source behind it. **Never a zero, never a plausible
 * default** — Rulings §8: *"A report with no data source shows 'not tracked
 * yet', never zeros."* The reason is on the page, not in a tooltip.
 */
export function NotTrackedYet({ title, why }: { title: string; why: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 'var(--sp-sm)',
        padding: 'var(--sp-md)',
        borderRadius: 'var(--r-card)',
        border: '1px dashed var(--border)',
        background: 'var(--card2)',
      }}
    >
      <Icon name="info" size={15} style={{ color: 'var(--muted)', flexShrink: 0, marginTop: 2 }} />
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-sm)', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 'var(--t-meta)', fontWeight: 700, color: 'var(--text)' }}>{title}</span>
          <ToneChip tone="neutral" icon="timer">
            Not tracked yet
          </ToneChip>
        </span>
        <span style={{ display: 'block', marginTop: 4, fontSize: 'var(--t-meta)', color: 'var(--text2)', lineHeight: 1.55 }}>
          {why}
        </span>
      </span>
    </div>
  )
}

/** An open product decision, stated on the screen it blocks rather than only in a comment. */
export function OpenDecision({ text }: { text: string }) {
  return (
    <p
      style={{
        margin: 0,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 6,
        fontSize: 'var(--t-th)',
        color: 'var(--muted)',
        lineHeight: 1.55,
      }}
    >
      <Icon name="flag" size={12} style={{ flexShrink: 0, marginTop: 3 }} />
      {text}
    </p>
  )
}

/* ── KPI card with a destination ───────────────────────────────────────── */

export interface KpiSpec {
  label: string
  value: string
  icon: IconName
  accent: BrandKey
  note: string
  linkLabel: string
  /** Either a destination or an in-page action — never neither, never both. */
  dest?: Dest
  onAction?: () => void
  delta?: { direction: 'up' | 'down'; text: string }
}

export function KpiCard({ k }: { k: KpiSpec }) {
  return (
    <article className="lift" style={{ ...cardStyle, padding: '8px 12px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 2, minHeight: 28 }}>
        <span
          style={{
            width: 24,
            height: 24,
            borderRadius: 'var(--r-sm)',
            background: BRAND[k.accent],
            color: BRAND_ON[k.accent],
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
          }}
        >
          <Icon name={k.icon} size={14} fill />
        </span>
        <div
          style={{
            flex: '1 1 auto',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            color: 'var(--text2)',
            minWidth: 'min(100%, min-content)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {k.label}
        </div>
        <div
          className="kpi-value"
          style={{
            flex: '0 1 auto',
            marginLeft: 'auto',
            maxWidth: '100%',
            fontSize: 'clamp(14px, 1.1vw, 17px)',
            fontWeight: 700,
            color: 'var(--text)',
            lineHeight: 1.2,
            letterSpacing: '-0.02em',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {k.value}
        </div>
      </div>

      {/* RULING 2026-10-23: the note is printed on the tile, not hidden behind an (i). */}
      {k.note && (
        <div title={k.note} style={{ marginTop: 2, fontSize: 'var(--t-th)', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {k.note}
        </div>
      )}

      <div style={{ marginTop: 4, fontSize: 'var(--t-th)', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
        {k.delta && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              fontWeight: 700,
              color: k.delta.direction === 'up' ? 'var(--success-text)' : 'var(--danger-text)',
            }}
          >
            <Icon name={k.delta.direction === 'up' ? 'arrow_up' : 'arrow_down'} size={11} fill />
            {k.delta.text}
          </span>
        )}
      </div>

      {k.dest ? (
        <DestControl dest={k.dest} style={linkStyle}>
          {k.linkLabel}
          {k.dest.kind === 'none' ? <NotBuilt why={k.dest.why} /> : <Icon name="arrow_right" size={12} />}
        </DestControl>
      ) : (
        <button type="button" onClick={k.onAction} style={linkStyle}>
          {k.linkLabel}
          <Icon name="arrow_right" size={12} />
        </button>
      )}
    </article>
  )
}

/** The KPI strip, sized for whichever column it lands in. */
export function KeyFigures({ kpis }: { kpis: KpiSpec[] }) {
  const viewport = useViewport()
  return (
    <section
      aria-label="Key figures"
      style={{
        display: 'grid',
        gridTemplateColumns:
          viewport === 'phone'
            ? '1fr'
            : viewport === 'tablet'
              ? 'repeat(2, minmax(0, 1fr))'
              : 'repeat(auto-fit, minmax(168px, 1fr))',
        gap: 'var(--sp-md)',
      }}
    >
      {kpis.map((k) => (
        <KpiCard key={k.label} k={k} />
      ))}
    </section>
  )
}

/* ── settings field rows ───────────────────────────────────────────────── */

export interface Field {
  label: string
  note: string
  /** A value renders as a read-only display; a dest renders as a navigation control. */
  value?: string
  // Do not reintroduce `on?: boolean`: a local-only switch cannot persist a setting (T1-16).
  dest?: Dest
  /**
   * Registry key. A field with one is **genuinely editable** — its value comes
   * from `lib/settingsStore.ts` rather than from the literal below, and it
   * becomes a real control when the page is unlocked.
   */
  settingKey?: SettingKey
  /**
   * Why a value-bearing field is *not* editable. Every value used to render as
   * a span with a chevron — a select that opened nothing. A value with no key
   * now says what it is instead: a product law, or a decision nobody has made.
   */
  readOnlyWhy?: string
  /**
   * §11.4 — *"Every value here is read by a screen. None is hardcoded."* Names
   * the screens that read this key live, so the claim can be checked rather
   * than believed.
   */
  readBy?: string
  /**
   * A caller-supplied control for this row, rendered in place of the value /
   * switch / dest chain below.
   *
   * Added 24 Aug 2026 for `Settings ▸ System ▸ Security ▸ Device PIN`, which is
   * the first row on this page whose control is genuinely interactive — it opens
   * a modal, calls two RPCs and reflects database state. The existing `value` /
   * `on` / `dest` vocabulary describes rows that display or navigate, and
   * stretching it to cover a stateful widget would have meant a fourth
   * half-expressive variant.
   *
   * Kept deliberately narrow: one field uses it. It is an escape hatch, not an
   * invitation to move row rendering into the section files — the reason this
   * page is consistent at all is that `FieldRow` owns the layout.
   */
  custom?: ReactNode | undefined
  /**
   * 8 Dec 2026. Hides the row from a session whose role fails the predicate, on the
   * screen and in the settings export. Used for the admin destinations the database
   * already refuses to that role (audit, backup, numbering), so no link leads to a
   * restricted page. Omitted means visible to every role. A session with no role yet
   * sees a gated row as hidden.
   */
  visibleTo?: ((role: SystemRole) => boolean) | undefined
  /** Opt-in stacked, shrinkable workspace; ordinary custom controls stay inline. */
  customFullWidth?: boolean
}

/** Whether a row is shown to this session. Rows with no `visibleTo` are shown to everyone. */
export function fieldVisibleTo(f: Field, role: SystemRole | undefined): boolean {
  if (f.visibleTo === undefined) return true
  return role !== undefined && f.visibleTo(role)
}

export interface Section {
  key: string
  title: string
  icon: IconName
  fields: Field[]
}

/**
 * The page's edit controller, shared down to `FieldRow` the same way `GoTab`
 * shares navigation. Threading it through `SectionCards` would mean every
 * section knowing about edit mode to pass it along.
 */
export const EditCtx = createContext<UseEditModeResult | null>(null)

/**
 * CFG-03 row state the edit controller does not know about: which settings had
 * a save refused because someone else saved first, and whether this reader may
 * open a setting's change history.
 */
export interface SettingRowState {
  conflicts: ReadonlySet<string>
  clearConflict: (key: string) => void
  /** The value the database holds now (after a refusal, the other person's). */
  savedValueOf: (key: SettingKey) => SettingValue
  canSeeHistory: boolean
}
export const SettingRowCtx = createContext<SettingRowState>({
  conflicts: new Set(),
  clearConflict: () => undefined,
  savedValueOf: (k) => getSetting(k),
  canSeeHistory: false,
})

/**
 * §11.1 — *"one card per section, **rows not a form**"*: label / value / [Edit].
 * The row is the unit; the card is a group of rows; nothing on this page is a
 * `<form>` with a Save at the bottom, because a settings page that saves eleven
 * unrelated values in one press cannot report which one failed.
 */
export function FieldRow({ f }: { f: Field }) {
  /* Null only outside the provider, which nothing in this module is. Optional
     rather than asserted so a future caller gets read-only, not a crash. */
  const edit = useContext(EditCtx)
  const rowState = useContext(SettingRowCtx)
  const [historyOpen, setHistoryOpen] = useState(false)
  const { theme, glass, choose } = useTheme()
  const [textSize, setTextSize] = useState<TextSize>(() => readTextSize())

  return (
    <div
      className="settings-field-row"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '11px 0',
        borderBottom: '1px solid var(--border)',
        flexWrap: 'wrap',
      }}
    >
      <span style={f.customFullWidth ? { flex: '1 1 100%', minWidth: 0 } : { flex: 1, minWidth: 200 }}>
        <span className="settings-field-label" style={{ display: 'block', fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>{f.label}</span>
        <span className="settings-field-note" style={{ display: 'block', fontSize: 'var(--t-meta)', color: 'var(--text2)', marginTop: 2 }}>{f.note}</span>
        {/* A product law is not "Not built" — that badge means unimplemented,
            and these are decided. The reason is shown outright rather than
            hidden behind a hover: it is the answer to the question the reader
            is about to ask, which is why there is no control. */}
        {f.readOnlyWhy && f.settingKey ? (
          /* CFG-01 §4.1: stored, but no screen obeys it yet. Says so in words
             and with an icon, not by greying alone (Law 12). */
          <span className="settings-inactive-badge" style={{ display: 'flex', alignItems: 'flex-start', gap: 5, marginTop: 4, fontSize: 'var(--t-th)', color: 'var(--text2)' }}>
            <Icon name="info" size={11} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              <strong style={{ fontWeight: 600 }}>Not active yet.</strong> {f.readOnlyWhy}
            </span>
          </span>
        ) : f.readOnlyWhy ? (
          <span className="settings-law-badge" style={{ display: 'flex', alignItems: 'flex-start', gap: 5, marginTop: 4, fontSize: 'var(--t-th)', color: 'var(--muted)' }}>
            <Icon name="lock" size={11} style={{ flexShrink: 0, marginTop: 2 }} />
            {f.readOnlyWhy}
          </span>
        ) : null}
        {f.settingKey && rowState.canSeeHistory && (
          <button
            type="button"
            className="settings-history-toggle tap"
            aria-expanded={historyOpen}
            onClick={() => setHistoryOpen((o) => !o)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: 0, border: 0, background: 'none', color: 'var(--primary)', fontSize: 'var(--t-th)', cursor: 'pointer' }}
          >
            <Icon name="clock" size={11} />
            {historyOpen ? 'Hide history' : 'History'}
          </button>
        )}
        {f.readBy && (
          <span className="settings-law-badge" style={{ display: 'flex', alignItems: 'flex-start', gap: 5, marginTop: 4, fontSize: 'var(--t-th)', color: 'var(--muted)' }}>
            <Icon name="arrow_right" size={11} style={{ flexShrink: 0, marginTop: 2 }} />
            Read live by {f.readBy}
          </span>
        )}
      </span>

      {/* A caller-supplied control wins outright — see `Field.custom`. Placed
          first so the row never renders two controls. */}
      {f.custom !== undefined ? (
        f.customFullWidth ? <div style={{ flex: '1 1 100%', minWidth: 0, maxWidth: '100%' }}>{f.custom}</div> : <span style={{ flexShrink: 0 }}>{f.custom}</span>
      ) : /* §4.3.11 — three options, each setting --ui-scale on the root. Every
          size in §4.3.6 is rem, so one variable moves the whole app. */
      f.label === 'Text size' ? (
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {TEXT_SIZES.map((t) => {
            const on = textSize === t.key
            return (
              /* `controlStyle` paints 32px tall and grows its padding sideways
                 only, so the vertical target was 32 — see the warning on the
                 style object. `tap` is what closes that, here and at every other
                 consumer. The three sit 6px apart, but each is wider than 44
                 already ("Compact"/"Default"/"Large" plus 24px of padding), so
                 the pseudo-element only inflates the short axis and no two of
                 them reach into each other. */
              <button
                key={t.key}
                type="button"
                className="tap"
                onClick={() => {
                  setTextSize(t.key)
                  applyTextSize(t.key)
                }}
                aria-pressed={on}
                title={t.who || undefined}
                style={{
                  ...controlStyle,
                  borderColor: on ? 'var(--nav-active-accent)' : 'var(--border)',
                  background: on ? 'var(--select-bg)' : 'var(--card)',
                  color: on ? 'var(--select-fg)' : 'var(--text2)',
                  fontWeight: on ? 600 : 500,
                }}
              >
                {t.label}
              </button>
            )
          })}
        </span>
      ) : f.label === 'Theme' ? (
        <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {(['light', 'dark', 'glass'] as const).map((m) => {
            // RULING 2026-10-13: Glass is a finish on either base, so it can be
            // pressed alongside Light or Dark.
            const on = m === 'glass' ? glass : theme === m
            return (
              /* Same pair of reasons as Text size: `controlStyle` needs `tap`
                 to reach 44 vertically, and each button carries an icon plus a
                 word, so it is already past 44 across. */
              <button
                key={m}
                type="button"
                className="tap"
                onClick={() => choose(m)}
                aria-pressed={on}
                style={{
                  ...controlStyle,
                  borderColor: on ? 'var(--nav-active-accent)' : 'var(--border)',
                  background: on ? 'var(--select-bg)' : 'var(--card)',
                  color: on ? 'var(--select-fg)' : 'var(--text2)',
                  fontWeight: on ? 600 : 500,
                  textTransform: 'capitalize',
                }}
              >
                <Icon name={m === 'glass' ? 'sparkles' : m === 'dark' ? 'moon' : 'sun'} size={13} />
                {m}
              </button>
            )
          })}
        </span>
      ) : f.readOnlyWhy && !f.settingKey && f.value === undefined ? (
        <NotBuilt why={f.readOnlyWhy} />
      ) : f.dest ? (
        /* The row's own control. `tap` for the `controlStyle` reason; safe on
           both axes here because the row is label-over-note plus 11px of
           padding either side, so rows pitch at roughly 58 and the 44px target
           sits inside its own row rather than reaching into the one below. */
        <DestControl dest={f.dest} style={controlStyle} className="tap">
          {f.dest.kind === 'none' ? (
            <>
              Unavailable
              <NotBuilt why={f.dest.why} />
            </>
          ) : (
            <>
              Open
              <Icon name="arrow_right" size={13} />
            </>
          )}
        </DestControl>
      ) : f.settingKey && edit?.editing && !f.readOnlyWhy ? (
        /* A registry key with a `readOnlyWhy` is stored but not yet read by
           any screen (CFG-01 §4.1): it shows its value and the reason, never
           an input that would save a value nothing obeys. */
        <SettingControl k={f.settingKey} edit={edit} />
      ) : (
        <span
          className="settings-mono"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            minWidth: 190,
            minHeight: 38,
            padding: '0 10px',
            borderRadius: 'var(--r-input)',
            border: '1px solid var(--input-border)',
            /* No chevron any more. It used to sit on every one of these and
               open nothing — the affordance promised a menu that did not
               exist. A value that cannot be changed now reads as a value. */
            background: f.settingKey && !f.readOnlyWhy ? 'var(--input-bg)' : 'transparent',
            borderStyle: f.settingKey && f.readOnlyWhy ? 'dashed' : 'solid',
            fontSize: 'var(--t-meta)',
            color: f.settingKey && f.readOnlyWhy ? 'var(--text2)' : 'var(--text)',
            flexShrink: 0,
          }}
        >
          <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {f.settingKey && edit ? formatSetting(f.settingKey, edit.valueOf(f.settingKey) as SettingValue) : f.value}
          </span>
        </span>
      )}

      {historyOpen && f.settingKey && <SettingHistoryList k={f.settingKey} />}
    </div>
  )
}

/**
 * CFG-03 — the last ten changes to one setting: who, when (Kathmandu), from
 * what to what, and the reason when one was given. Read-only; the history
 * table is append-only (N-4).
 */
function SettingHistoryList({ k }: { k: SettingKey }) {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; rows: SettingChange[] }>({ status: 'loading' })

  useEffect(() => {
    let live = true
    readSettingHistory(k)
      .then((rows) => live && setState({ status: 'ready', rows }))
      .catch((e: unknown) => live && setState({ status: 'error', message: e instanceof Error ? e.message : 'Could not read the history.' }))
    return () => {
      live = false
    }
  }, [k])

  const show = (v: unknown) => (v === null || v === undefined ? 'not set' : formatSetting(k, v as SettingValue))

  return (
    <div className="settings-history" style={{ flexBasis: '100%', padding: '8px 10px', borderRadius: 'var(--r-input)', background: 'var(--surface-2)', border: '1px solid var(--border)', fontSize: 'var(--t-th)' }}>
      {state.status === 'loading' ? (
        <span style={{ color: 'var(--text2)' }}>Loading history…</span>
      ) : state.status === 'error' ? (
        <span role="alert" style={{ display: 'flex', gap: 4, color: 'var(--danger-text)' }}>
          <Icon name="alert_triangle" size={11} style={{ flexShrink: 0, marginTop: 2 }} />
          {state.message}
        </span>
      ) : state.rows.length === 0 ? (
        <span style={{ color: 'var(--text2)' }}>Never changed. This is still the Babin Rentals default.</span>
      ) : (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {state.rows.map((r) => (
            <li key={r.id}>
              <span style={{ color: 'var(--text)' }}>
                <strong style={{ fontWeight: 600 }}>{r.changedBy}</strong> · {formatAdDateTime(r.changedAt)}
              </span>
              <span style={{ display: 'block', color: 'var(--text2)' }}>
                {show(r.oldValue)} → {show(r.newValue)}
                {r.reason ? ` — “${r.reason}”` : ''}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/**
 * The control for one registry-backed setting: a select where the spec
 * enumerates its options, a number or text input otherwise, with the
 * Save/Cancel pair appearing only once the value differs from the stored one.
 */
function SettingControl({ k, edit }: { k: SettingKey; edit: UseEditModeResult }) {
  const rowState = useContext(SettingRowCtx)
  const conflict = rowState.conflicts.has(k)
  const spec = SETTING_SPECS[k]
  const raw = edit.valueOf(k)
  const shown = raw === null || raw === undefined ? '' : String(raw)
  const error = edit.errorOf(k)
  const dirty = edit.isDirty(k)
  const saving = edit.savingKeys.includes(k)

  const box = {
    minWidth: 190,
    minHeight: 44,
    height: 44,
    padding: '0 12px',
    borderRadius: 'var(--r-input)',
    border: `1px solid ${error ? 'var(--danger)' : 'var(--input-border)'}`,
    background: 'var(--input-bg)',
    color: 'var(--text)',
    fontSize: 'var(--t-meta)',
    fontFamily: 'inherit',
  } as const

  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0, alignItems: 'flex-end' }}>
      {spec.kind === 'select' ? (
        <select id={`edit-${k}`} className="settings-input settings-mono" value={shown} onChange={(e) => edit.setValue(k, e.target.value)} style={box}>
          {spec.options?.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={`edit-${k}`}
          className="settings-input settings-mono"
          type={spec.kind === 'number' ? 'number' : 'text'}
          value={shown}
          onChange={(e) =>
            /* A number field must hand the record a number — the saved value is
               what `isDirty` compares against, and '13' !== 13 would leave an
               untouched field reading as dirty for ever. */
            edit.setValue(k, spec.kind === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)
          }
          style={box}
        />
      )}

      {/* Law 12 — errors inline, never colour alone. */}
      {error && (
        <span role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 4, maxWidth: 260, fontSize: 'var(--t-th)', color: 'var(--danger-text)', textAlign: 'left' }}>
          <Icon name="alert_triangle" size={11} style={{ flexShrink: 0, marginTop: 2 }} />
          {error}
        </span>
      )}

      {/* CFG-03: someone else saved first. Their value is now the saved one;
          this edit is still in the box. One tap to keep theirs or to save this
          one over it knowingly. */}
      {conflict && dirty && (
        <span style={{ fontSize: 'var(--t-th)', color: 'var(--text2)', maxWidth: 260, textAlign: 'right' }}>
          Saved now: <strong style={{ color: 'var(--text)' }}>{formatSetting(k, rowState.savedValueOf(k))}</strong>
        </span>
      )}

      {dirty && (
        <span style={{ display: 'flex', gap: 'var(--sp-xs)' }}>
          <Button variant="primary" onClick={() => void edit.saveField(k)}>
            {saving ? 'Saving…' : conflict ? 'Save mine' : 'Save'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              edit.cancelField(k)
              rowState.clearConflict(k)
            }}
          >
            {conflict ? 'Keep theirs' : 'Cancel'}
          </Button>
        </span>
      )}
    </span>
  )
}

/** One value per field, for the settings export. Never guesses. */
export function fieldValue(f: Field, settings: SettingsRecord): string {
  /* Registry-backed fields export what is actually stored, not the literal the
     section list was written with — otherwise the CSV would report the default
     for a setting the operator changed. */
  if (f.settingKey) return formatSetting(f.settingKey, settings[f.settingKey])
  if (f.value !== undefined) return f.value
  if (f.readOnlyWhy) return f.readOnlyWhy
  if (f.dest === undefined) return '—'
  if (f.dest.kind === 'route') return f.dest.to
  if (f.dest.kind === 'tab') return `Settings ▸ ${f.dest.tab}`
  return `Not built — ${f.dest.why}`
}

export function SectionCards({ sections }: { sections: Section[] }) {
  const tabs = useContext(VisibleTabs)
  const role = useAuth().user?.role
  return (
    <>
      {sections.map((s) => (
        <Card key={s.key} title={s.title}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {s.fields
              .filter((f) => (f.dest === undefined || isDestVisible(f.dest, tabs)) && fieldVisibleTo(f, role))
              .map((f) => (
                <FieldRow key={f.label} f={f} />
              ))}
          </div>
        </Card>
      ))}
    </>
  )
}

/* ── rail pieces shared by two sections ────────────────────────────────── */

export function ActivityList({ entries, moreDest }: { entries: ActivityEntry[]; moreDest: Dest }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {entries.map((a) => (
        <div key={`${a.who}-${a.what}`} style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 'var(--r-badge)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
              background: a.system ? 'var(--select-bg)' : 'var(--card2)',
              color: a.system ? 'var(--select-fg)' : 'var(--text2)',
              border: '1px solid var(--border)',
              fontSize: 'var(--t-th)',
              fontWeight: 700,
            }}
          >
            {a.initials}
          </span>
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'block', fontSize: 'var(--t-meta)', fontWeight: 600, color: 'var(--text)' }}>{a.who}</span>
            <span style={{ display: 'block', fontSize: 'var(--t-th)', color: 'var(--text2)', marginTop: 1 }}>{a.what}</span>
          </span>
          <span style={{ fontSize: 'var(--t-th)', color: 'var(--muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>{a.when}</span>
        </div>
      ))}
      {/* `tap` rather than a taller box: this is the footer of a rail card and
          the entries above it are plain text, so the 6px the target reaches
          upward crosses nothing that can be clicked. */}
      <DestControl
        dest={moreDest}
        style={{ ...controlStyle, justifyContent: 'center', width: '100%', marginTop: 2 }}
        className="tap"
      >
        View all activity logs
        {moreDest.kind === 'none' ? <NotBuilt why={moreDest.why} /> : <Icon name="arrow_right" size={13} />}
      </DestControl>
    </div>
  )
}

/**
 * ⚰ DEAD CODE as of 15 Aug 2026 — kept under Law 3, rendered by nothing.
 *
 * Its only consumer is `src/archive/SettingsOverview.tsx`, and `src/archive` is
 * excluded from the TypeScript program by tsconfig and imported by no live
 * file; `src/data/settings.ts` records "Overview was deleted on 15 Aug". A
 * hit-area audit flagged these tiles, and the fix below is correct, but it can
 * never reach a screen — noted here so the next audit does not re-litigate it.
 * If Overview is ever restored, this is already compliant.
 */
export function QuickActionList({ actions }: { actions: QuickAction[] }) {
  const shown = useVisible(actions)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {shown.map((a) => (
        /* Grown rather than coated — one of the two places in Settings where
           `tap` would have been the WRONG tool, the other being the branches
           tablist. These stack vertically 6px apart, so at the old 34px paint the
           pitch was 40 — two 44px pseudo-elements would have overlapped in a
           4px band along every seam, and the later row in the DOM wins a click
           in that band, which on a list of shortcuts means opening the action
           below the one aimed at. The box can simply grow here — it is a
           full-width rail tile with nothing beside it — and §5 prefers that
           anyway: a real 44px control beats a 34px one wearing a 44px coat. */
        <DestControl
          key={a.label}
          dest={a.dest}
          style={{
            ...controlStyle,
            minHeight: 'var(--tap)',
            width: '100%',
            justifyContent: 'flex-start',
            gap: 'var(--sp-sm)',
            fontWeight: 600,
            background: 'var(--card2)',
          }}
        >
          <Icon name={a.icon} size={14} style={{ color: 'var(--muted)', flexShrink: 0 }} />
          <span style={{ flex: 1, textAlign: 'left', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.label}</span>
          {a.dest.kind === 'none' ? <NotBuilt why={a.dest.why} /> : <Icon name="chevron_right" size={13} style={{ color: 'var(--muted)' }} />}
        </DestControl>
      ))}
    </div>
  )
}

/* ── CSV, shared by the config export and the branch export ────────────── */

export function downloadCsv(filename: string, rows: string[][]) {
  recordExport({ list: `settings.${filename.replace(/\.csv$/, '')}`, module: 'Settings', rowCount: Math.max(0, rows.length - 1), ...(rows[0] ? { columns: rows[0] } : {}) })
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
