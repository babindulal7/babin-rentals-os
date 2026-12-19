/* Pre-paint script, moved out of index.html so the CSP can drop
   'unsafe-inline' for scripts (bug-review 2026-12-15 #36). Why it runs before
   first paint is in the comment above its <script> tag in index.html. Served
   as-is from public/, never bundled, and loaded as a classic blocking script
   so it still runs before first paint. ES5 only. */
(function () {
  var d = null
  try {
    d = localStorage.getItem('br-display-density')
  } catch (e) {}
  if (!d) {
    d = window.innerWidth <= 768 ? 'comfortable' : 'compact'
  }
  document.documentElement.setAttribute('data-density', d)
})()
