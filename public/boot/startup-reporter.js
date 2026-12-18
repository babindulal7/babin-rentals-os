/* Moved out of index.html so the CSP can drop 'unsafe-inline' for scripts
   (bug-review 2026-12-15 #36). The reason this exists, and why it is ES5,
   is in the comment above its <script> tag in index.html. Served as-is from
   public/, never bundled: it must run on engines too old for the bundle.
   Body taken from main's a830628 (boot fallback paints fatal failures). */
(function () {
  var shown = false
  /* The first failure of any kind: console detail, and the watchdog's copy. */
  var first = null
  /* A failure that by itself means the app cannot start. Paints at once. */
  var fatal = null
  /* What the watchdog reports when nothing failed at all: the silent case. */
  var SILENT = { kind: 'The app did not start', msg: 'No error was reported, and nothing rendered.', where: '' }

  /*
    ⛔ The first cut of this called show() straight from the handlers, and
    that was worse than the bug it reported: `vite preview` fails to
    register the service worker, which surfaces as an unhandled REJECTION
    during load, so the reporter wiped #root while React was still
    mounting into it — and React then threw
    `insertBefore ... not a child of this node` from vendor-react. A
    perfectly healthy app was blanked by its own error screen.

    So the rule is: this reporter speaks ONLY for a page that never
    started. Only a failure that stops the app outright paints at once:
    the app's own module script failing to load. Everything else (a
    failed SW registration, a lazy chunk that 404s later, an error inside
    a mounted app) is kept for the console and left to the app's own
    ErrorBoundary. A page that is merely slow is not a failed page, so
    only the 25 second watchdog paints for one whose #root is still empty.
  */
  function paintIfDead(why) {
    if (shown) return
    var root = document.getElementById('root')
    if (root && root.childElementCount > 0) return /* it started — say nothing */
    shown = true
    render(root || document.body, why)
  }

  /* Kept for the console. Never paints by itself. */
  function remember(kind, msg, where) {
    if (!first) first = { kind: kind, msg: msg, where: where }
  }

  /* Paints now, while #root is still empty. */
  function fatalFailure(kind, msg, where) {
    if (!fatal) fatal = { kind: kind, msg: msg, where: where }
    paintIfDead(fatal)
  }

  function render(root, e) {
    /* The details go to the console only. The page itself carries plain,
       client-facing words and no developer copy or browser details. */
    try {
      console.error('Babin Rentals did not start: ' + e.kind + ': ' + e.msg + (e.where ? ' ' + e.where : ''))
      console.error('User agent: ' + navigator.userAgent)
    } catch (err) {
      /* No console is not a reason to hide the page message below. */
    }
    try {
      root.innerHTML =
        '<div style="font:14px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;' +
        'max-width:640px;margin:8vh auto;padding:20px;color:#1b1b1b">' +
        '<h1 style="font-size:19px;margin:0 0 10px">This page could not open</h1>' +
        '<p style="margin:0;color:#555">' +
        'Refresh the page to try again. If it still does not open, contact Babin Rentals.</p>' +
        '</div>'
    } catch (err) {
      /* Last resort: if even that failed, at least stop showing nothing. */
      document.title = 'This page could not open'
    }
  }
  window.addEventListener('error', function (e) {
    /* A failed <script>/<link> fires an error event with no `message`;
       those are the chunk 404s, and they matter as much as a throw. */
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
      var src = e.target.src || e.target.href
      /* Only the app's own module script stops the app outright. The Vite dev
         client is a separate module, and its failure is transient. */
      if (e.target.tagName === 'SCRIPT' && e.target.type === 'module' && src.indexOf('/@vite/client') === -1) {
        fatalFailure('Failed to load', src, '')
      } else {
        remember('Failed to load', src, '')
      }
      return
    }
    remember('Error', (e && e.message) || 'unknown', e && e.filename ? e.filename + ':' + e.lineno : '')
  }, true)
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason
    remember('Unhandled promise rejection', (r && (r.message || r)) || 'unknown', (r && r.stack) || '')
  })
  /* The silent failure: no error at all, just an empty #root — an engine
     that refused to parse the entry module logs to the console and throws
     nothing the page can hear. Checked once, late, so a slow tablet is
     not accused of being broken. */
  window.addEventListener('load', function () {
    setTimeout(function () {
      paintIfDead(fatal || first || SILENT)
    }, 25000)
  })
})()
