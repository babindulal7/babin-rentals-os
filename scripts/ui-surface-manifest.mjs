#!/usr/bin/env node
/**
 * UI surface manifest — keeps the route inventory in `docs/UI_SURFACE_COVERAGE.md`
 * generated from `src/App.tsx` rather than typed.
 *
 *   node scripts/ui-surface-manifest.mjs           → check: exit 1 if the doc is stale
 *   node scripts/ui-surface-manifest.mjs --write   → rewrite the generated block
 *   node scripts/ui-surface-manifest.mjs --print   → print the block, touch nothing
 *
 * Only the block between the BEGIN/END markers is owned by this script. Every
 * other part of the document (tab inventory, dialog inventory, audit cross-reference,
 * findings) is hand-written evidence and is never rewritten here.
 *
 * Read-only on the source tree: it parses text, imports nothing from `src/`.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const APP = resolve(ROOT, 'src/App.tsx')
const NAV = resolve(ROOT, 'src/data/nav.ts')
const TARGETS = resolve(ROOT, 'src/lib/routeTargets.ts')
const DOC = resolve(ROOT, 'docs/UI_SURFACE_COVERAGE.md')

const BEGIN = '<!-- BEGIN GENERATED ROUTES (scripts/ui-surface-manifest.mjs) -->'
const END = '<!-- END GENERATED ROUTES -->'

const read = (p) => readFileSync(p, 'utf8')

/** `export const NAME = '…'` string constants from routeTargets.ts. */
function readConstants(src) {
  const out = {}
  for (const m of src.matchAll(/export const ([A-Z_]+)\s*=\s*'([^']+)'/g)) out[m[1]] = m[2]
  return out
}

/** The string entries of `export const NAME: readonly string[] = [ … ]`. */
function readList(src, name) {
  const m = src.match(new RegExp(`export const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\n\\]`))
  if (!m) throw new Error(`nav.ts: list ${name} not found`)
  return [...m[1].replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/'([^']+)'/g)].map((x) => x[1])
}

