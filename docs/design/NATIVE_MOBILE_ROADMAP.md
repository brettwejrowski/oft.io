# iOS & Android roadmap

Today this is a web app that happens to be built on Expo/React Native — `expo start --web` is the only target anyone actually runs. This records the phased plan to get a real iOS build into your own hands first, then Android, without trying to boil the ocean in one pass. Scope decisions below were made explicitly (see each phase), not assumed.

**Order: iOS, then Android. Target: internal testing (TestFlight / Play internal track), not a public store listing. v1 scope: a trimmed core, not full parity with the web app's current feature set.** Revisit all three if priorities change — nothing below is locked in the way an ADR decision is.

Related existing decisions this roadmap builds on: `docs/adr/0002-single-vendor-google-maps-platform.md` (confirms the web/native map split is intentional — `react-native-maps` has no web implementation, hence `Map.web.tsx`/`Map.native.tsx` as separate files) and `docs/adr/0003-google-oauth-only-defer-sign-in-with-apple.md` (confirms Sign in with Apple is *not* needed for internal testing, only at public App Store submission — matches the target chosen here).

## What's already there

`Map.native.tsx` exists but is a bare 56-line `react-native-maps` + `react-native-map-clustering` wrapper — default pins, default cluster bubbles, `onMarkerPress`/`onMapPress`/`interactive`. None of this session's web-only map work (search-the-map pins, `MapPreviewOverlay` quick-add, cluster-click zoom tuning, marker de-dupe, native POI tap-to-add) exists on native, and POI tap-to-add has no native equivalent concept at all (that's a Google-Maps-web-tiles-specific interaction). Everything else in `apps/web` (components, screens) is already cross-platform React Native code, not a web-only reimplementation — the gaps are narrower than "rebuild the app," but they're real:

- **Auth is cookie-only.** `packages/api/src/auth.ts` already returns a bare JWT alongside the cookie (currently unused by any client), but every sign-in flow today assumes a browser's shared cookie jar, which native doesn't have across app launches. No `expo-auth-session`/`expo-web-browser`/`expo-secure-store` installed yet.
- **The tRPC client's base URL is `localhost:4000`** and every request sends `credentials: "include"`. `localhost` resolves to different things per native target (iOS simulator: the host machine; Android emulator: `10.0.2.2`; physical device: the dev machine's LAN IP) — solvable, just not configured yet.
- **No Google Maps API key is configured for either native platform** (`app.json` has no `config.googleMapsApiKey` under `ios`/`android`) — `react-native-maps` needs one, Android especially.
- **No EAS setup at all** — no `eas.json`, no `extra.eas.projectId`, no native `ios`/`android` directories generated yet (Continuous Native Generation hasn't run), no CI.
- **Google Places search (`places.ts`) is entirely `window.google.maps`-based**, with an explicit comment that native has no equivalent wired up — "add a place" by search won't work natively until this gets a real native path (likely proxied through the backend rather than hitting Google's REST API with an exposed client key).
- A few small platform-check gaps, not blockers: `navigator.geolocation` shows web-specific copy on native instead of using `expo-location`; `recentHistory.ts`'s `localStorage` usage silently no-ops on native (recents just won't persist) rather than using `AsyncStorage`.

## Phase 0 — Accounts & project setup

Mostly things only you can do (I can script the parts that are scriptable, and can build an interactive wizard for the dashboard-click-through parts if useful — say the word):

- Apple Developer Program enrollment ($99/yr) — required before any TestFlight build.
- Google Play Console account ($25 one-time) — required before any Play internal-track build, but since Android is phase 2 of this roadmap, not an immediate blocker.
- Create an EAS project (`eas init` or via expo.dev), commit `eas.json` with at least a `development` and a `preview`/internal profile.
- Google Maps API keys: one for iOS, one for Android (Google requires separate keys per platform, restricted by bundle id / package name + SHA-1), wired into `app.json`'s `ios.config.googleMapsApiKey` / `android.config.googleMapsApiKey`.

## Phase 1 — Native auth

- Add `expo-auth-session`, `expo-web-browser`, `expo-secure-store`.
- Native Google sign-in via `expo-auth-session`'s Google provider (or a native OAuth client id registered in the same Google Cloud project the web client id already lives in).
- On success, store the already-existing-but-unused bare JWT (from `signSession`) in `expo-secure-store` instead of relying on a cookie; attach it as `Authorization: Bearer <token>` on native tRPC requests. Web keeps its current cookie flow untouched — this is additive, not a replacement.
- tRPC client (`apps/web/trpc.ts`): make the base URL platform- and env-aware (`EXPO_PUBLIC_API_URL`, with sane per-platform dev defaults) instead of a bare `localhost:4000` fallback.

## Phase 2 — Native map core (trimmed v1 scope)

In scope: browse a community's map with default pins, tap a pin → `ListingDetail` (vote/comment — this component is already cross-platform, no native-specific work needed), add a place (search or manual entry, matching `AddLocationModal`'s existing search/manual split), basic clustering (already present via `react-native-map-clustering`, needs tuning/verification against this app's actual community data, not rebuilt from scratch).

Explicitly deferred to a later phase, not this one: "search the map" live pins + saved-match badges, `MapPreviewOverlay`'s floating-card quick-add, the cluster-click zoom tuning and marker de-dupe work done on web this session, and any native equivalent of POI tap-to-add (no native concept of a tappable Google-tile POI icon exists the way web's map tiles have one). Each of those was itself a multi-round effort on web alone — rebuilding them for native is its own future phase once the core app is actually running on a device.

Needs a decision before starting: Google Places search for "add a place" has no native path today. Recommend proxying place search/details through the backend (a new tRPC procedure wrapping Google's Places API server-side) rather than calling Google's REST API directly from the native client with an embedded key — more secure, and reusable if iOS/Android ever need other place data.

Small fixes bundled here since they're cheap and touch the same surface: `navigator.geolocation` → `expo-location` on native; `recentHistory.ts` → `AsyncStorage` on native instead of a silent no-op.

## Phase 3 — Build & distribute (iOS first)

- `eas build --profile development` → install a dev client on your own device, iterate against it directly instead of just the simulator.
- Once Phase 1+2 are solid: `eas build --profile preview` (or equivalent internal profile) → upload to TestFlight for internal testing.
- Repeat the same build/distribute step for Android once iOS is stable (Play internal testing track).

## Explicitly out of scope for this roadmap

Full feature parity with the current web map (listed under Phase 2), Sign in with Apple (deferred per ADR-0003 until public submission), public App Store/Play Store listings (copy, screenshots, privacy details, review compliance) — none of these block internal testing, so none are scheduled here. They become their own future phase once internal testing on both platforms is working.
