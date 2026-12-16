import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { WorkspaceHeaderActions } from '../shell/WorkspacePortal'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { useViewport, useCapability } from '../../lib/device'

/**
 * # Filters as an overlay, not a column
 *
 * ## What was wrong
 *
 * Filters lived in `SideRail` → `CollapsibleAside`, which is a **layout
 * column**. Collapsed, it still renders a 32px flex container holding a 28px
 * chevron, and — more expensively — it stays in the page's
 * `minmax(0,1fr) auto` grid, so content cannot reflow into the space. That is
 * the "it only shows > and takes space" complaint, and the larger version of it
 * is already on record: on Rentals an always-visible-but-inert 210px filter
 * rail pushed the row Operations menu off-screen at the app's own 1280px
 * baseline, and collapsing it by default recovered 178px of table width.
 *
 * This panel is `position: fixed`. It occupies **zero** layout space at every
 * width, open or closed. The rail's contents drop in unchanged as `children`.
 *
 * ## Non-modal on desktop and tablet — deliberately
 *
 * Results update live, on every change. An overlay that covers the list it is
 * filtering fights that, and `booking/Drawer.tsx`'s modal treatment — a 45%
 * black scrim, `aria-modal`, `body { overflow: hidden }` — would make it worse:
 * the scrim dims exactly what the user is watching change, and the scroll lock
 * stops them scrolling the results they just narrowed.
 *
 * So on desktop and tablet there is no scrim, no scroll lock, and the page
 * stays interactive. The panel sits at the left edge and the list stays
 * readable beside it. **Click-outside does not close it**, because with a live
 * list every click on a row would dismiss the panel mid-filter; Escape and the
 * close button do. Filter System v1.0 §5 says desktop click-outside *may*
 * close, and in the same breath that the "table remains usable for context" —
 * which only holds if clicking the table does not dismiss the panel. The
 * non-closing reading is the one §5's own sentence needs.
 *
 * Phone gets the modal treatment, because at that width there is no "beside".
 *
 * ## The live count is not decoration
 *
 * At every width the header shows the current match count. It is what makes
 * "live" legible while the panel covers part of the list — the number moves
 * even when the rows behind it are hidden. Without it, live filtering under an
 * overlay is invisible feedback.
 */

/** §20 — 180–240ms. `--dur-drawer` is 200ms; this must stay in step with it. */
const DRAWER_MS = 200
const phoneScrollLocks = new Set<string>()
let unlockedBodyOverflow = ''

/**
 * True when the OS asks for less motion.
 *
 * Read here as well as in CSS because the exit animation is unmounted on a
 * timer, and that timer has to collapse to zero for the same people the
 * `prefers-reduced-motion` block in `theme.css` has already opted out of the
 * animation. Otherwise the panel would sit there, motionless and still
 * on-screen, for 200ms after they closed it.
 */
/*
 * This was a private `prefersReducedMotion()` helper querying matchMedia
 * directly. `lib/device.ts:useCapability()` is the module that exists to
 * answer exactly this question, and it does so REACTIVELY — the private
 * version was read once per close, so a person who changed their motion
 * preference mid-session kept the old timer until a reload. Routed through the
 * hook below; the reasoning above about WHY the timer needs the value in JS
 * (rather than leaving it to the CSS block) still stands unchanged.
 */

export interface FilterDrawerProps {
  open: boolean
  onClose: () => void
  /** Stable DOM id so the invoking button's `aria-controls` can point at it. */
  id: string
  /** The rail's existing contents, unchanged. */
  children: ReactNode
  /**
   * Live match count. Renders in the header so the effect of a change is
   * visible even where the panel covers the list. `null` while loading.
   */
  title?: string
  description?: string
  keepMounted?: boolean
  resultCount?: number | null
  /** What is being counted — "rentals", "assets". Used in the header sentence. */
  noun?: string
  /** Number of active filters, for the header's Clear all. */
  activeCount?: number
  onClearAll?: () => void
  /** Panel width on desktop and tablet. */
  width?: number
  /** Desktop/tablet can be a Booqable-style in-flow rail; phone always remains a sheet. */
  desktopMode?: 'overlay' | 'rail'
  /** Optional grid placement when the rail participates in a page workspace. */
  railStyle?: CSSProperties
  /**
   * Which edge the panel comes from.
   *
   * Defaults to `'left'`, matching where filters already live in this app
   * (`SideRail` is `side="left"`). The uploaded Filter System v1.0 doc specifies
   * a right-side drawer throughout (§4, §5, §21) — that is a live disagreement,
   * flagged rather than silently resolved. Changing it is this one prop.
   */
  side?: 'left' | 'right'
  /**
   * §15's hybrid. Omit for live filtering (the default, and what was chosen for
   * every screen so far); pass this on a page where a query is expensive enough
   * that it should not run on every keystroke — Reports is the named case — and
   * the footer becomes `Apply Filters (n)` instead of Clear all.
   */
  apply?: { pendingCount: number; onApply: () => void } | undefined
  /**
   * Booqable standard dual-action footer:
   * Left = "Clear all", Right = "Apply" / "Show {N} Results".
   */
  standardFooter?: boolean
  onApply?: () => void
  applyLabel?: string
  /**
   * Portal overlay drawers to `document.body` so transformed page parents
   * (e.g. `.page-shell.animate-entrance`) cannot trap fixed positioning.
   * Defaults to true except in test runs (`import.meta.env.MODE === 'test'`).
   */
  portal?: boolean | undefined
}

