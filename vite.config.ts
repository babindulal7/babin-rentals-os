import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import fs from 'node:fs'
import { VitePWA } from 'vite-plugin-pwa'
import { isCacheableOperationalRead } from './src/lib/freshRead'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    ...(mode === 'client' ? [] : [VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt', 'icons/*.png'],
      manifest: {
        name: 'Babin Rentals OS',
        short_name: 'Babin',
        id: '/',
        start_url: '/?source=pwa',
        scope: '/',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        orientation: 'any',
        /* DESIGN_DIRECTION_SPEC_v4.2 §2.1/§3 — the installed app opens LIGHT,
           so the splash and window chrome are the cream canvas, matching
           index.html's <meta name="theme-color">. These two must be changed
           together with that meta tag: they are what the OS paints BEFORE the
           app has run, and #0F1420 left the installed app flashing a full
           screen of dark navy into a cream app on every cold launch. (#0F1420
           was not even the dark canvas — that is #050B12.) */
        background_color: '#FDEFDC',
        theme_color: '#FDEFDC',
        lang: 'en',
        dir: 'ltr',
        categories: ['business', 'productivity'],
        icons: [
          { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Scan', url: '/scan', icons: [{ src: '/icons/scan-96.png', sizes: '96x96' }] },
          { name: 'Today', url: '/today' },
          { name: 'New Rental', url: '/rentals/new' },
          { name: 'Packing', url: '/operations/packing' }
        ]
      },
      workbox: {
        /*
         * Workbox's default `globPatterns` is `**' + '/*.{js,wasm,css,html}` — no
         * font formats. That silently left all 30+ `.woff2`/`.woff` files out of
         * the precache manifest, including `hind-devanagari-*` and
         * `asar-devanagari-*`, while their @font-face stylesheets WERE precached.
         * Offline, the shell painted, the CSS asked for the Devanagari faces, and
         * nothing answered — so Nepali fell back to a system face on the one
         * device class that needs it most. Foundation §3.3 requires Devanagari
         * month names (`साउन`) under the Nepali toggle, and the whole reason the
         * fonts were self-hosted in the first place (4 Aug) was that a CDN
         * `<link>` fails silently in exactly this situation.
         *
         * `ico`/`png`/`svg` join it so the manifest icons and favicon survive a
         * cold offline launch too.
         *
         * Cost: the four self-hosted families are ~740 KB of woff2 in `dist`,
         * which is now downloaded once at install rather than lazily. That is
         * the correct trade for an app whose stated premise is that the
         * warehouse has no signal.
         */
        globPatterns: ['**/*.{js,wasm,css,html,ico,png,svg,woff2}'],
        globIgnores: [
          '**/*.woff',
          '**/*-cyrillic-*',
          '**/*-greek-*',
          '**/*-vietnamese-*',
          '**/*-latin-ext-*',
        ],
        importScripts: ['/push-worker.js'],
        navigationPreload: true,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/[^/]+\.supabase\.co\/rest\/v1\/(equipment|clients|bundles|categories|warehouses|settings)/,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'supabase-reference-data',
              expiration: {
                maxEntries: 500,
                maxAgeSeconds: 7 * 24 * 60 * 60 // 1 week
              }
            }
          },
          {
            // bug-review #30: confirmation read-backs (x-babin-fresh-read) are
            // never answered from this cache — see src/lib/freshRead.ts.
            urlPattern: isCacheableOperationalRead,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-operational-data',
              expiration: {
                maxEntries: 1000,
                maxAgeSeconds: 24 * 60 * 60 // 1 day
              },
              networkTimeoutSeconds: 3
            }
          }
        ]
      }
    })]),
  ],
  build: {
    // Keep each Cloudflare hostname's HTML/JS build physically separate.
    outDir: mode === 'staff' ? 'dist-staff' : mode === 'client' ? 'dist-client' : 'dist',
    manifest: mode === 'staff' || mode === 'client',
    /* Explicitly off, not merely defaulted. Rentman ships `*.js.map` with
       `sourcesContent` in its production bundle, which is how the 30 Aug 2026
       forensics pack reconstructed 1,500 of their source paths, their whole
       route tree, and their enum values. Same stack as ours. Keep this pinned
       so no config edit or Capacitor template flips it silently, and re-verify
       the wrapped bundle before any store upload. */
    sourcemap: false,
    rollupOptions: {
      /* Two documents, deliberately. `marketing.html` is the public site; it
         must not pull the ops app's bundle (Supabase, dexie, the router, every
         module) down to a first-time visitor, and its Tailwind stylesheet must
         not reach the app — see src/marketing/marketing.css for why that
         isolation is load-bearing. */
      input: mode === 'staff'
        ? { main: path.resolve(__dirname, 'index.html') }
        : mode === 'client'
          ? {
              marketing: path.resolve(__dirname, 'marketing.html'),
              booking: path.resolve(__dirname, 'booking.html'),
            }
          : {
              main: path.resolve(__dirname, 'index.html'),
              marketing: path.resolve(__dirname, 'marketing.html'),
              booking: path.resolve(__dirname, 'booking.html'),
            },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Stage 2.5 (T1-14): check gsap first and match React by package path.
            // A bare includes('react') also caught @gsap/react, which put the
            // whole gsap chunk on every first load through vendor-react.
            if (id.includes('gsap') || id.includes('@gsap')) {
              return 'vendor-gsap'
            }
            if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler|@remix-run|@base-ui)\//.test(id)) {
              return 'vendor-react'
            }
            if (id.includes('@supabase')) {
              return 'vendor-supabase'
            }
            if (id.includes('@tabler/icons-react')) {
              return 'vendor-icons'
            }
            if (id.includes('@zxing/library')) {
              return 'vendor-qrcode'
            }
            if (id.includes('@zxing/browser')) {
              return 'vendor-scanner'
            }
            if (id.includes('dexie')) {
              return 'vendor-dexie'
            }
            if (id.includes('recharts') || id.includes('d3-')) {
              return 'vendor-charts'
            }
          }
          // Stage 2.5 (T1-14): no forced app-pdf chunk. Forcing it pulled shared
          // app code into app-pdf, so main loaded it, and with it the QR library.
          if (id.includes('glossary.ne.json')) {
            return 'app-i18n'
          }
        }
      }
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@babin-rentals/design-tokens': path.resolve(__dirname, './packages/design-tokens/src/index.ts'),
    },
  },
  server: {
    // Managed checkouts can share dependencies; allow their self-hosted fonts.
    fs: { allow: [__dirname, fs.realpathSync(path.resolve(__dirname, 'node_modules'))] },
    port: process.env['PORT'] ? Number(process.env['PORT']) : 3000,
    // GHSA-p4f5-76q4-ffq7 defense-in-depth: bind to loopback (127.0.0.1) by default.
    // Explicit opt-in via VITE_HOST or --host is required for external/LAN listeners.
    host: process.env['VITE_HOST'] || '127.0.0.1',
    /* Review allowedHosts: Public dev tunnels (ngrok, Pinggy, Cloudflare) must NOT
       expose an unauthenticated dev server by default. Localhost binding alone cannot
       block a locally-installed tunnel client forwarding to loopback, so dev allowedHosts
       defaults to loopback origins. Pass VITE_ALLOWED_HOSTS to explicitly allow authorized hosts. */
    allowedHosts: process.env['VITE_ALLOWED_HOSTS']
      ? process.env['VITE_ALLOWED_HOSTS'].split(',').map((h) => h.trim())
      : ['.localhost', '127.0.0.1'],
    watch: {
      ignored: ['**/tmp/**', '**/__rar_*', '**/*.rartemp', '**/*.rar', '**/*.zip', '**/*.7z', '**/*.tar*', '**/.tmp-*', '**/.claude/**', '**/artifacts/**', '**/.system_generated/**', '**/.worktrees/**'],
    },
  },
  preview: {
    port: process.env['PORT'] ? Number(process.env['PORT']) : 4173,
    host: process.env['VITE_PREVIEW_HOST'] || process.env['VITE_HOST'] || '127.0.0.1',
    /* `vite preview` serves the compiled, static production bundle (dist/) for
       testing offline PWA/service worker behaviours. Restrict allowedHosts to loopback
       by default. Only allow external/tunnel hosts via explicit VITE_ALLOWED_HOSTS opt-in. */
    allowedHosts: process.env['VITE_ALLOWED_HOSTS']
      ? process.env['VITE_ALLOWED_HOSTS'].split(',').map((h) => h.trim())
      : ['.localhost', '127.0.0.1'],
  },
}))
