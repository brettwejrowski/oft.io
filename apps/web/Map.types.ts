import type { ListingWithLocation, PublicUser } from "@oft/api";
import type { GooglePlaceResult } from "./places";

export interface MapBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

// What the floating preview card (MapPreviewOverlay, shown in an
// InfoWindow - see Map.web.tsx) is currently showing, if anything - plain
// data only (no JSX) to keep this file framework-neutral. A "listing" is
// reached either by its own submitted marker or a search pin that matches
// an already-saved Listing; "unsaved" is a search pin with no Listing yet.
export type MapPreviewTarget = { kind: "listing"; listing: ListingWithLocation } | { kind: "unsaved"; result: GooglePlaceResult };

export interface MapListing {
  id: string;
  name: string;
  lat: number;
  lng: number;
  // Optional because the Google-results layer (unclaimed places, not our
  // own Listing rows) has no vote/score concept at all - only "submitted"
  // markers use it, to size the pin by relative popularity (Map.web.tsx).
  score?: number;
  // Only set on the `searchResults` layer below - true when this result's
  // placeId matches a Listing's Location already saved in the current
  // community, so its pin can carry a small "also saved here" badge
  // instead of looking like an ordinary unsaved search hit.
  isSavedMatch?: boolean;
}

export type MarkerKind = "submitted" | "google" | "search";

