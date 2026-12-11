import { useWindowDimensions } from "react-native";

// The first responsive breakpoint in this codebase - introduced for the
// mobile full-screen detail overlay (ListingDetail/SearchResultDetail, see
// those files' own `panel`/`panelMobile` styles). 768px is the common
// tablet/phone boundary; anything narrower gets the mobile layout,
// everything at or above it keeps today's desktop-only behavior untouched.
export const MOBILE_BREAKPOINT = 768;

export function isMobileWidth(width: number): boolean {
  return width < MOBILE_BREAKPOINT;
}

// Convenience hook for components that just need "am I on a mobile-width
// screen right now" - wraps RN's useWindowDimensions so the threshold only
// lives in one place (isMobileWidth above). Callers that also need the raw
// width/height (e.g. to compute an on-screen pixel anchor) should call
// useWindowDimensions() themselves and run isMobileWidth on the result
// instead, rather than calling the hook twice.
export function useIsMobileWidth(): boolean {
  const { width } = useWindowDimensions();
  return isMobileWidth(width);
}
