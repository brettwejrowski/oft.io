# Deployment plan

Today nothing is deployed — `expo start --web` and `tsx watch src/server.ts` against a local Docker Postgres are the only ways this app runs. This records the plan to get a real production deployment live: a static web build, the tRPC API as a long-running process, and a managed Postgres, each with their own host. Separate from (and independent of) the native iOS/Android roadmap (`docs/design/NATIVE_MOBILE_ROADMAP.md`) — this ships the web app; native comes later regardless of this plan's status.

## What's already there, and what isn't

- **The server is further along than it looks.** `packages/api/src/auth.ts`'s session lookup already checks `Authorization: Bearer <token>` as a fallback after the cookie (`getSessionToken`, already wired through `context.ts`) — this was built anticipating native clients, and it means production readiness here is mostly about *process/hosting*, not auth logic.
- **CORS is explicitly dev-only today.** `packages/api/src/server.ts`'s `setCorsHeaders` reflects whatever `Origin` header a request sends, with its own code comment flagging this needs to become an explicit allowlist in production.
- **No production build/start script exists anywhere.** `packages/api/package.json` has only `dev` (`tsx watch`) and `typecheck` — no `build`/`start`. `apps/web/package.json` has only the `expo start` dev variants — no `expo export` static-build script. Both need adding; neither is a large change.
- **The database side is ready for a managed Postgres as-is.** Prisma's `datasource` is plain `DATABASE_URL`, and `packages/db/package.json` already has `migrate:deploy` (the non-interactive, production-safe migration command) alongside the local-dev `migrate:dev` — just needs pointing at a real `DATABASE_URL` and running once per deploy.
- **Auth needs no redirect-URI work.** The Google sign-in flow verifies an ID token client-side (`verifyGoogleIdToken`) rather than using an OAuth redirect — a new production domain only needs adding to the existing OAuth client's "Authorized JavaScript origins" list, not a new client or callback registration.
- **Nothing is provisioned yet**: no domain referenced anywhere in the codebase, no hosting account, no `eas.json`-equivalent for the web/API side (no `vercel.json`/`fly.toml`/`Dockerfile`/CI config of any kind exists in the repo).

## Phase A — Choose hosts & provision accounts

User-driven (tracked in the "Production deployment" section of the TODO doc):
- Domain (`oft.io` or whichever is intended — confirm ownership or purchase it, have DNS access ready).
- An API + Postgres host. Recommended: **Railway** — handles pnpm monorepos without extra config, and can host both the long-running API process and a managed Postgres on one platform/bill. Alternatives: Render (similar simplicity), Fly.io (more control, needs a Dockerfile we don't have yet).
- A static web host. Recommended: **Vercel** — zero-config static hosting, automatic HTTPS, trivial custom-domain setup, generous free tier for a project this size. Alternatives: Cloudflare Pages, Netlify.
- Google Cloud Console: add the production domain to the OAuth client's Authorized JavaScript origins; decide on restricting the production Google Maps API key by HTTP referrer to that same domain.

## Phase B — Server production-readiness (code, dispatchable now)

- Add a real build step to `packages/api`: compile with `tsc` to a `dist/` output and add a `start: "node dist/server.js"` script, rather than running `tsx` (a dev tool) in production.
- Replace `setCorsHeaders`'s origin-reflection with an explicit allowlist, sourced from an env var (e.g. `ALLOWED_ORIGINS`, comma-separated) so the same server image works in dev (permissive) and production (locked to the real web domain) without a code change between them.
- Confirm the existing production safety checks still hold end to end: `SESSION_JWT_SECRET` required when `NODE_ENV=production` (already enforced), `/auth/dev` already disabled in production (already enforced) — no new work expected here, just a verification pass once deployed.

## Phase C — Web production build (code, dispatchable now)

- Add an `export:web` (or similarly named) script to `apps/web/package.json` using `expo export --platform web`, producing a static output directory Vercel (or whichever host) serves directly.
- Confirm `EXPO_PUBLIC_*` env vars (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`, `EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID`) are set at **build time** in whichever CI/host runs the export — Expo inlines these into the static bundle at build time, not read at runtime, so the production API URL has to be present when `expo export` actually runs, not just set as a runtime env var on the host afterward.

## Phase D — Deploy

1. Provision the production Postgres, set `DATABASE_URL`, run `pnpm --filter @oft/db migrate:deploy` once against it.
2. Deploy the API (Phase B's build) to the chosen host, with `NODE_ENV=production`, `GOOGLE_CLIENT_ID`, `SESSION_JWT_SECRET`, `DATABASE_URL`, `ALLOWED_ORIGINS` all set.
3. Run the web export (Phase C) with production `EXPO_PUBLIC_*` values, deploy the static output to the chosen web host, point the real domain at it.
4. Update the Google Cloud OAuth client's Authorized JavaScript origins to the production domain.
5. Smoke test end to end against production (sign in, browse a community, vote, add a place) before calling it live.

## Deferred / explicitly out of scope for this pass

CI (GitHub Actions or similar) for typecheck-on-PR — not required to ship; both recommended hosts (Railway, Vercel) auto-deploy from a connected git repo without needing custom CI. Error monitoring (e.g. Sentry), uptime monitoring, and rate limiting are reasonable follow-ups once the app is live and has real traffic, not prerequisites to launching.
