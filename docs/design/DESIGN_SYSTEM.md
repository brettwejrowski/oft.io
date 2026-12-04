# oft.io Design System

Visual reference (palette swatches, type specimens, component mockups, light + dark side by side): https://claude.ai/artifact/BnzPdNVgrpRABeo9c867EC

A specification for how the brand and UI components should look. Revision 2: warmer/softer palette, a less technical type pairing, and light/dark as a first-class part of every token rather than an afterthought. Revision 3: light-mode background moved from warm cream to pure white for more contrast.

## Brand direction

oft is "one fucking thing" — the one thing you're always looking for in a new city (pool table, dive bar, sunset view). It should feel like a warm, well-loved local guide a friend wrote for you — not a dev tool, not a generic "trustworthy startup" SaaS look. Tone: direct, a little wry, never corporate; existing in-app copy ("I'm looking for...", "+ Save this spot") already has this voice.

Revision note: the first pass (geometric grotesk type, saturated coral/teal) read as too technical/startup-y. This revision pulls everything warmer and softer — a serif with real character for display type instead of a geometric sans, desaturated terracotta instead of saturated coral/teal, and a warm (not cold-blue-black, not cold-pure-black) neutral scale in both modes.

Revision 4: dropped the sage/green secondary accent entirely - one accent family (terracotta) now covers everything that used to split across "actionable" (terracotta) vs "informational" (sage), including community chips and the map cluster marker. Simpler, and it turned out chips/matched search text are tappable anyway, so the original actionable/informational split didn't hold up.

## Light & dark mode

Every color token below has a light and dark value — there is no "base" theme with dark mode bolted on after. Default to following the device/system appearance (`prefers-color-scheme` on web, the `Appearance` API on native); a manual in-app override toggle is a cheap addition later if wanted, but isn't necessary for v1.

Implementation rule: component code should never hard-code a hex value. Reference the token name (e.g. `surface.card`) and resolve it against whichever mode is active. This is what makes "baked into branding" true rather than aspirational — a new component built against the token names gets dark mode for free.

One cross-cutting consequence worth flagging now, not after: the map tiles themselves (Google Maps Platform, ADR-0002) need a dark style variant too (Google Maps supports this via a JSON `styles` array). A dark-mode app shell around light-mode map tiles would look broken. This is a real implementation task, not covered by app-chrome tokens alone.

## Color

Each row is light / dark.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `brand.terracotta` | `#E0896B` | `#E8A185` | Primary accent. Logo, primary buttons, active states, save-spot accents. Soft and warm, not a saturated "alert" orange. |
| `brand.terracottaDeep` | `#C96B4E` | `#D98566` | Pressed/hover state for terracotta elements. |
| `terracotta.700` | `#753724` | — | Darker terracotta for text/icons that need to read on a light terracotta tint (chips, matched search text) — `brand.terracotta`/`terracottaDeep` are ~3:1 against white at best, under WCAG AA's 4.5:1 for normal text; this clears ~9:1. Not wired up for dark mode yet (see "Light & dark mode"). |
| `ink.900` | `#332C26` | `#F2ECE3` | Primary text, headings. Warm charcoal / warm off-white — never cool blue-black or pure white, which is what made the first pass feel technical. |
| `ink.600` | `#6B6058` | `#BFB4A8` | Secondary text, descriptions, metadata. |
| `ink.300` | `#AFA398` | `#7D7266` | Placeholder text, disabled state, dividers. |
| `surface.bg` | `#FFFFFF` | `#211C18` | App background. Pure white in light mode for maximum contrast against ink/accent colors; warm near-black (not cold `#000`) in dark mode. |
| `surface.card` | `#FFFFFF` | `#2B2521` | Floating header, modals, cards. In light mode this is the *same* white as `surface.bg` — separation comes from `surface.border`/shadow, not a color shift (see Component treatment). In dark mode it still lifts slightly off the background, since dark surfaces read fine with a lightness step that light mode doesn't need. |
| `surface.border` | `#E8E1D9` | `#3C3430` | Hairline borders, dividers. |
| `vote.up` | `#7A9E6E` | `#8FB386` | Upvote active state. Muted moss, not a traffic-light green. |
| `vote.down` | `#C97C72` | `#D4948B` | Downvote active state. Muted dusty rose, not an alarm red. |