export function FilterDrawer({
  open,
  onClose,
  id,
  children,
  title = 'Filters',
  description,
  keepMounted = false,
  resultCount = null,
  noun = 'results',
  activeCount = 0,
  onClearAll,
  width = 256,
  desktopMode = 'overlay',
  railStyle,
  side = 'left',
  apply,
  standardFooter,
  onApply,
  applyLabel,
  portal,
}: FilterDrawerProps) {
  const viewport = useViewport()
  const phone = viewport === 'phone'
  const rail = !phone && desktopMode === 'rail'
  // See the note above prefersReducedMotion's former home: the exit timer needs
  // this in JS, and useCapability keeps it reactive.
  const { reducedMotion } = useCapability()
  const panelRef = useRef<HTMLDivElement | null>(null)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const restoreFocusTo = useRef<HTMLElement | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const [headerBottom, setHeaderBottom] = useState<number | null>(null)

  /**
   * `open` is the caller's intent; this is what is on screen.
   *
   * They differ for exactly one window — the 200ms of the exit animation, when
   * the caller has said closed and the panel is still sliding out. Unmounting
   * on `open` alone is why a drawer that slides in usually vanishes instantly:
   * there is nothing left to animate.
   *
   * The unmount is a TIMER, not `animationend`. Under
   * `prefers-reduced-motion: reduce` the stylesheet sets `animation: none`
   * globally, the event never fires, and a panel waiting for it would never
   * close at all.
   */
  const [mounted, setMounted] = useState(open)
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
      return
    }
    if (!mounted) return
    setClosing(true)
    const ms = reducedMotion ? 0 : DRAWER_MS
    const t = window.setTimeout(() => {
      setMounted(false)
      setClosing(false)
    }, ms)
    return () => window.clearTimeout(t)
  }, [open, mounted, reducedMotion])

  useLayoutEffect(() => {
    if (!mounted || phone || rail) return
    const measureHeader = () => {
      const header = document.querySelector('.app-global-header')
      if (header) {
        const rect = header.getBoundingClientRect()
        setHeaderBottom(rect.bottom)
      }
    }
    measureHeader()
    const header = document.querySelector('.app-global-header')
    const observer = header && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(measureHeader) : null
    if (header && observer) observer.observe(header)
    window.addEventListener('resize', measureHeader)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measureHeader)
    }
  }, [mounted, phone, rail])

  // Keep exit animation visible but remove the closing surface from keyboard
  // navigation and pointer interaction immediately. Native inert also covers
  // arbitrary controls supplied by individual pages.
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    if (!open) wrapper.setAttribute('inert', '')
    else wrapper.removeAttribute('inert')
  }, [open, mounted, rail])

  useEffect(() => {
    if (!open) return
    restoreFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      if (phone && e.key === 'Tab' && panelRef.current) {
        const focusable = [...panelRef.current.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]')]
          .filter((element) => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0)
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (!first || !last) {
          e.preventDefault()
          panelRef.current.focus()
        } else if (!panelRef.current.contains(document.activeElement)) {
          e.preventDefault()
          ;(e.shiftKey ? last : first).focus()
        } else if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panelRef.current)) {
          e.preventDefault()
          first.focus()
        }
      }
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)

    // Scroll lock ONLY on phone. On desktop the user must still be able to
    // scroll the list they are filtering while the panel is open.
    if (phone) {
      if (phoneScrollLocks.size === 0) unlockedBodyOverflow = document.body.style.overflow
      phoneScrollLocks.add(id)
      document.body.style.overflow = 'hidden'
    }

    const raf = window.requestAnimationFrame(() => panelRef.current?.focus())

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (phone) {
        phoneScrollLocks.delete(id)
        if (phoneScrollLocks.size === 0) document.body.style.overflow = unlockedBodyOverflow
      }
      window.cancelAnimationFrame(raf)
      if (restoreFocusTo.current?.isConnected) restoreFocusTo.current.focus()
    }
  }, [open, phone, id])

  useEffect(() => {
    if (!open) return
    const opened = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; side: string }>).detail
      if ((viewport !== 'desktop' || detail.side === side) && detail.id !== id) closeRef.current()
    }
    window.dispatchEvent(new CustomEvent('babin:side-drawer-open', { detail: { id, side } }))
    window.addEventListener('babin:side-drawer-open', opened)
    return () => window.removeEventListener('babin:side-drawer-open', opened)
  }, [open, side, id, viewport])

  // Slide, don't cover: while the drawer is open on desktop/tablet the workspace
  // makes room for it (padding transition in ui-v2.css), so nothing hides behind it.
  const pushing = mounted && !phone && !rail && open
  useEffect(() => {
    if (!pushing) return
    const root = document.documentElement
    const property = side === 'left' ? '--filter-drawer-w' : '--information-drawer-w'
    const owner = `data-${side}-drawer-owner`
    root.setAttribute(owner, id)
    root.style.setProperty(property, `${width}px`)
    return () => {
      if (root.getAttribute(owner) === id) {
        root.style.removeProperty(property)
        root.removeAttribute(owner)
      }
    }
  }, [pushing, width, side, id])

  if (!mounted && !keepMounted) return null

  const headingId = `${id}-title`
  const enter = phone ? 'drawer-in-up' : side === 'left' ? 'drawer-in-left' : 'drawer-in-right'
  const exit = phone ? 'drawer-out-down' : side === 'left' ? 'drawer-out-left' : 'drawer-out-right'

  const content = (
    <div
      ref={wrapperRef}
      className={rail ? 'filter-rail' : 'filter-overlay'}
      hidden={!mounted}
      aria-hidden={!open ? true : undefined}
      style={rail
        ? {
            position: 'sticky',
            top: 'calc(var(--header-h) + var(--sp-md))',
            width,
            maxWidth: '30vw',
            height: 'calc(100dvh - var(--header-h) - (2 * var(--sp-md)))',
            minHeight: 360,
            alignSelf: 'start',
            zIndex: 10,
            overflow: 'hidden',
            ...railStyle,
          }
        : {
            position: 'fixed',
            inset: 0,
            top: phone
              ? 0
              : headerBottom !== null
                ? `${headerBottom}px`
                : 'var(--header-h)',
            left: !phone && side === 'left' ? 'var(--shell-nav-w, var(--app-sidebar-width, 256px))' : 0,
            right: 0,
            bottom: 0,
            zIndex: 'var(--z-drawer, 1350)' as unknown as number,
            display: mounted ? 'flex' : 'none',
            alignItems: phone ? 'flex-end' : 'stretch',
            justifyContent: phone ? 'center' : side === 'left' ? 'flex-start' : 'flex-end',
            pointerEvents: phone && open ? 'auto' : 'none',
            overflow: 'hidden',
          }}
    >
      {/* Scrim on phone only — see the header note. */}
      {phone && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(0,0,0,0.45)',
            animation: `${closing ? 'scrim-out' : 'scrim-in'} var(--dur-drawer) ease-out both`,
          }}
          onClick={open ? onClose : undefined}
          aria-hidden="true"
        />
      )}

      <div
        ref={panelRef}
        role={!mounted ? undefined : rail ? 'region' : 'dialog'}
        // Not `aria-modal` on desktop: the page behind genuinely stays usable,
        // and claiming otherwise would tell a screen reader the opposite.
        {...(phone && open && mounted ? { 'aria-modal': true } : {})}
        aria-labelledby={headingId}
        id={id}
        tabIndex={-1}
        style={{
          position: 'relative',
          zIndex: 1,
          pointerEvents: open ? 'auto' : 'none',
          width: rail
            ? '100%'
            : phone
              ? '100%'
              : `min(${width}px, calc(100vw - var(--shell-nav-w, var(--app-sidebar-width, 256px))))`,
          maxHeight: phone ? '85dvh' : 'none',
          // Full height on desktop so the scroll lives INSIDE the body and the
          // Clear all footer stays pinned rather than scrolling away.
          height: rail ? '100%' : phone ? 'auto' : '100%',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--surface)',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          borderLeft: phone || side === 'left' ? 'none' : '1px solid var(--border)',
          borderRight: rail ? '1px solid var(--border)' : phone || side === 'right' ? 'none' : '1px solid var(--border)',
          borderTop: phone ? '1px solid var(--border)' : 'none',
          borderRadius: phone ? 'var(--r-modal) var(--r-modal) 0 0' : 0,
          boxShadow: rail
            ? 'none'
            : phone
              ? 'var(--shadow-modal)'
              : side === 'left'
                ? '10px 0 28px color-mix(in srgb, var(--text) 8%, transparent)'
                : '-10px 0 28px color-mix(in srgb, var(--text) 8%, transparent)',
          outline: 'none',
          // §20. `both` holds the last frame, so a panel mid-exit stays off the
          // edge for the rest of its timer instead of snapping back into view.
          animation: `${closing ? exit : enter} var(--dur-drawer) ease-out both`,
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'var(--sp-md)',
            padding: '10px 16px',
            minHeight: 'var(--header-h, 59px)',
            boxSizing: 'border-box',
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface)',
            flexShrink: 0,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <h2 id={headingId} style={{ margin: 0, fontSize: 'var(--t-h3)', fontWeight: 700, color: 'var(--text)' }}>
              {title}
            </h2>
            {/* The live count. Updates on every change, which is what makes
                live filtering legible while this panel covers the list. */}
            <p aria-live="polite" style={{ margin: '3px 0 0', fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
              {description ?? (resultCount === null ? 'Counting…' : `${resultCount} ${noun}`)}
            </p>
          </div>
          <button
            type="button"
            className="press"
            onClick={onClose}
            aria-label={`Close ${title.toLowerCase()}`}
            style={{
              border: '1px solid transparent',
              background: 'transparent',
              color: 'var(--muted)',
              cursor: 'pointer',
              minWidth: 44,
              minHeight: 44,
              display: 'grid',
              placeItems: 'center',
              borderRadius: 'var(--r-btn)',
              outline: 'none',
            }}
            onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
            onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
          >
            <Icon name="close" size={16} />
          </button>
        </header>

        {/*
          Its own scroll, and `overscroll-behavior: contain` so reaching the end
          of this list does NOT start scrolling the results behind it. That is
          what "scroll to a specific place" needs: hovering the panel scrolls
          the panel, hovering the list scrolls the list, and neither steals the
          other's wheel.
        */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overflowX: 'hidden',
            overscrollBehavior: 'contain',
            padding: '14px 12px',
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr)',
            alignContent: 'start',
            gap: 'var(--sp-md)',
          }}
        >
          {children}
        </div>

        {standardFooter || onApply ? (
          <footer
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'stretch',
              justifyContent: 'space-between',
              gap: 'var(--sp-sm)',
              padding: phone ? '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))' : '12px 16px',
              borderTop: '1px solid var(--border)',
              flexShrink: 0,
              background: 'var(--surface)',
            }}
          >
            <button
              type="button"
              className="tap"
              onClick={onClearAll}
              disabled={!onClearAll || activeCount === 0}
              style={{
                flex: '1 1 100px',
                minWidth: 0,
                minHeight: 44,
                padding: '8px 12px',
                overflowWrap: 'anywhere',
                borderRadius: 'var(--r-btn)',
                border: '1px solid var(--border)',
                background: 'transparent',
                color: activeCount > 0 ? 'var(--text)' : 'var(--muted)',
                fontFamily: 'inherit',
                fontSize: 'var(--t-ui)',
                fontWeight: 600,
                cursor: activeCount > 0 ? 'pointer' : 'not-allowed',
                opacity: activeCount > 0 ? 1 : 0.45,
                outline: 'none',
              }}
              onFocus={(e) => { if (!e.currentTarget.disabled) { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}}
              onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
            >
              Clear all {activeCount > 0 ? `(${activeCount})` : ''}
            </button>
            <button
              type="button"
              className="press tap"
              onClick={onApply ?? onClose}
              style={{
                flex: '1 1 120px',
                minWidth: 0,
                minHeight: 44,
                padding: '8px 14px',
                overflowWrap: 'anywhere',
                borderRadius: 'var(--r-btn)',
                border: '1px solid transparent',
                background: 'var(--primary)',
                color: 'var(--on-brand)',
                fontFamily: 'inherit',
                fontSize: 'var(--t-ui)',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                outline: 'none',
              }}
              onFocus={(e) => { e.currentTarget.style.outline = '2px solid var(--input-focus)'; e.currentTarget.style.outlineOffset = '2px'; }}
              onBlur={(e) => { e.currentTarget.style.outline = 'none'; }}
            >
              {applyLabel ?? (resultCount !== null && resultCount !== undefined ? `Show ${resultCount} Results` : 'Apply')}
            </button>
          </footer>
        ) : apply ? (
          <footer
            style={{
              padding: phone ? '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))' : '12px 16px',
              borderTop: '1px solid var(--border)',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={apply.onApply}
              disabled={apply.pendingCount === 0}
              style={{
                width: '100%',
                minHeight: 44,
                borderRadius: 'var(--r-btn)',
                border: '1px solid transparent',
                background: apply.pendingCount === 0 ? 'var(--disabled)' : 'var(--primary)',
                color: apply.pendingCount === 0 ? 'var(--muted)' : 'var(--on-brand)',
                fontFamily: 'inherit',
                fontWeight: 700,
                cursor: apply.pendingCount === 0 ? 'not-allowed' : 'pointer',
              }}
            >
              {apply.pendingCount === 0 ? 'No unapplied changes' : `Apply Filters (${apply.pendingCount})`}
            </button>
          </footer>
        ) : (
          activeCount > 0 &&
          onClearAll && (
            <footer
              style={{
                padding: phone ? '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))' : '12px 16px',
                borderTop: '1px solid var(--border)',
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                onClick={onClearAll}
                style={{
                  width: '100%',
                  minHeight: 44,
                  borderRadius: 'var(--r-btn)',
                  border: '1px solid var(--border)',
                  background: 'transparent',
                  color: 'var(--text)',
                  fontFamily: 'inherit',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Clear all {activeCount} filter{activeCount === 1 ? '' : 's'}
              </button>
            </footer>
          )
        )}
      </div>
    </div>
  )

  const shouldPortal = !rail && (portal ?? (import.meta.env.MODE !== 'test'))
  return shouldPortal && typeof document !== 'undefined' ? createPortal(content, document.body) : content
}

/**
 * The toolbar control that opens the drawer.
 *
 * The count badge is load-bearing, not ornament: with the panel closed and the
 * rail gone, this badge is the ONLY thing telling a user their list is
 * narrowed. Without it, someone returns to a page whose filters persisted from
 * last visit, sees four rows, and concludes the data is missing.
 */
/**
 * The page's filter-panel toggle. It belongs to the page as a whole, so by
 * default it renders in the global header beside the page name (8 Oct 2026,
 * RULINGS-2026-10-08.md) — every page that uses it moves there with no change of
 * its own. `inHeader={false}` keeps it where it is written, for a toggle inside
 * an overlay that covers the header (Calendar's full view). Outside the app
 * shell (tests, embeds) it falls back to rendering in place.
 */
export function FilterButton({
  inHeader = true,
  ...props
}: FilterButtonProps & { inHeader?: boolean }) {
  return inHeader ? <WorkspaceHeaderActions><FilterToggle {...props} /></WorkspaceHeaderActions> : <FilterToggle {...props} />
}

interface FilterButtonProps {
  onClick: () => void
  activeCount?: number
  controls: string
  expanded: boolean
  label?: string
}

function FilterToggle({
  onClick,
  activeCount = 0,
  controls,
  expanded,
  label = 'Filters',
}: FilterButtonProps) {
  return (
    <button
      type="button"
      className="press"
      onClick={onClick}
      aria-controls={controls}
      aria-expanded={expanded}
      aria-label={`${expanded ? 'Hide' : 'Show'} ${label.toLowerCase()} panel${activeCount > 0 ? `, ${activeCount} active` : ''}`}
      title={`${expanded ? 'Hide' : 'Show'} ${label.toLowerCase()} panel`}
      style={{
        position: 'relative',
        display: 'inline-grid',
        placeItems: 'center',
        minWidth: 44,
        minHeight: 44,
        width: 44,
        height: 44,
        padding: 0,
        borderRadius: 'var(--r-btn)',
        border: `1px solid ${expanded || activeCount > 0 ? 'var(--primary)' : 'var(--btn-secondary-border)'}`,
        background: expanded ? 'var(--select-bg)' : 'transparent',
        color: expanded ? 'var(--select-fg)' : activeCount > 0 ? 'var(--primary-text)' : 'var(--text)',
        fontFamily: 'inherit',
        fontSize: 'var(--t-ui)',
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      <Icon name="filters" size={20} />
      {activeCount > 0 && (
        <span
          className="figure"
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -5,
            right: -5,
            display: 'inline-grid',
            placeItems: 'center',
            minWidth: 18,
            height: 18,
            padding: '0 4px',
            borderRadius: 'var(--r-badge)',
            background: 'var(--primary)',
            color: 'var(--on-brand)',
            fontSize: 'var(--t-meta)',
            fontWeight: 700,
          }}
        >
          {activeCount}
        </span>
      )}
    </button>
  )
}

/**
 * A row of removable chips showing which filters are currently on.
 *
 * This is the other half of hiding the rail. A count badge says *how many*
 * filters are active; this says *which*, and lets one be dropped without
 * reopening the panel. It renders nothing when no filter is active, so it costs
 * zero height on an unfiltered page — which is the state most pages are in most
 * of the time.
 */
export interface ActiveFilter {
  /** Stable key, e.g. `stage:Booked`. */
  key: string
  /** What the user reads — "Stage: Booked". */
  label: string
  onRemove: () => void
}

/**
 * Every item in the strip paints at this height — the chips, `+N more` and
 * `Clear all` alike. It is a named constant because the row gap below is
 * derived from it, so the two cannot drift apart.
 */
const CHIP_H = 28

export function ActiveFilterChips({
  filters,
  onClearAll,
  /** §8 — show this many, then a "+N more" that reveals the rest. */
  maxVisible = 4,
}: {
  filters: readonly ActiveFilter[]
  onClearAll?: () => void
  maxVisible?: number
}) {
  const listId = useId()
  const [expanded, setExpanded] = useState(false)
  if (filters.length === 0) return null

  // §8 — "do not allow active chips to destroy the toolbar layout". Wrapping to
  // three rows pushes the table down as far as the old rail pushed it sideways.
  const overflow = filters.length - maxVisible
  const shown = expanded || overflow <= 0 ? filters : filters.slice(0, maxVisible)

  return (
    <div
      role="list"
      aria-label="Active filters"
      id={listId}
      /*
        THE GAP IS THE HIT-AREA DECISION. `gap: 6` on both axes is what made
        this strip the one place a `.tap` target could not be granted, so the
        two axes are now set separately and each number is derived, not chosen.

        ROW GAP — `--tap` minus the chip height. Every item here paints at
        CHIP_H and every hit area is `--tap` tall and centred on its item, so
        two items stacked by a wrap sit (CHIP_H + rowGap) apart centre to
        centre. Below `--tap` those targets OVERLAP, and the one later in the
        DOM — the LOWER row — wins the tap: the second row silently removes the
        first row's filter. At 6px that overlap was 10px tall and live (the
        hand-rolled 44×44 span this replaced had the identical geometry, so it
        is not a regression of the `.tap` pass — it is older than it). Setting
        the gap to `--tap - CHIP_H` puts the centres exactly `--tap` apart, so
        the targets meet edge to edge and never overlap. Written as a calc so a
        future change to the 44px floor moves this with it; see TouchTarget.tsx,
        whose ⚠ block names the row-above/row-below axis this is an instance of.

        COLUMN GAP — the remove glyph is 20px with 4px of chip padding to its
        right, so its `--tap`-wide target overhangs the chip's right edge by
        (44/2 - 20/2 - 4) = 8px. At `gap: 6` two of those pixels landed on the
        NEXT chip, and an absolutely-positioned ::after wins the hit test over a
        static sibling — so a tap on the next chip's leading padding removed the
        PREVIOUS chip's filter. 8px puts the whole overhang in the gutter, where
        it belongs. The chips' own remove targets stay far apart horizontally
        (a chip is never narrower than ~80px), so nothing else on this axis is
        at risk, and 2px of extra gutter costs the toolbar nothing.
      */
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        rowGap: `calc(var(--tap) - ${CHIP_H}px)`,
        columnGap: 8,
        alignItems: 'center',
      }}
    >
      {shown.map((f) => (
        <span
          key={f.key}
          role="listitem"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            height: CHIP_H,
            padding: '0 4px 0 10px',
            borderRadius: 'var(--r-badge)',
            border: 'none',
            background: 'var(--select-bg)',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            color: 'var(--select-fg)',
          }}
        >
          {f.label}
          {/* The glyph stays 20px because its chip is only 28px tall — a target
              painted at the full touch minimum would stand taller than its own
              parent and burst the row. §5 sanctions exactly this trade: keep the
              paint compact, extend the hit area underneath it, because the law
              is the hit area and not the paint.

              This used to carry its own hand-rolled `aria-hidden` span holding a
              literal 44×44. That worked — a plain descendant with default
              pointer-events is genuinely part of the button's hit region — but it
              was a private copy of a rule that now has one home in `theme.css`,
              and it hard-coded the number `--tap` owns. `.tap` brings its own
              `position: relative`, so the inline one left with the span. */}
          <button
            type="button"
            className="tap"
            onClick={f.onRemove}
            aria-label={`Remove filter ${f.label}`}
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 20,
              border: 'none',
              borderRadius: 'var(--r-badge)',
              background: 'transparent',
              color: 'var(--text2)',
              cursor: 'pointer',
            }}
          >
            <Icon name="close" size={12} />
          </button>
        </span>
      ))}

      {overflow > 0 && (
        /* Both this and `Clear all` paint at CHIP_H so the strip stays one
           optical line, and both now carry `.tap`, which the row gap above
           finally makes safe. Neither grows sideways: `.tap::after` is
           `max(100%, var(--tap))` wide and the shortest label these ever render
           ("+1 more", seven glyphs at `--t-meta`/600 inside 20px of padding)
           measures ~65px, so the pseudo-element matches its own box on X and
           only the height moves. That is why these two could not simply be
           granted targets in the hit-area pass: the constraint was never their
           width — it was the row above and the row below. */
        <button
          type="button"
          className="tap"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls={listId}
          style={{
            height: CHIP_H,
            padding: '0 10px',
            borderRadius: 'var(--r-badge)',
            border: '1px dashed var(--border)',
            background: 'transparent',
            color: 'var(--text2)',
            fontFamily: 'inherit',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {expanded ? 'Show fewer' : `+${overflow} more`}
        </button>
      )}

      {onClearAll && (
        <button
          type="button"
          className="tap"
          onClick={onClearAll}
          style={{
            height: CHIP_H,
            padding: '0 10px',
            borderRadius: 'var(--r-badge)',
            border: 'none',
            background: 'transparent',
            color: 'var(--text2)',
            fontFamily: 'inherit',
            fontSize: 'var(--t-meta)',
            fontWeight: 600,
            textDecoration: 'underline',
            cursor: 'pointer',
          }}
        >
          Clear all
        </button>
      )}
    </div>
  )
}

