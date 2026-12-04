export interface MapListing {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export type MarkerKind = "submitted" | "google";

export interface MapViewProps {
  listings: MapListing[];
  // Live Google Places results for the community's name (Q: view-settings
  // toggle, off by default) - a separate, visually distinct marker layer,
  // not backed by our own Listing rows.
  googleResults?: MapListing[];
  initialRegion: { lat: number; lng: number };
  // The listing whose detail sidebar is currently open, if any - that one
  // marker gets the "selected" treatment (bigger, haloed) so it's obvious
  // which pin the sidebar belongs to. Ignored when the id isn't in
  // `listings` (e.g. its marker is currently inside a cluster).
  selectedListingId?: string;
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
  // false disables pan/zoom/click - used for the home page's decorative
  // backdrop map, which isn't meant to be explored.
  interactive?: boolean;
  // true dims the whole map - also for the home page backdrop.
  faded?: boolean;
}
