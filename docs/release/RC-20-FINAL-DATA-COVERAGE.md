# RC-20 — the 14 screens the completion count marks "no real data" (22 Dec 2026)

`npm run completion` counts 74 screens: 60 read the database, 14 show no database signal. The script looks for a database call in the screen's own imports, so it misses sign-in and server-function calls. Read from the code; none was driven on staging. No sample data was added.

| Screen | What it really does | Class | Needed for 31 Dec trial |
|---|---|---|---|
| Login | Supabase Auth through `lib/auth` (counter misses it) | Required for internal trial — built | Yes |
| ScreenLock | `lib/auth` | Required for internal trial — built | Yes |
| ForgotPassword | `lib/auth` reset email | Required for internal trial — built; email delivery not verified | Yes |
| ResetPassword | `lib/auth` | Required for internal trial — built | Yes |
| MonthlyPack | Reads real VAT, TDS, payments, expenses through `lib/monthlyPack` (counter misses it) | Required for public launch — built | No |
| NotFound | Static page | Intentionally empty (needs no data) | — |
| Placeholder | Shown for unbuilt menu entries | Intentionally empty (needs no data) | — |
| WelcomeOnboarding | First-run guide and language choice | Intentionally empty (needs no data) | — |
| QrLabels | Makes QR codes from typed input | Intentionally empty (needs no data) | — |
| ForecastingReports | Empty by ruling 2026-10-06; which figures is still open | Intentionally empty | No |
| TrainingCenter | Synthetic examples only; hidden on live (ruling 2026-12-12) | Intentionally empty on live | No |
| ShadowIntelligenceReview | Synthetic examples only; hidden on live (ruling 2026-12-12) | Intentionally empty on live | No |
| CustomReport | Live build says "not connected to live database" | Missing implementation | No |
| UnsubscribePage | Calls the `client-unsubscribe` server function. No marketing email carries a working link yet (O-79: the send step discards the token) | Missing implementation (the link), required before any marketing email | No |

Not one of the 14 blocks the internal trial on data. The four sign-in screens still need a real staging sign-in test.
