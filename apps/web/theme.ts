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
  sage500: "#7FA396",
  // Darker sage for text/icons on a sage-tinted background - sage.500
  // itself is ~2.6:1 against its own 10%-tint background, well under
  // WCAG AA's 4.5:1 for normal text. Not in the original spec; added
  // when implementing the chip component and verified at ~5.4:1.
  sage700: "#4A6B5F",
  ink900: "#332C26",
  ink600: "#6B6058",
  ink300: "#AFA398",
  surfaceBg: "#FFFFFF",
  surfaceCard: "#FFFFFF",
  surfaceBorder: "#E8E1D9",
  voteUp: "#7A9E6E",
  voteDown: "#C97C72",
  // Dedicated, more saturated/darker marker colors - distinct from the
  // softer brand.terracotta/sage.500 used in UI chrome. Against real map
  // tiles (full of Google's own red/orange/green POI icons and green
  // parks), the softer brand tones blended in rather than standing out.
  mapMarker: "#C2410C",
  mapCluster: "#2F6B5A",
} as const;

export const darkColors = {
  brandTerracotta: "#E8A185",
  brandTerracottaDeep: "#D98566",
  sage500: "#96B8AC",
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
