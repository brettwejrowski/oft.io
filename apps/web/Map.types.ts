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
  onMarkerPress?: (listing: MapListing, kind: MarkerKind) => void;
  // Fires on a click/tap anywhere on the map background (not on a
  // marker - those go through onMarkerPress instead). Only meaningful
  // when the caller is in some "pick a location" mode; pass undefined
  // the rest of the time rather than always wiring a handler.
  onMapPress?: (coords: { lat: number; lng: number }) => void;
  // false disables pan/zoom/click - used for the home page's decorative
  // backdrop map, which isn't meant to be explored.
  interactive?: boolean;
  // true dims the whole map - also for the home page backdrop.
  faded?: boolean;
}