export interface FilterOption {
  value: string
  /** Defaults to `value`. */
  label?: string
  /**
   * §10 — how many rows this option would leave. `undefined` means the page has
   * not asked for facet counts; `null` means it asked and they have not landed
   * yet, which renders as a dash rather than as a zero. A zero and an unknown
   * must not look the same: one says "clicking this empties the list", the
   * other says "we do not know yet".
   */
  count?: number | null | undefined
}

/**
 * One filter group: a labelled list of checkboxes.
 *
 * ## §9 · the search box appears, it is not always there
 *
 * A search field over six stages is furniture — it costs a row of height and a
 * tab stop to filter a list you can already read in one glance. Over 40 product
 * categories it is the only way to reach the one you want. So it appears at
 * `searchFrom` options and not before, which is what "only earns its place on
 * Inventory and Reports" means in code.
 *
 * The search narrows the OPTIONS, never the rows. It is a client-side match
 * over a list already in hand — no query, no debounce, nothing to get wrong.
 *
 * ## §10 · counts sit beside the option, and they are computed without it
 *
 * `☑ Open 45` is the difference between filtering and guessing. The count for
 * each option must be computed with THIS group's own selection dropped —
 * otherwise ticking Open drives every sibling to 0 and the group can never be
 * widened, only narrowed. `facetCounts.ts` is where that happens; this
 * component only draws what it is handed.
 */
