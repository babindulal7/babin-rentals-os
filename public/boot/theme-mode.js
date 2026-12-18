/* Pre-paint script, moved out of index.html so the CSP can drop
   'unsafe-inline' for scripts (bug-review 2026-12-15 #36). Why it runs before
   first paint is in the comment above its <script> tag in index.html. Served
   as-is from public/, never bundled, and loaded as a classic blocking script
   so it still runs before first paint. ES5 only. */
(function () {
  /* Same guard, same reason as --ui-scale above. An unreadable store
     resolves to 'light', which is what an unset user already gets, so a
     Lockdown-Mode iPad opens on the intended default rather than on
     nothing at all. */
  var mode = null
  try {
    mode = localStorage.getItem('br-theme-mode')
  } catch (e) {
    /* No storage — fall through to the 'light' default below. */
  }
  // DESIGN_DIRECTION_SPEC_v4.2 §2.1 — LIGHT is the in-app default,
  // superseding v4.1's dark-first ruling. The unset branch must agree
  // with lib/theme.tsx (which also resolves an unset user to 'light'),
  // or a first-time visitor gets one painted frame of the wrong theme
  // before React corrects it. 'system' is still honoured for anyone who
  // chose it explicitly; the per-user toggle persists either way.
  // RULING 2026-10-13: 'glass' paints as dark + the glass style layer;
  // 'high-contrast' is honoured here too (it fell through to 'light').
  // 'glass-light' paints as light + the same glass layer (frosted).
  if (mode === 'glass' || mode === 'glass-light') document.documentElement.setAttribute('data-style', 'glass')
  var resolved =
    mode === 'glass'
      ? 'dark'
      : mode === 'glass-light'
      ? 'light'
      : mode === 'dark' || mode === 'light' || mode === 'high-contrast'
      ? mode
      : mode === 'system'
        ? window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : 'light'
  document.documentElement.setAttribute('data-theme', resolved)
})()
