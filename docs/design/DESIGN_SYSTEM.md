# oft.io Design System

Visual reference (palette swatches, type specimens, component mockups): https://claude.ai/artifact/BnzPdNVgrpRABeo9c867EC

A specification for how the brand and UI components should look. This is the source of truth for colors, type, iconography, and component treatment — implementation (custom map markers, real icon assets, font loading) is tracked separately and should conform to this spec, not the other way around.

## Brand direction

oft is "one fucking thing" — the one thing you're always looking for in a new city (pool table, dive bar, sunset view). The product should feel like a confident, opinionated local guide, not a neutral data table. Tone: direct, a little wry, never corporate. Existing in-app copy ("I'm looking for...", "+ Save this spot") already has this voice — keep writing in it.

Visual personality: **AllTrails' clarity crossed with a well-designed zine's confidence.** Clean wayfinding (it's a map app, legibility always wins) with a warm, slightly irreverent accent color and bold display type, not a generic SaaS-blue "trustworthy startup" look.

## Color

| Token | Hex | Use |
| --- | --- | --- |
| `brand.coral` | `#FF5A36` | Primary brand color. Logo, primary buttons, active states, the "you are here"/save-spot accents. |
| `brand.coralDark` | `#E6431F` | Pressed/hover state for coral elements. |
| `ink.900` | `#14171F` | Primary text, headings. |
| `ink.600` | `#4A4F5C` | Secondary text, descriptions, metadata. |
| `ink.300` | `#9DA3B0` | Placeholder text, disabled state, dividers. |
| `surface.bg` | `#FBFAF8` | App background (warm off-white, not stark `#FFF`). |
| `surface.card` | `#FFFFFF` | Floating header, modals, cards — pure white to lift off the warm background. |
| `surface.border` | `#ECEAE5` | Hairline borders, dividers. |
| `teal.500` | `#0E6B6B` | Secondary accent: related-community chips, cluster badges. Deliberately not coral, so it reads as "informational" rather than "action." |
| `vote.up` | `#1B8A5A` | Upvote active state. Standard semantic green — clarity beats cleverness here. |
| `vote.down` | `#D64545` | Downvote active state. |

Rules:
- Coral is for things the user can *do* (save, submit, primary CTA) or that are *currently active* (selected vote). It is never used for purely informational text/badges — that's teal.
- Never put coral text on a white background below 16px — it fails contrast at small sizes. Use `ink.900` for small text, reserve coral for buttons/icons/large type.
- Map markers are custom (see "Map markers" below), not the default Google Maps red teardrop — a marker in Google's own red would blend into Google's own POI pins and undercut the "this is oft's data, not Google's" distinction.

## Typography

| Role | Typeface | Weight | Notes |
| --- | --- | --- | --- |
| Display / wordmark / headings | **Space Grotesk** | 700 (Bold) | Geometric, confident, a little unusual at display size without being illegible. Used for the "oft.io" wordmark, community names, screen titles. |
| Body / UI chrome | **Inter** | 400 (Regular), 600 (Semibold) | Workhorse UI font — search input, buttons, list rows, comments. Semibold for emphasis (names, labels), never Bold at body size (Space Grotesk Bold already owns "loud"). |

Both are free, open-source, and available via Google Fonts / `@expo-google-fonts/*` packages — no licensing step needed to adopt them.

Scale (mobile-first, React Native `fontSize`/`lineHeight`):

| Token | Size / Line height | Typeface | Example use |
| --- | --- | --- | --- |
| `display.lg` | 28 / 34 | Space Grotesk 700 | "oft.io" wordmark, community name header |
| `display.sm` | 20 / 26 | Space Grotesk 700 | Modal titles, section headers |
| `body.lg` | 16 / 22 | Inter 400 | Search input, comment body, primary content |
| `body.sm` | 14 / 20 | Inter 400 | Descriptions, secondary metadata |
| `caption` | 12 / 16 | Inter 600 | "3 places", vote counts, timestamps |

## Iconography

Direction: **rounded-cap outline icons, 1.5px stroke, on a 24px grid**, consistent corner radius across the set — never mix stroke weights or mix filled + outline icons in the same screen.

Two tiers:
1. **UI chrome icons** (search, close, back chevron, vote arrows, pin, add) — until a bespoke set is commissioned, standardize on **[Phosphor Icons](https://phosphoricons.com)**, `regular` weight, which already matches the 1.5px-stroke/rounded-cap direction and has full React Native support (`phosphor-react-native`). This is an interim-but-correct choice, not a placeholder to rip out later.
2. **Community/activity glyphs** — a small pictogram per community representing its activity (pool cue for "Dive Bars," a cocktail glass, a burger, a sunset). These are bespoke and more illustrative than the UI icon set — commission or hand-draw these once there are enough real communities to justify a batch; use a plain colored-circle initial-letter badge as the interim treatment (same pattern Slack/Discord use for avatars before a custom icon exists) rather than inventing one-off emoji choices per community.

## Map markers

- **Single listing, not selected:** an 12px solid `brand.coral` circle, 2px white border, soft drop shadow. Deliberately a plain dot, not a teardrop pin — reads as "a point of data," distinct from Google's own place pins.
- **Single listing, selected** (detail panel open): same dot, scaled to 16px, with a thin `ink.900` outer ring.
- **Cluster:** a `teal.500` filled circle sized proportionally to count (min 28px, capping growth around 48px), white count label in `caption` type. Teal (not coral) because a cluster is informational ("here are N places"), not an actionable single item.

## Component treatment

| Component | Treatment |
| --- | --- |
| Floating header (home, community page) | `surface.card` at ~96% opacity, 1px `surface.border` bottom hairline, no shadow (the hairline is enough separation from the map beneath it). |
| Primary button (Save, Post, Submit) | Fully pill-shaped (`borderRadius: 999`), `brand.coral` fill, white Inter Semibold label, `brand.coralDark` on press. |
| Secondary / ghost button (Cancel, Change, Log out) | No fill, `ink.900` Inter Semibold text, no border — these should look like links, not competing buttons. |
| Text input (search, manual place entry) | `borderRadius: 8`, 1px `surface.border`, `brand.coral` 2px border on focus. Placeholder text in `ink.300`. |
| Modal / detail panel (ListingDetail) | `surface.card`, `borderRadius: 16`, medium shadow (more pronounced than the header's — this needs to read as "floating above everything," the header only needs to read as "above the map"). |
| Vote control | Pill-shaped stepper, neutral/transparent until the user has voted; the active direction (up or down) fills with `vote.up`/`vote.down` at 12% opacity background + full-opacity icon. |
| Community chip / tag | Pill shape, `teal.500` at 10% opacity background, `teal.500` text, activity glyph (see Iconography) at the leading edge once available. |

## Scales

- **Spacing:** 4, 8, 12, 16, 24, 32, 48 — no other values. Every margin/padding in the app should hit one of these.
- **Radius:** 8 (inputs), 16 (cards/modals), 999 (pills — buttons, chips, the vote control).
- **Elevation:** two levels only. `low` (header hairline, no shadow) and `medium` (modals: `shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: {0, 4}` as a starting point — tune against real devices, not just the simulator).

## What this spec does not cover yet

- Dark mode (out of scope until there's a reason to need it — not asked for).
- The bespoke activity-glyph icon set itself (direction specified above; the actual assets are a separate commissioning/production task).
- Native-specific treatment differences (this spec applies to both platforms; native-only adjustments, if any turn out to be needed, get appended here, not invented ad hoc in code).