export function FilterOptionList({
  label,
  options,
  selected,
  onToggle,
  searchFrom = 8,
  countsLoading = false,
}: {
  label: string
  options: readonly FilterOption[]
  selected: readonly string[]
  onToggle: (value: string) => void
  /** Show the §9 search box once the group has at least this many options. */
  searchFrom?: number
  /** Render every count as "—" while a facet query is in flight. */
  countsLoading?: boolean
}) {
  const [term, setTerm] = useState('')
  const searchId = useId()
  const groupId = useId()

  const searchable = options.length >= searchFrom
  const shown = useMemo(() => {
    const t = term.trim().toLowerCase()
    if (!t) return options
    return options.filter((o) => (o.label ?? o.value).toLowerCase().includes(t))
  }, [options, term])

  const chosen = useMemo(() => new Set(selected), [selected])

  return (
    <fieldset style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }} aria-describedby={groupId}>
      <legend
        id={groupId}
        style={{ padding: 0, fontSize: 'var(--t-meta)', fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}
      >
        {label}
      </legend>

      {searchable && (
        <input
          id={searchId}
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={`Search ${label.toLowerCase()}`}
          aria-label={`Search within ${label}`}
          /*
            36 -> `--tap`. This one is the easy half of the pair: the input is
            `width: 100%` in a single-column fieldset, so it has no horizontal
            neighbour, and the 6px `marginBottom` plus the option grid's own
            44px rows keep the next control a full row away. The box itself
            grows, so there is no pseudo-element to overhang anything — the
            overlap axis that governs the chip strip above does not exist here.
            Same bargain as the option rows below: a filter panel is not dense
            enough to earn §5's compact exception, and the drawer body scrolls.
          */
          style={{
            width: '100%',
            minHeight: 'var(--tap)',
            marginBottom: 6,
            padding: '0 10px',
            borderRadius: 'var(--r-input)',
            border: '1px solid var(--border)',
            background: 'var(--card2)',
            color: 'var(--text)',
            fontFamily: 'inherit',
            fontSize: 'var(--t-meta)',
          }}
        />
      )}

      {shown.length === 0 ? (
        <p style={{ margin: '4px 0', fontSize: 'var(--t-meta)', color: 'var(--muted)' }}>
          No {label.toLowerCase()} matches “{term}”.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 2 }}>
          {shown.map((o) => {
            const text = o.label ?? o.value
            const on = chosen.has(o.value)
            return (
              /*
                The ROW grows to the touch minimum; the checkbox stays 16px.
                A label forwards its clicks to the control it wraps, so the whole
                strip — box, option name and facet count — is one target, and we
                get there without the grotesquerie of a 44px native checkbox.
                Same bargain the packing, handover and reset card rows already
                make.

                36px was simply short of the line. Nothing about a filter panel
                is dense enough to earn §5's compact exception, and the drawer
                body scrolls on its own axis, so the extra height per option
                costs a little scroll rather than a clipped option. The rows are
                real boxes in a grid, not pseudo-elements, so growing them pushes
                their neighbours apart instead of overlapping them.
              */
              <label
                key={o.value}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  minHeight: 44,
                  padding: '0 8px',
                  borderRadius: 'var(--r-sm)',
                  cursor: 'pointer',
                  fontSize: 'var(--t-meta)',
                  color: 'var(--text)',
                  background: on ? 'var(--hover-card)' : 'transparent',
                }}
              >
                <input
                  type="checkbox"
                  aria-label={`Filter by ${text}`}
                  checked={on}
                  onChange={() => onToggle(o.value)}
                  style={{ width: 16, height: 16, flexShrink: 0, accentColor: 'var(--fs-accent, var(--select-bg))' }}
                />
                <span style={{ flex: 1, minWidth: 0, fontWeight: on ? 700 : 400 }}>{text}</span>
                {o.count !== undefined && (
                  <span
                    className="figure"
                    style={{ fontSize: 'var(--t-meta)', color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}
                  >
                    {countsLoading || o.count === null ? '—' : o.count}
                  </span>
                )}
              </label>
            )
          })}
        </div>
      )}
    </fieldset>
  )
}

