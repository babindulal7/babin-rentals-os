# Cloudflare Worker Builds preview configuration

Draft repair only. No deployment, DNS update, production database access, or merge to main is authorized.

## Root causes and scope

Cloudflare Worker build fd2109cd-5e26-408f-8748-a0a0cf23db8b (2026-11-27) completed the Vite build, then failed deployment with Cloudflare 100324: an infinite loop in public/_redirects line 2. Earlier preview attempts also reported a missing Wrangler previews block. This repair adds the existing Worker name, compatibility date, static asset output and native SPA fallback to wrangler.jsonc, with previews configuration. The legacy redirect file is comment-only, and .assetsignore excludes it as defense in depth. The ignore rule alone previously did not prevent redirect parsing. Pages default SPA fallback relies on absence of a top-level 404.html; confirmed absent in main's public directory at the synchronization base.

## 2026-12-09 synchronization and safety evidence

- PR #493 previously diverged from main by 114 commits. Its original head 2ba671078060abf29dacd17b8b5d541afaaff9ff remains in branch history. The synchronized repair uses main 9cc6cb9a81768dfc84a252b1ea938cbb22cde0e0 as its tree baseline and reapplies only the Cloudflare files and this runbook. Unrelated rental UI and payment-link test changes are not proposed by this PR; they remain recoverable in the original history.
- Previous head passed GitHub CI 45807222694 and isolated non-deploy build 45807222568. Fresh checks are required on the synchronized commit.
- Cloudflare config-autofill successfully read the private GitHub repair branch on December 9. The current Worker build configuration returns 404/12040 and no triggers exist. Both Pages projects report deployments disabled, production deployments disabled, and preview deployment setting none. Recheck before enabling anything. Historical production deployment commands are not evidence of an active trigger.
- The generic dist output includes staff and public entrypoints. This draft does not authorize publishing that combined output. The isolated staff/client builds use separate output directories. Confirm the intended deployment target, staging-only backend, access controls and artifact separation before any preview or deployment.

## Acceptance gates

1. Run current self-hosted Mac CI and isolated Cloudflare site build checks without deploying. Verify expected HTML outputs and no active redirect directives.
2. Independently review the four-file diff, including native SPA routing and Pages compatibility. Verify deep links and static documents in a local, non-deployed environment.
3. Review preview isolation, staging-only variables and access restrictions. No production credentials or data may be used for acceptance.
4. Obtain explicit owner authorization before restoring any Cloudflare trigger, changing production settings, creating a preview deployment, merging or deploying. Do not retry the historical failed production build.

References: https://developers.cloudflare.com/workers/previews/configuration/ ; https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/ ; https://developers.cloudflare.com/pages/configuration/serving-pages/ .