Rules:
- Terracotta (in its `terracotta.700` form where contrast demands it) is the one accent family - it now covers both "the user can do this" and "informational label" cases.
- Map markers use `brand.terracotta` (single listing) and `ink.900` (cluster) — not Google's default red teardrop, so oft's data visually reads as distinct from Google's own place pins. See "Map markers" below.
- In dark mode, every accent (terracotta, vote colors) is a lighter/brighter variant of its light-mode value, not the same hex reused — a color tuned for contrast against `#FFFFFF` is under-saturated against `#211C18`.

## Typography

| Role | Typeface | Weight | Letter-spacing | Notes |
| --- | --- | --- | --- | --- |
| Display / wordmark / headings | **Fraunces** | 600 | -0.01em | A soft, characterful serif — replaces the geometric-grotesk display font from the first pass, which read as too technical/engineered. Used for the "oft.io" wordmark, community names, screen titles. |
| Body / UI chrome | **Figtree** | 400 (Regular), 600 (Semibold) | 0 (normal) | Humanist, rounded terminals — warmer than a pure UI-engineered grotesk. Search input, buttons, list rows, comments. Semibold for emphasis, never the heaviest weight at body size. |

Both are free, open-source, available via Google Fonts / `@expo-google-fonts/*` — no licensing step to adopt them.

The "font spacing felt technical" feedback was mostly the previous display font's default tracking reading as wide/engineered. Fraunces at display sizes wants only a *slight* tightening (-0.01em) — serifs don't need the aggressive negative tracking a geometric sans does. Figtree's body tracking should stay at 0; it's already comfortable by default, and tightening a body font hurts legibility for no benefit.

Scale (mobile-first, React Native `fontSize`/`lineHeight`):

| Token | Size / Line height | Letter-spacing | Typeface | Example use |
| --- | --- | --- | --- | --- |
| `display.lg` | 28 / 36 | -0.01em | Fraunces 600 | "oft.io" wordmark, community name header |
| `display.sm` | 20 / 28 | -0.01em | Fraunces 600 | Modal titles, section headers |
| `body.lg` | 16 / 22 | 0 | Figtree 400 | Search input, comment body, primary content |
| `body.sm` | 14 / 20 | 0 | Figtree 400 | Descriptions, secondary metadata |
| `caption` | 12 / 16 | 0.02em | Figtree 600 | "3 places", vote counts, timestamps — the one place a slight *opening* of tracking helps, since it's small, all-caps-leaning label text |

## Iconography

Direction: **rounded stroke, bold weight (2px+), rounded joins — not thin hairline technical lines.** This is also a revision from the first pass, which specified a 1.5px "regular" stroke that read as clinical.