/** Shared by callers that lay their own controls out inside the drawer. */
export const filterGroupStyle: CSSProperties = { display: 'grid', gap: 'var(--sp-md)', alignContent: 'start' }

/**
 * # FilterSection — Collapsible Filter Group
 *
 * A standardized Booqable-style accordion section inside the Filter Drawer:
 * - 44px hit-target header button (`tap` class, Law 15)
 * - Accessible disclosure with `aria-expanded` and `aria-controls`
 * - Title + optional badge on the left, chevron ˅/˄ on the right
 * - Supports controlled (`isOpen` + `onToggle`) or uncontrolled (`defaultOpen`) states
 * - Persists clean spacing and visual separation
 */
export interface FilterSectionProps {
  title: string
  defaultOpen?: boolean
  isOpen?: boolean
  onToggle?: () => void
  badge?: ReactNode
  action?: ReactNode
  children: ReactNode
  id?: string
}

const SECTION_ACCENTS = ['#2456d6', '#0f7a55', '#a15c00', '#b23a6b', '#6b4bd1', '#0b7285'] as const

/** A stable colour per section title, so "Date range" is the same colour on every page. */
function sectionAccent(title: string): string {
  let h = 0
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return SECTION_ACCENTS[h % SECTION_ACCENTS.length] as string
}

