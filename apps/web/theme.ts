// Mirrors docs/design/DESIGN_SYSTEM.md exactly - do not hand-roll a hex
// value in a component; add it here first if it's missing.
//
// Dark mode values are defined but not yet wired up to runtime switching:
// activating dark mode without a dark Google Maps tile style would leave
// dark app chrome floating over blindingly light map tiles, which the
// design doc itself flags as worse than shipping light-only for now (see
// "Light & dark mode" in DESIGN_SYSTEM.md). `darkColors` exists so the
// token values are correct and ready the moment that tile style lands.
export const lightColors = {
  brandTerracotta: "#E0896B",
  brandTerracottaDeep: "#C96B4E",
  // A darker, more saturated terracotta for text/icons that need to read
  // on a light terracotta tint (chips, matched search text) - the lighter
  // brand tones above are ~3:1 against white at best, well under WCAG
  // AA's 4.5:1 for normal text; this clears ~9:1. Replaces the old sage
  // accent entirely (no green anywhere in the palette now).
  terracotta700: "#753724",
  ink900: "#332C26",
  ink600: "#6B6058",
  ink300: "#AFA398",
  surfaceBg: "#FFFFFF",
  surfaceCard: "#FFFFFF",
  surfaceBorder: "#E8E1D9",
  voteUp: "#7A9E6E",
  voteDown: "#C97C72",
  // Dedicated marker color - distinct from the softer brand.terracotta
  // used in UI chrome. Against real map tiles (full of Google's own
  // red/orange/green POI icons) brand.terracotta itself blended in rather
  // than standing out, so this sits between the two: warmer and softer
  // than the old safety-orange #C2410C, but still a good deal more
  // saturated than the chrome tone.
  mapMarker: "#D1653C",
  // Marker drop shadow (replaces the old solid ink.900 stroke, which read
  // as a hard outline rather than the "soft drop shadow" the design spec
  // asks for) and the translucent halo ring around the selected marker.
  // Both are rgba rather than hex because they sit over live map tiles.
  mapMarkerShadow: "rgba(51,44,38,0.45)",
  // Darker, tighter shadow for the *unselected* marker specifically - the
  // shared mapMarkerShadow above stays as-is since it's also part of the
  // selected marker's halo treatment, which didn't need changing.
  mapMarkerShadowDefault: "rgba(51,44,38,0.62)",
  mapMarkerHalo: "rgba(209,101,60,0.32)",
  // Same hex as ink900 - a cluster bubble just needs to read as clearly
  // not a single terracotta marker; no green needed to do that.
  mapCluster: "#332C26",
  // Selected-search-pin halo: ink-toned (same rgb as mapMarkerShadow)
  // rather than reusing terracotta's mapMarkerHalo - a terracotta glow
  // around the dark teardrop pin would look like a mismatched borrow from
  // the submitted-listing marker instead of this pin's own selected state.
  mapSearchMarkerHalo: "rgba(51,44,38,0.55)",
} as const;

export const darkColors = {
  brandTerracotta: "#E8A185",
  brandTerracottaDeep: "#D98566",
  ink900: "#F2ECE3",
  ink600: "#BFB4A8",
  ink300: "#7D7266",
  surfaceBg: "#211C18",
  surfaceCard: "#2B2521",
  surfaceBorder: "#3C3430",
  voteUp: "#8FB386",
  voteDown: "#D4948B",
} as const;

export const colors = lightColors;

export const fonts = {
  display: "Fraunces_600SemiBold",
  body: "Figtree_400Regular",
  bodySemibold: "Figtree_600SemiBold",
} as const;

// Letter-spacing per DESIGN_SYSTEM.md's type scale table.
export const tracking = {
  display: -0.2, // ~ -0.01em at 20-28px
  body: 0,
  caption: 0.24, // ~ 0.02em at 12px
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radius = { input: 8, card: 16, pill: 999 } as const;
