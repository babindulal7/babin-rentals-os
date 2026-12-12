/**
 * RULING 2026-12-12 (Babin): hide three unfinished areas on the live app until each is
 * built on the database. They stay in mock mode (`dev:mock`) so they can still be worked on.
 *
 * - Intelligence Training Center and Shadow Review: they run on synthetic test data.
 * - Coupons & Promos manager (Clients tab): it saves coupons in one browser only.
 *   Checkout's promo-code lookup reads the `coupons` table and is NOT hidden.
 * - Productions Hub and Warranty & RMA Tracker: they refuse every read and write on live.
 *
 * Their addresses still resolve (Law 3): each redirects to its parent screen.
 * Revert = `export const SHOW_UNFINISHED_SCREENS = true`.
 *
 * Same test as IS_MOCK in ./supabase, read here directly: many suites mock ./supabase
 * without IS_MOCK, and importing it from there would break every screen that uses this flag.
 */
export const SHOW_UNFINISHED_SCREENS: boolean =
  import.meta.env['VITE_DATA_SOURCE'] === 'mock' || import.meta.env.MODE === 'mock'
