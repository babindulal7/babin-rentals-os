/* Pre-paint script, moved out of index.html so the CSP can drop
   'unsafe-inline' for scripts (bug-review 2026-12-15 #36). Why it runs before
   first paint is in the comment above its <script> tag in index.html. Served
   as-is from public/, never bundled, and loaded as a classic blocking script
   so it still runs before first paint. ES5 only. */
(function () {
  function band() {
    var w = window.innerWidth
    return w < 768 ? 'phone' : w < 1280 ? 'tablet' : 'desktop'
  }
  var el = document.documentElement
  el.setAttribute('data-vp', band())
  // Keep it truthful when a window is dragged across a threshold or a
  // tablet rotates. matchMedia, not resize: it fires only when a
  // threshold is actually crossed, not on every pixel of a drag.
  if (window.matchMedia) {
    var sync = function () { el.setAttribute('data-vp', band()) }
    /* `MediaQueryList.addEventListener` is Safari 14+. On 13 and earlier
       only the deprecated `addListener` exists, and calling the modern
       one there throws — which, unguarded and before first paint, is a
       blank page on an older iPad rather than a stale `data-vp`. */
    var bind = function (q) {
      var mq = window.matchMedia(q)
      if (mq.addEventListener) mq.addEventListener('change', sync)
      else if (mq.addListener) mq.addListener(sync)
    }
    try {
      bind('(max-width: 767px)')
      bind('(min-width: 1280px)')
    } catch (e) {
      /* Band stays at whatever the first paint resolved; device.ts
         corrects it on mount. Never worth a white screen. */
    }
  }
})()