export function FilterSection({
  title,
  defaultOpen = true,
  isOpen,
  onToggle,
  badge,
  action,
  children,
  id,
}: FilterSectionProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen)
  const isControlled = isOpen !== undefined
  const open = isControlled ? isOpen : internalOpen
  const toggle = isControlled ? (onToggle ?? (() => {})) : () => setInternalOpen((o) => !o)
  const generatedId = useId()
  const sectionId = id ?? generatedId
  const contentId = `${sectionId}-content`

  return (
    <section
      className="filter-section"
      aria-labelledby={`${sectionId}-heading`}
      style={{
        ['--fs-accent' as string]: sectionAccent(title),
        borderLeft: '4px solid var(--fs-accent)',
        borderBottom: '1px solid var(--border)',
        borderRadius: 'var(--r-sm)',
        padding: open ? '0 0 var(--sp-md) 8px' : '0 0 0 8px',
        marginBottom: 'var(--sp-xs)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 'var(--tap)',
        }}
      >
        <button
          type="button"
          id={`${sectionId}-heading`}
          className="tap"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={contentId}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flex: 1,
            minHeight: 'var(--tap)',
            padding: '0 4px',
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            textAlign: 'left',
            fontFamily: 'inherit',
          }}
        >
          <span
            style={{
              fontSize: 'var(--t-ui)',
              fontWeight: 700,
              color: 'var(--text)',
              letterSpacing: '-0.01em',
            }}
          >
            {title}
          </span>
          {badge && (
            <span style={{ display: 'inline-flex', alignItems: 'center' }}>
              {badge}
            </span>
          )}
          {/* One full-width, 44px disclosure target: no duplicate chevron tab stop. */}
          <span aria-hidden="true" style={{ marginLeft: 'auto', display: 'inline-flex', color: 'var(--muted)', flexShrink: 0 }}>
            <Icon name={open ? 'chevron_up' : 'chevron_down'} size={16} />
          </span>
        </button>

        {action && (
          <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            {action}
          </div>
        )}
      </div>

      {open && (
        <div id={contentId} style={{ paddingTop: 'var(--sp-xs)' }}>
          {children}
        </div>
      )}
    </section>
  )
}
