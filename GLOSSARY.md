# Glossary

Domain vocabulary for oft.io. This file describes *concepts and relationships only* — no implementation details.

## Core entities (v1)

### Community
A named, platform-wide-unique topic built around a single activity or item (e.g. "Dive Bars", "Smash Burgers", "Sunset Views"). Any logged-in user may create one instantly and becomes its first Moderator. Community names must be unique (case-insensitive canonical name/slug) so that free-text search can map a phrase to exactly one Community.

### Location
A standalone representation of a physical place (name, address, lat/lng, a dedup key from an external places lookup). A Location is **not** owned by any single Community — the same physical place can be tagged into many Communities. This is the key divergence from a Reddit-style model, where a post belongs to exactly one subreddit.

### Listing
The membership record joining a Location to a Community ("this place belongs to this Community"). Any logged-in user may create a Listing. Votes and Comments attach to a Listing — not to the bare Location and not to the Community — so the same physical place can carry different vote tallies and different comments for each Community it belongs to (e.g. separate scores for "great dive bar" vs. "great smash burger spot").

### User
A platform account, created via Google OAuth. Browsing and searching require no login; contributing a Listing, voting, commenting, moderating, and creating a Community all require login.

### Vote
A per-User, per-Listing up/down signal. Popularity/ranking algorithms built on Votes operate on a long timescale (weeks/months), not a short one (minutes/hours) — exact ranking formula is an implementation decision, not a modeling one.

### Comment
A flat (non-threaded) piece of text attached to a Listing — conceptually closer to a Yelp/Google review than a Reddit comment thread.

### Moderator
A role join between a User and a Community. A Community can have multiple Moderators. The creator is auto-promoted to Moderator on creation; existing Moderators can promote other Users. Moderation for v1 is **after-the-fact**: Listings and Comments go live immediately on creation, and Moderators remove bad ones rather than approving them beforehand.

### RelatedCommunity
A computed (not manually curated) relationship between two Communities, derived from how much their Listing sets overlap (e.g. Jaccard similarity on shared Locations), recomputed in a periodic batch job rather than live.

### ExternalLink
A Location may carry any number of external links (label + URL) — e.g. Google Maps, Yelp. Represented as an open list rather than fixed columns, so a new site type never requires a schema change.

## Combining Communities (set-theory search)

A central feature: a free-text query like "dive bars with smash burgers" resolves to the **intersection** of two Communities' Listing sets (places tagged into both); "smash burgers or spicy chicken sandwiches" resolves to their **union**. For v1 this is done via lightweight heuristic parsing (splitting on connector words like "with"/"and" vs. "or", then fuzzy-matching the remaining phrase against Community names) — not an LLM call. Boosting intersection members within a union result (so a place in both communities ranks above a place in only one) is a nice-to-have for later tuning, not a v1 requirement.

## Deferred (future features, explicitly out of scope for v1)

- **Geo-scoped Moderator** — binding a Moderator's authority to a geographic area (e.g. "moderates sushi places in Portland, OR") rather than an entire Community. v1 Moderators are Community-wide with no geographic restriction.
- **Auto-moderation** — automated spam/abuse prevention (e.g. minimum account age before posting/creating, spam heuristics) for Listings and Community creation, which are both open to any logged-in user in v1.
- **List** — a User's personal curated collection of Locations, separate from the five core v1 entities (Community, Location, User, Vote, Comment).
- **LLM-based query interpretation** — upgrading the heuristic Community-combination parser to a small/local LLM for more flexible natural-language understanding.
- **Sign in with Apple** — required by Apple App Store review guidelines once the iOS app is submitted for public release (not required for development/TestFlight builds); v1 ships with Google OAuth only.