export interface MapViewProps {
  listings: MapListing[];
  // Live Google Places results for the community's name (Q: view-settings
  // toggle, off by default) - a separate, visually distinct marker layer,
  // not backed by our own Listing rows.
  googleResults?: MapListing[];
  // Live "search the map" results (SearchMapBar), shown as their own pin
  // layer rather than a text dropdown. Unrelated to `googleResults` above -
  // that's a standing per-community toggle, this is whatever the search
  // box currently has typed.
  searchResults?: MapListing[];
  // The community's true highest vote score across ALL its saved listings
  // (not scoped to whatever's currently visible/filtered) - needed so an
  // already-saved search marker (searchMarkerContent's saved-match branch,
  // Map.web.tsx) sizes itself identically to how it would size as an
  // ordinary submitted marker. Can't just reuse whatever the submitted
  // layer computes internally: that layer's own `listings` prop is already
  // filtered to exclude anything currently shown as a search match (see
  // [slug].tsx's `mapListings`/`searchResultPlaceIds` de-dupe), so its own
  // internal max-score computation can be missing exactly the listing in
  // question.
  communityMaxScore?: number;
  // zoom is optional - most callers only ever cared about the initial
  // center (defaultZoom's own 13 covered the rest); it's read here too so a
  // viewport carried over via mapViewport.ts (see Map.web.tsx) can restore
  // the zoom level the user actually had, not just the lat/lng.
  initialRegion: { lat: number; lng: number; zoom?: number };
  // The listing whose preview/detail is currently open, if any - that one
  // marker gets the "selected" treatment (bigger, haloed) so it's obvious
  // which pin it belongs to. Ignored when the id isn't in `listings` (e.g.
  // its marker is currently inside a cluster).
  selectedListingId?: string;
  // Same idea as selectedListingId, but for the `searchResults` layer - the
  // Google placeId of whichever search pin's preview/detail is currently
  // open (the /location page for a saved match, SearchResultDetail
  // otherwise), however it got opened. Separate from selectedListingId
  // since the two panels are mutually exclusive but a submitted-marker
  // click should still light up a matching visible search pin.
  selectedSearchResultId?: string;
  onMarkerPress?: (listing: MapListing, kind: MarkerKind) => void;
  // Fires on a click/tap anywhere on the map background, including a
  // Google-owned POI icon (not one of our own markers - those go through
  // onMarkerPress instead). placeId is set when the tap landed on a POI, so
  // the caller can offer to pull its real name/address instead of just the
  // raw coordinates under the pin. Only meaningful when the caller is in
  // some "pick a location" mode; pass undefined the rest of the time
  // rather than always wiring a handler.
  onMapPress?: (coords: { lat: number; lng: number }, placeId?: string) => void;
  // Fires specifically when a Google-owned POI icon is tapped while NOT in
  // a "pick a location" mode (onMapPress takes priority when both would
  // otherwise apply) - replaces Google's own default info-window bubble
  // with the caller's own "add this as a location" UI instead. Web only;
  // react-native-maps has no equivalent concept of a tappable POI icon.
  onPlaceClick?: (placeId: string, latLng: { lat: number; lng: number }) => void;
  // Fires on a click on the map's blank background - not in onMapPress's
  // "pick a location" mode, and not on a POI icon (onPlaceClick). Used to
  // close whatever sidebar/preview is currently open, same as clicking its
  // own close button would.
  onBackgroundClick?: () => void;
  // false disables pan/zoom/click - used for the home page's decorative
  // backdrop map, which isn't meant to be explored.
  interactive?: boolean;
  // true dims the whole map - also for the home page backdrop.
  faded?: boolean;
  // Imperatively re-centers an already-mounted interactive map without
  // changing its zoom (its own `initialRegion`/`defaultCenter` is a
  // one-time initial value only, by design, so panning isn't fought - see
  // the comment on that prop in Map.web.tsx) - set when a search-result
  // pin is clicked, so its info box opens with the pin actually in view
  // even if the search landed somewhere currently off-screen. A fresh
  // object each time, even to the same place, so clicking the same pin
  // twice still re-pans. `bounds`, when present (SearchMapBar's
  // geocode-first "go to this place" check, via [slug].tsx), re-zooms too
  // (fitBounds, in Map.web.tsx's MapPanController) instead of just
  // re-centering - the point there is to frame a whole city/state/zip, not
  // bring a single pin into view.
  // `anchorPx`, when present (the mobile detail-overlay "offset pan" -
  // see mapPanAnchor.ts and MapPreviewOverlay/SearchResultDetail's mobile
  // layout), pans so lat/lng ends up at that exact on-screen pixel
  // (relative to the map div's top-left) instead of dead-center - lets the
  // overlay "pop up from" the marker's new position. Ignored when `bounds`
  // is also set.
  panTo?: ({ lat: number; lng: number; bounds?: MapBounds; anchorPx?: { x: number; y: number } }) | null;
  // Reports the live map's actual viewport once it settles after a pan/
  // zoom/initial load (see MapBoundsReporter in Map.web.tsx) - lets callers
  // (SearchMapBar, via [slug].tsx) constrain "search the map" to what's
  // really on screen instead of a static community-center guess. Web only
  // for now, same as MapBoundsReporter itself.
  onBoundsChanged?: (bounds: MapBounds) => void;
  // Non-null shows MapPreviewOverlay in an InfoWindow anchored at the
  // relevant pin - see [slug].tsx's previewTarget state and
  // handleOpenPreviewDetail for how a marker click sets this before the
  // full info box opens.
  previewTarget?: MapPreviewTarget | null;
  // Needed by MapPreviewOverlay's own vote-casting.
  user?: PublicUser | null;
  // Promotes the current previewTarget to its full info box - the
  // /location page for a saved Listing, SearchResultDetail otherwise (the
  // caller, not MapPreviewOverlay, decides which - see [slug].tsx/
  // search.tsx's own onOpenPreviewDetail).
  onOpenPreviewDetail?: () => void;
  onClosePreview?: () => void;
  // Threaded through to MapPreviewOverlay's own "Log in to add it" hint -
  // same pattern as onOpenPreviewDetail/onClosePreview above.
  onAuthChange?: (user: PublicUser | null) => void;
  // The current community's id - needed so MapPreviewOverlay's quick-add
  // (for an "unsaved" previewTarget) knows which community to add to.
  communityId?: string;
  // The current community's display name, for the overlay's "Add to
  // {communityName}" button label.
  communityName?: string;
  // Fires when the overlay's own quick-add succeeds, so the caller can
  // promote straight into the new Listing's full /location page (mirrors
  // onOpenPreviewDetail's promotion pattern, just triggered by a
  // successful add instead of a click).
  onPreviewAdded?: (listing: ListingWithLocation) => void;
}
