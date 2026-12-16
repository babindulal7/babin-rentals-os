/* Pre-paint script, moved out of index.html so the CSP can drop
   'unsafe-inline' for scripts (bug-review 2026-12-15 #36). Why it runs before
   first paint is in the comment above its <script> tag in index.html. Served
   as-is from public/, never bundled, and loaded as a classic blocking script
   so it still runs before first paint. ES5 only. */
(function () {
  /* try/catch, because reading localStorage is not a safe operation on
     WebKit. Safari THROWS SecurityError on the property access itself
     under Lockdown Mode, with "Block All Cookies" set, and in some
     Private Browsing configurations — where Chrome merely returns null.
     Unguarded, that threw here, before first paint, and took the theme
     and viewport scripts below with it on exactly the Apple devices the
     app failed on. The fallback is the same value an unset user gets. */
  var v = null
  try {
    v = localStorage.getItem('br-text-size')
  } catch (e) {
    /* No storage: use the default scale rather than no scale. */
  }
  var s = v === 'compact' ? 0.9 : v === 'large' ? 1.15 : 1
  document.documentElement.style.setProperty('--ui-scale', String(s))
})()
