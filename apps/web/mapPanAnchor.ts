// Shared by app/[slug].tsx and app/search.tsx: where the mobile "offset
// pan" (Map.web.tsx's MapPanController, via MapViewProps' panTo.anchorPx)
// should put a marker on screen when opening its full detail overlay
// (ListingDetail/SearchResultDetail's mobile layout) - bottom-center, just
// above the bottom-anchored chrome.
//
// MOBILE_OVERLAY_BOTTOM_CLEARANCE mirrors app/[slug].tsx's own fabColumn
// geometry: bottom: spacing.xl (24), a 44px "+" FAB and a 44px collapsed
// SearchMapBar pill stacked with a spacing.sm + 2 (10) gap between them,
// plus a bit of extra breathing room (12) so the pin doesn't sit flush
// against that chrome. app/search.tsx has no fabColumn of its own, but
// uses this same clearance anyway so the overlay's "pop up from the pin"
// behavior reads identically on both pages. Exported so Map.web.tsx's
// mobile tier-1 preview card (MapPreviewOverlay.tsx's `mobile` prop) can
// sit at this exact same clearance - that's what keeps the FAB column
// visible below the card instead of the card overlapping it.
export const MOBILE_OVERLAY_BOTTOM_CLEARANCE = 24 + 44 + 10 + 44 + 12;

export function mobileOverlayAnchorPx(windowWidth: number, windowHeight: number): { x: number; y: number } {
  return { x: windowWidth / 2, y: windowHeight - MOBILE_OVERLAY_BOTTOM_CLEARANCE };
}