Two tiers:
1. **UI chrome icons** (search, close, back chevron, vote arrows, pin, add) — standardize on **[Phosphor Icons](https://phosphoricons.com)**, `bold` weight (not `regular`/`thin`), which has full React Native support (`phosphor-react-native`) and matches the warmer, friendlier direction. An interim-but-correct choice, not a placeholder.
2. **Community/activity glyphs** — a bespoke pictogram per community (pool cue, cocktail glass, burger, sunset). More illustrative than the UI set; commission these once there are enough real communities to justify a batch. Interim treatment: a colored-circle initial-letter badge, not an invented one-off emoji per community.

## Map markers

- **Single listing, not selected:** a 26px solid `map.marker` circle (a dedicated token: `brand.terracotta` itself disappeared into Google's own POI palette), no border, soft `map.markerShadow` drop shadow. Sizes here are revised up twice from the original 12px/10px spec - verified in the running app that the spec sizes read as nearly invisible against real tiles.
- **Single listing, selected** (its detail sidebar is open): same dot at 36px, 3px `surface.card` ring and a `map.markerHalo` glow around it, raised above every other marker.
- **Cluster:** an `ink.900` filled circle sized proportionally to count (min 32px, capping around 52px), 2px `surface.card` border, same drop shadow, `surface.card` count label in `caption` type. Clicking one fits the cluster's bounds but then backs the zoom off a step and caps it, so the surrounding context doesn't vanish.
- **Google result** (live Places search, view-settings toggle - not yet one of our own Listings): an 18px hollow circle, `ink.300` 2.5px stroke, `surface.card` fill. Deliberately quieter than both terracotta (your data) and ink (a cluster of your data) - it reads as "unclaimed/preview," which is what it is.
- Markers on web are `AdvancedMarkerElement`s with DOM/CSS content rather than vector `Symbol`s - that's what makes a real drop shadow (instead of a hard stroke) possible at all.
- The map tiles need their own dark style (see "Light & dark mode" above) — markers alone don't solve dark mode for the map screens.

## Component treatment

| Component | Light | Dark |
| --- | --- | --- |
| Floating header | `surface.card` at ~96% opacity, 1px `surface.border` bottom hairline, no shadow. | Same structure; the hairline border matters more here since shadows barely read on dark backgrounds. |
| Primary button (Save, Post, Submit) | Pill-shaped (`borderRadius: 999`), `brand.terracotta` fill, `surface.card`-colored label, `brand.terracottaDeep` on press. | Same shape/fill logic with the dark-mode token values — the fill color itself already adjusts via the token. |
| Secondary / ghost button (Cancel, Change, Log out) | No fill, `ink.900` Semibold text, no border. | Same, using dark-mode `ink.900`. |
| Text input | `borderRadius: 8`, 1px `surface.border`, `brand.terracotta` 2px border on focus. Placeholder in `ink.300`. | Same; the border/placeholder tokens already carry dark values. |
| Detail sidebar (ListingDetail) | `surface.card`, docked to the right edge below the floating header, 380px wide, rounded on its left corners (`borderRadius: 16`) with a 1px `surface.border` left hairline and a medium shadow cast leftwards (`shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: {-4,0}`). No dimmed backdrop - the map behind it stays pannable and its markers stay clickable. | Same radius; **replace the shadow with a 1px `surface.border` outline** — a shadow tuned for a light background is nearly invisible on dark and shouldn't be relied on there. |
| Vote control | Pill stepper, neutral/transparent until voted; active direction fills `vote.up`/`vote.down` at 12% opacity background + full-opacity icon. | Same structure with dark-mode vote tokens (already lighter/brighter for contrast). |
| Community chip / tag | Pill, `brand.terracotta` at **18%** opacity background (revised up from an original 10% spec value - verified in the running app that 10% blends to within a few RGB values of pure white against `surface.bg`, reading as an unstyled pill rather than a branded one), `terracotta.700` text, activity glyph at the leading edge once available. `brand.terracotta` text directly on its own tint background measures ~3:1, under WCAG AA's 4.5:1 for normal text - `terracotta.700` clears ~9:1. Also used, unchanged, for the matched-community-name highlight inline in the home page's search box. | Same shape; dark-mode needs the equivalent darker/lighter-text-on-tint treatment when dark mode is actually activated (not done yet, see "Light & dark mode"). |

## Scales

- **Spacing:** 4, 8, 12, 16, 24, 32, 48 — no other values.
- **Radius:** 8 (inputs), 16 (cards/modals), 999 (pills — buttons, chips, the vote control).
- **Elevation:** `low` (header hairline, no shadow) and `medium` (modals — shadow in light mode, 1px border in dark mode per the component table above).

## What this spec does not cover yet

- The bespoke activity-glyph icon set itself (direction specified above; assets are a separate production task).
- The dark map-tile style JSON (flagged above as a real implementation task, not yet produced).
- Native-specific treatment differences (this spec applies to both platforms; appended here if any turn out to be needed, not invented ad hoc in code).
