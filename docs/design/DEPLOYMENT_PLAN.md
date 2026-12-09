# Deployment plan

Today nothing is deployed — `expo start --web` and `tsx watch src/server.ts` against a local Docker Postgres are the only ways this app runs. This records the plan to get a real production deployment live: a static web build, the tRPC API as a long-running process, and a managed Postgres. Separate from (and independent of) the native iOS/Android roadmap (`docs/design/NATIVE_MOBILE_ROADMAP.md`) — this ships the web app; native comes later regardless of this plan's status.

## Platform choice: Render, for everything

One platform hosts all three pieces (API, static web, Postgres), chosen against two explicit criteria: closest to modern standard practice, and **deployable without further human intervention once initial setup is done**.

- **Render Blueprints (`render.yaml`)** are infra-as-code, committed to the repo like everything else — the whole deploy topology (which services exist, how each builds/starts, which env vars come from where) lives in version control, not a dashboard someone clicked through once and forgot. This is the modern-standard-practice part.
- **Auto-deploy on push to `main`** is Render's default behavior once a Blueprint is connected to the GitHub repo — no CLI command to run, no dashboard button to click, per deploy. A commit landing on `main` (already this repo's normal workflow) *is* the deploy trigger. This is the "no intervention after setup" part, and it's a stronger guarantee than a platform that only supports CLI-triggered deploys (even a one-line CLI command is still a step someone has to remember to run).
- **It matches this app's actual architecture with zero forced rewrites.** `packages/api`'s server is a plain long-running Node `http` process (`@trpc/server/adapters/standalone`) — Render runs it exactly as-is (`pnpm --filter @oft/api start`), no serverless-function adapter needed. Vercel and Netlify were considered and ruled out for the API specifically: both are fundamentally serverless-function platforms, and forcing a standalone HTTP server into that shape would mean rewriting `server.ts`'s request handling, not just configuring a host.
- **One account, one bill, one Blueprint** covers the static site, the API, and a managed Postgres — simpler than splitting across Vercel (web) + Railway (API+DB), the split this plan originally proposed. Railway was the other strong contender (equally capable of running the API as-is, equally GitOps-friendly) but its static-site hosting is secondary to its container-hosting focus; Render's static-site product is first-class and sits next to the web-service product in the same Blueprint file.

## What's already there, and what isn't

- **The server is further along than it looks.** `packages/api/src/auth.ts`'s session lookup already checks `Authorization: Bearer <token>` as a fallback after the cookie (`getSessionToken`, already wired through `context.ts`) — built ahead of any client needing it (Phase 1 of the native roadmap uses it now). Production readiness here is mostly about *process/hosting*, not auth logic.
- **CORS is explicitly dev-only today.** `packages/api/src/server.ts`'s `setCorsHeaders` reflects whatever `Origin` header a request sends, with its own code comment flagging this needs to become an explicit allowlist in production.
- **No production build/start script exists anywhere.** `packages/api/package.json` has only `dev` (`tsx watch`) and `typecheck` — no `build`/`start`. `apps/web/package.json` has only the `expo start` dev variants — no `expo export` static-build script. Both need adding.
- **The database side is ready for a managed Postgres as-is.** Prisma's `datasource` is plain `DATABASE_URL`, and `packages/db/package.json` already has `migrate:deploy` (the non-interactive, production-safe migration command) alongside the local-dev `migrate:dev`.
- **Auth needs no redirect-URI work.** The Google sign-in flow verifies an ID token client-side (`verifyGoogleIdToken`) rather than using an OAuth redirect — a new production domain only needs adding to the existing OAuth client's "Authorized JavaScript origins" list, not a new client or callback registration.
- **Nothing is provisioned yet**: no domain referenced anywhere in the codebase, no hosting account, no `render.yaml`/CI config of any kind exists in the repo.

## Phase A — Render account, repo connection, domain

User-driven (tracked in `TODO.md` / the linked TODO doc):
- Create a Render account, connect the GitHub repo.
- Domain (`oft.io` or whichever is intended — confirm ownership or purchase it, have DNS access ready for pointing it at Render once the Blueprint is live).
- Google Cloud Console: add the production domain to the OAuth client's Authorized JavaScript origins; decide on restricting the production Google Maps API key by HTTP referrer to that same domain.
- A handful of secret values have to be entered once in Render's dashboard (API keys, OAuth client id) — `render.yaml` references them by name (`sync: false`) rather than hardcoding them, but can't generate or know them itself.

## Phase B — Server production-readiness (code, dispatchable now)

- Add a real build step to `packages/api`: compile with `tsc` to a `dist/` output and add a `start: "node dist/server.js"` script, rather than running `tsx` (a dev tool) in production.
- Replace `setCorsHeaders`'s origin-reflection with an explicit allowlist, sourced from an env var (e.g. `ALLOWED_ORIGINS`, comma-separated) so the same server image works in dev (permissive) and production (locked to the real web domain) without a code change between them.
- Confirm the existing production safety checks still hold end to end: `SESSION_JWT_SECRET` required when `NODE_ENV=production` (already enforced), `/auth/dev` already disabled in production (already enforced).

## Phase C — Web production build (code, dispatchable now)

- Add an `export:web` (or similarly named) script to `apps/web/package.json` using `expo export --platform web`, producing a static output directory Render's static-site service serves directly.
- `EXPO_PUBLIC_*` env vars (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`, `EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID`) have to be set at **build time**, since Expo inlines them into the static bundle rather than reading them at runtime — `render.yaml` sets these on the static site's own build step, not just as runtime env vars.

## Phase D — The `render.yaml` Blueprint (code, ties B + C together)

A single root-level `render.yaml` defining: the API as a `web` service (Node runtime, `rootDir: packages/api`, build = install + prisma generate + tsc, start = the compiled output), the web app as a `static` service (`rootDir: apps/web`, build = install + the Phase C export script, publish path = the export's output directory), and a Postgres database resource wired to the API service's `DATABASE_URL` via Render's `fromDatabase` env-var linking (no manually-copied connection string). Migrations (`pnpm --filter @oft/db migrate:deploy`) run as part of the deploy automatically via whichever mechanism Render's *current* Blueprint spec recommends for this (a pre-deploy/release-phase command, if that's still the current feature name — verify against Render's own docs rather than assuming, hosting-platform YAML schemas shift). Predictable `*.onrender.com` URLs (from each service's `name` field) let the API's CORS allowlist and the web app's `EXPO_PUBLIC_API_URL` reference each other directly in the Blueprint, with no manual URL-copying step — swapped for the real custom domain later, once Phase A's domain is pointed at Render.

## Phase E — First deploy, then hands-off from here on

1. Connect the Blueprint (Render reads `render.yaml` from the repo once the account is linked to it).
2. Fill in the handful of `sync: false` secrets in Render's dashboard (one-time): `GOOGLE_CLIENT_ID`, the Google Maps API key, etc.
3. Render provisions the Postgres, builds and starts the API, builds and publishes the static site — all from the one Blueprint.
4. Smoke test end to end against production (sign in, browse a community, vote, add a place) before pointing the real domain at it.
5. From here on: every push to `main` auto-deploys both services (and runs pending migrations) with no further action from anyone.

## Deferred / explicitly out of scope for this pass

CI (GitHub Actions or similar) for typecheck-on-PR — not required to ship; Render's own Blueprint deploy doesn't need a separate CI pipeline to function. Error monitoring (e.g. Sentry), uptime monitoring, and rate limiting are reasonable follow-ups once the app is live and has real traffic, not prerequisites to launching.
