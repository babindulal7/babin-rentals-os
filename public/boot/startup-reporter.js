/* Moved out of index.html so the CSP can drop 'unsafe-inline' for scripts
   (bug-review 2026-12-15 #36). The reason this exists, and why it is ES5,
   is in the comment above its <script> tag in index.html. Served as-is from
   public/, never bundled: it must run on engines too old for the bundle. */
(function () {
  var shown = false
  var first = null

  /*
    ⛔ The first cut of this called show() straight from the handlers, and
    that was worse than the bug it reported: `vite preview` fails to
    register the service worker, which surfaces as an unhandled REJECTION
    during load, so the reporter wiped #root while React was still
    mounting into it — and React then threw
    `insertBefore ... not a child of this node` from vendor-react. A
    perfectly healthy app was blanked by its own error screen.

    So the rule is: this reporter speaks ONLY for a page that never
    started. It records the first error, waits, and paints only if #root
    is still empty by then. A failed SW registration, a lazy chunk that
    404s later, an error inside a mounted app — none of those are its
    business; the app's own ErrorBoundary owns those.
  */
  function paintIfDead() {
    if (shown || !first) return
    var root = document.getElementById('root')
    if (root && root.childElementCount > 0) return /* it started — say nothing */
    shown = true
    render(root || document.body, first)
  }

  function record(kind, msg, where) {
    if (!first) first = { kind: kind, msg: msg, where: where }
    /* Give React its chance first; only an empty #root is a failure. */
    setTimeout(paintIfDead, 6000)
  }

  function render(root, e) {
    try {
      root.innerHTML =
        '<div style="font:14px/1.55 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;' +
        'max-width:640px;margin:8vh auto;padding:20px;color:#1b1b1b">' +
        '<h1 style="font-size:19px;margin:0 0 10px">This browser could not start the app</h1>' +
        '<p style="margin:0 0 14px;color:#555">' +
        'The page loaded, so the link and the network are fine — the app itself stopped. ' +
        'Read this out or screenshot it.</p>' +
        '<pre style="white-space:pre-wrap;word-break:break-word;background:#f4f2ee;' +
        'border:1px solid #ddd8cf;border-radius:8px;padding:12px;margin:0 0 12px;' +
        'font:12px/1.5 ui-monospace,Menlo,monospace">' +
        esc(e.kind + ': ' + e.msg) + (e.where ? '\n' + esc(e.where) : '') + '</pre>' +
        '<p style="margin:0;font-size:12px;color:#777">' + esc(navigator.userAgent) + '</p>' +
        '</div>'
    } catch (e) {
      /* Last resort: if even that failed, at least stop showing nothing. */
      document.title = 'App failed to start'
    }
  }
  function esc(s) {
    return String(s).replace(/[&<>]/g, function (c) {
      return c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'
    })
  }
  window.addEventListener('error', function (e) {
    /* A failed <script>/<link> fires an error event with no `message`;
       those are the chunk 404s, and they matter as much as a throw. */
    if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
      record('Failed to load', e.target.src || e.target.href, '')
      return
    }
    record('Error', (e && e.message) || 'unknown', e && e.filename ? e.filename + ':' + e.lineno : '')
  }, true)
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason
    record('Unhandled promise rejection', (r && (r.message || r)) || 'unknown', (r && r.stack) || '')
  })
  /* The silent failure: no error at all, just an empty #root — an engine
     that refused to parse the entry module logs to the console and throws
     nothing the page can hear. Checked once, late, so a slow tablet is
     not accused of being broken. */
  window.addEventListener('load', function () {
    setTimeout(function () {
      if (!first) first = { kind: 'The app did not start', msg: 'No error was reported, and nothing rendered.', where: '' }
      paintIfDead()
    }, 25000)
  })
})()
