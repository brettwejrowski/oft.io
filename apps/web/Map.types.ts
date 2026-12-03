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
  // false disables pan/zoom/click - used for the home page's decorative
  // backdrop map, which isn't meant to be explored.
  interactive?: boolean;
  // true dims the whole map - also for the home page backdrop.
  faded?: boolean;
}
