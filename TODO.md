# oft.io: Things I Need From You

As of 2026-12-09. A running list of account/dashboard/decision items that only you can do — each one unblocks a specific piece of work queued in `PLAN.md`. Check things off as you go.

## Native mobile (Phase 0)

- [ ] Enroll in the Apple Developer Program ($99/year)

  Needed before any physical-device install or TestFlight build. Not required yet for iOS Simulator work - Phase 1/2 code can proceed without it. Approval can take a day or more, so worth starting now in parallel with everything else.

- [ ] Create a Google Play Console account ($25 one-time)

  Needed before any Play internal-testing-track build. Android is phase 2 of the roadmap (after iOS), so this isn't an immediate blocker.

- [ ] Create an EAS project (eas.json + a project id)

  A free Expo/EAS account. Needed for any `eas build` - both local dev-client builds and eventual TestFlight/Play builds.

- [ ] Create a Google Maps API key for iOS, and a separate one for Android

  `react-native-maps` requires a platform-specific key, each restricted by bundle id / package name + SHA-1. Needed before the native map (`Map.native.tsx`) can render real tiles.

- [ ] Register a native (iOS) OAuth client id in the existing Google Cloud project

  Unblocks live testing of the native Google sign-in flow currently being built in Phase 1 - the code is already being written to expect this, just waiting on a real client id.

## Production deployment

Platform: **Render**, chosen so deploys need no ongoing intervention from either of us - once the items below are done once, every push to `main` auto-deploys the API, the web static build, and pending DB migrations. See `docs/design/DEPLOYMENT_PLAN.md` for the full rationale and the `render.yaml` Blueprint that encodes this.

- [ ] Create a Render account and connect the GitHub repo

  One account covers all three pieces (API, static web, Postgres) via a single `render.yaml` Blueprint - replaces what would otherwise be separate sign-ups for a host and a database provider.

- [ ] Confirm or purchase the `oft.io` domain, with DNS access ready

  No production domain is referenced anywhere in the codebase yet - confirm you already own it, or it needs purchasing (`.io` domains typically run $30-60/year). Not needed for the first deploy (Render provides working `*.onrender.com` URLs immediately) - only for pointing the real domain at it afterward.

- [ ] Enter the existing Google OAuth client id and Maps API key/Map ID into Render's dashboard (one-time)

  `render.yaml` references these by name rather than hardcoding them, since they're secrets - Render can't generate or know them itself. These are values you already have (the same ones already used in local dev), just need pasting into Render's environment-variable UI once per service.

- [ ] Add the production web domain to the Google Cloud OAuth client's "Authorized JavaScript origins"

  The current auth flow verifies a Google ID token client-side (no redirect URI to register) - this one list is the only per-domain change needed. Can use the `*.onrender.com` URL first, then add the real domain once it's pointed at Render.

- [ ] Restrict the production Google Maps API key by HTTP referrer (the live domain)

  Currently used unrestricted in dev; should be locked down to the production domain before going live. Can reuse the same Google Cloud project/billing as the Phase 0 native keys above.

~~Set a real `SESSION_JWT_SECRET` in the production environment~~ - no longer a to-do: `render.yaml` has Render auto-generate and manage this value, so there's nothing to set by hand.
