/// <reference types="google.maps" />
import { useEffect, useRef } from "react";
import { APIProvider, Map as GoogleMap, useMap } from "@vis.gl/react-google-maps";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import type { MapListing, MapViewProps } from "./Map.types";

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

// Dynamic clustering (ADR-0002 correction): react-native-maps has no web
// implementation, so web gets its own Google Maps integration here while
// native (Map.native.tsx) uses react-native-maps + react-native-map-clustering.
// Markers are created imperatively (classic google.maps.Marker, not the
// newer AdvancedMarker) so this doesn't require a Map ID to be configured
// in Cloud Console on top of the API key - one less setup step.
function ClusteredMarkers({ listings, onMarkerPress }: Pick<MapViewProps, "listings" | "onMarkerPress">) {
  const map = useMap();
  const clustererRef = useRef<MarkerClusterer | null>(null);

  useEffect(() => {
    if (!map) return;

    const markers = listings.map((listing: MapListing) => {
      const marker = new google.maps.Marker({
        position: { lat: listing.lat, lng: listing.lng },
        title: listing.name,
      });
      if (onMarkerPress) {
        marker.addListener("click", () => onMarkerPress(listing));
      }
      return marker;
    });

    clustererRef.current = new MarkerClusterer({ map, markers });

    return () => {
      clustererRef.current?.clearMarkers();
      markers.forEach((marker) => marker.setMap(null));
    };
  }, [map, listings, onMarkerPress]);

  return null;
}

export default function MapView({ listings, initialRegion, onMarkerPress }: MapViewProps) {
  if (!GOOGLE_MAPS_API_KEY) {
    return null;
  }
  return (
    <APIProvider apiKey={GOOGLE_MAPS_API_KEY}>
      <GoogleMap
        style={{ width: "100%", height: "100%" }}
        defaultCenter={{ lat: initialRegion.lat, lng: initialRegion.lng }}
        defaultZoom={13}
        gestureHandling="greedy"
        disableDefaultUI={false}
      >
        <ClusteredMarkers listings={listings} onMarkerPress={onMarkerPress} />
      </GoogleMap>
    </APIProvider>
  );
}
