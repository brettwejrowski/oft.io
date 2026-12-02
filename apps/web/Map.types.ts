export interface MapListing {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface MapViewProps {
  listings: MapListing[];
  initialRegion: { lat: number; lng: number };
  onMarkerPress?: (listing: MapListing) => void;
}