/** `const Name = lazy(() => import('./x/y'))` → { Name: 'src/x/y' } */
function readLazyMap(src) {
  const out = {}
  for (const m of src.matchAll(/const (\w+)\s*=\s*lazy\(\(\)\s*=>\s*import\('\.\/([^']+)'\)/g)) {
    out[m[1]] = `src/${m[2]}`
  }
  return out
}

const matchesPrefix = (path, prefixes) =>
  prefixes.some((r) => path === r || path.startsWith(r + '/'))

const REDIRECT_COMPONENTS = {
  FinanceTabRedirect: (chunk) => {
    const tab = chunk.match(/<FinanceTabRedirect tab="(\w+)"/)?.[1] ?? '?'
    return `/finance?tab=${tab}`
  },
  RentalsNewRedirect: () => '/rentals?action=new',
  BundleEditRedirect: () => '/inventory/bundles/:bundleRef?action=edit',
  CasesLegacyRedirect: () => '/inventory/cases/:id',
}

// Wrappers around a screen, not screens: `OperationRoleGate` (OP-6) wraps the five floor workspaces.
const NOT_SCREENS = new Set(['Route', 'Shell', 'BookingShell', 'Suspense', 'Navigate', 'OperationRoleGate'])

export function parseRoutes(appSrc, constants, lazyMap) {
  // Comments are stripped first: several route comments mention `<Shell>` and would
  // otherwise make the preceding route look like it sits inside the shell.
  const body = appSrc
    .slice(appSrc.indexOf('<Routes>'), appSrc.indexOf('</Routes>'))
    .replace(/\/\*[\s\S]*?\*\//g, '')
  const starts = [...body.matchAll(/<Route\b/g)].map((m) => m.index)
  const routes = []
  starts.forEach((start, i) => {
    const chunk = body.slice(start, starts[i + 1] ?? body.length)
    const literal = chunk.match(/path="([^"]+)"/)
    const constant = chunk.match(/path=\{([A-Z_]+)\}/)
    const dynamic = chunk.match(/path=\{(\w+\.\w+)\}/)
    let path
    if (literal) path = literal[1]
    else if (constant) path = constants[constant[1]] ?? `{${constant[1]}}`
    else if (dynamic) path = `{${dynamic[1]}}`
    else return

    // A non-literal label (`queryRentalCreation() ? … : …`, `bookingNo ?? …`) is shown as computed.
    const crumbs = [...(chunk.match(/crumbs=\{\[([\s\S]*?)\]\}/)?.[1] ?? '').matchAll(/label:\s*(?:'([^']*)'|([^,}]+))/g)]
      .map((m) => m[1] ?? '(computed)')
      .join(' › ')
    const tail = chunk.match(/tail="([^"]+)"/)?.[1]
    const inShell = /<(Shell|BookingShell)\b/.test(chunk)

    const redirectKey = Object.keys(REDIRECT_COMPONENTS).find((k) => chunk.includes(`<${k}`))
    const navigate = chunk.match(/<Navigate to=(?:"([^"]+)"|\{`([^`]+)`\}|\{([^}]+)\})/)
    if (redirectKey) {
      routes.push({ path, kind: 'redirect', target: REDIRECT_COMPONENTS[redirectKey](chunk), source: 'src/App.tsx' })
      return
    }
    if (navigate && !inShell) {
      routes.push({ path, kind: 'redirect', target: (navigate[1] ?? navigate[2] ?? navigate[3]).trim(), source: 'src/App.tsx' })
      return
    }

    const component = [...chunk.matchAll(/<([A-Z][A-Za-z0-9]*)\b/g)].map((m) => m[1]).find((n) => !NOT_SCREENS.has(n))
    const isPlaceholder = path.startsWith('{')
    const bookingShell = /<BookingShell\b/.test(chunk)
    routes.push({
      path: isPlaceholder ? '(UNBUILT.map)' : path,
      kind: path === '*' ? 'fallback' : isPlaceholder ? 'placeholder' : inShell ? 'screen' : 'auth',
      component: component ?? '?',
      source: lazyMap[component] ?? 'src/App.tsx',
      crumbs: bookingShell ? `Rentals › :bookingNo${tail ? ' › ' + tail : ''}` : isPlaceholder ? 'NAV entries with no built screen (none today)' : crumbs,
      inShell,
    })
  })
  return routes
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|')

export function renderBlock(routes, moneyPrefixes, staffPrefixes, headSha) {
  const count = (k) => routes.filter((r) => r.kind === k).length
  const lines = [
    BEGIN,
    '',
    `_${routes.length} registered \`<Route>\` entries in \`src/App.tsx\`: ${count('screen')} screens in the shell, ${count('auth')} outside the shell (auth), ${count('redirect')} redirects, ${count('placeholder')} placeholder generator, ${count('fallback')} fallback._`,
    `_Guard column reads \`MONEY_ROUTES\` and \`STAFF_ROUTES\` in \`src/data/nav.ts\` by prefix, the same predicate the shell uses._`,
    '',
    '| # | Path | Kind | Screen / redirect target | Source | Crumb trail | Guard |',
    '|---|---|---|---|---|---|---|',
  ]
  routes.forEach((r, i) => {
    const guards = []
    if (matchesPrefix(r.path, moneyPrefixes)) guards.push('money')
    if (matchesPrefix(r.path, staffPrefixes)) guards.push('staff')
    if (r.kind === 'screen' && /\/(packing|handover|return|reset|evidence)$/.test(r.path)) guards.push('floor')
    const what = r.kind === 'redirect' ? `→ \`${cell(r.target)}\`` : `\`${cell(r.component)}\``
    lines.push(
      `| ${i + 1} | \`${cell(r.path)}\` | ${r.kind} | ${what} | ${r.kind === 'redirect' ? '' : '`' + cell(r.source) + '`'} | ${cell(r.crumbs ?? '')} | ${guards.join(', ') || '—'} |`,
    )
  })
  lines.push('', `_Generated from \`src/App.tsx\` at \`${headSha}\`._`, '', END)
  return lines.join('\n')
}

function main() {
  const mode = process.argv.includes('--write') ? 'write' : process.argv.includes('--print') ? 'print' : 'check'
  const appSrc = read(APP)
  const navSrc = read(NAV)
  const routes = parseRoutes(appSrc, readConstants(read(TARGETS)), readLazyMap(appSrc))
  // The head SHA is stamped by the author, not recomputed, so `--check` stays a pure function of the source files.
  const doc = read(DOC)
  const stamped = doc.match(/Generated from `src\/App\.tsx` at `([^`]*)`/)?.[1] ?? 'unstamped'
  const sha = process.env.UI_SURFACE_SHA ?? stamped
  const block = renderBlock(routes, readList(navSrc, 'MONEY_ROUTES'), readList(navSrc, 'STAFF_ROUTES'), sha)

  if (mode === 'print') {
    console.log(block)
    return
  }
  const a = doc.indexOf(BEGIN)
  const b = doc.indexOf(END)
  if (a < 0 || b < 0) {
    console.error(`${DOC}: generated-block markers missing`)
    process.exit(2)
  }
  const next = doc.slice(0, a) + block + doc.slice(b + END.length)
  if (mode === 'write') {
    writeFileSync(DOC, next)
    console.log(`ui-surface-manifest: wrote ${routes.length} routes to docs/UI_SURFACE_COVERAGE.md`)
    return
  }
  if (next !== doc) {
    console.error('ui-surface-manifest: docs/UI_SURFACE_COVERAGE.md route inventory is stale. Run: node scripts/ui-surface-manifest.mjs --write')
    process.exit(1)
  }
  console.log(`ui-surface-manifest: ${routes.length} routes, inventory current`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
