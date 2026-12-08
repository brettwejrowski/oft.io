# PLAN.md

The work queue for this repo (see `~/.claude/CLAUDE.md`, "Plan Through PLAN.md, Delegate All Work"). Any requested work — feature, fix, or refactor, however small — gets an entry here before work starts. The orchestrator is this file's only writer; workers report back in prose and the orchestrator updates the entry from that report.

Not a design doc or a backlog of ideas without a schedule — those belong in `docs/design/` or `docs/adr/`. This tracks only what's queued, in progress, in review, or done.

## Queued

_Nothing queued._

## In Progress

_Nothing in progress._

## In Review

_Nothing in review._

## Done

- **Constrain "search the map" to the current viewport, with a result-count floor** — a new `MapBoundsReporter` (`Map.web.tsx`) reports the live map's actual viewport on `"idle"`, fed through to `searchPlacesByText`, which now hard-restricts (`locationRestriction`) its primary pass to it instead of the old static-center `locationBias` guess; a restricted pass that comes up short is topped up with the previous unconstrained search, deduplicated, in-viewport results first. Target count is a named constant, `SEARCH_RESULT_COUNT = 10` in `apps/web/places.ts`. `AddLocationModal`'s own unrelated search is untouched (never passes bounds). Independently reviewed: diff surgical across 5 files, typecheck clean, exact marker counts and network-call counts confirmed live for both the restricted case (1 API call, all pins on-screen) and the floor/top-up case (2 API calls, still 10 results, no duplicates), `AddLocationModal` regression-checked.
- **Google photo + Maps link on unsaved search results** — `SearchResultDetail` now lazily fetches (via `fetchPlaceDetails`, scoped to the one clicked result, not every suggestion) and shows a photo and a "View on Google Maps" link for a search pin that isn't yet a saved Listing, with a stale-fetch guard so a fast second click can't be clobbered by a slower first one's response. Independently reviewed: diff scoped to `apps/web/places.ts` + `apps/web/SearchResultDetail.tsx`, typecheck clean, race condition forced live and confirmed correct, `AddLocationModal` unaffected.
- **Search-the-map redesign, end to end** — replaced the centered "search map" modal with a bottom-bar that expands in place (animated, fixed-height) next to the "+" FAB; moved from a Google Places text dropdown to live pins on the map (new teardrop marker style, with a badge for a result already saved as a Listing); clicking a pin pans to it (no zoom change) and opens an info box — vote/comment for an already-saved place, or a one-button "add to this community" flow otherwise — without clearing the search box or its other result pins.
- **Map marker polish** — submitted-marker size now scales with vote score relative to its own rendered layer; normal↔selected marker transitions animate in place (CSS transition on the existing DOM node) instead of snapping on every click.
- **Page title/favicon** — proper `<title>` and favicon in both dev and production builds (MutationObserver-based fix for dev mode, `public/favicon.png` for the static file itself).
