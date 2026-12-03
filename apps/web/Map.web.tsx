/// <reference types="google.maps" />
import { useEffect, useRef } from "react";
import { APIProvider, Map as GoogleMap, useMap } from "@vis.gl/react-google-maps";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import { StyleSheet, View } from "react-native";
import type { MapListing, MapViewProps, MarkerKind } from "./Map.types";

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

// Plain colored-circle icon for the "google" marker layer, so it reads as
// visibly distinct from the default red-pin "submitted" layer without
// needing the final brand iconography yet (that's a style-pass task, see
// docs/design/DESIGN_SYSTEM.md - this is layout/functionality only).
const GOOGLE_RESULT_ICON: google.maps.Symbol = {
  path: 0, // google.maps.SymbolPath.CIRCLE - inlined since the enum isn't available before the library loads
  scale: 7,
  fillColor: "#4285F4",
  fillOpacity: 1,
  strokeColor: "#FFFFFF",
  strokeWeight: 2,
};

// Dynamic clustering (ADR-0002 correction): react-native-maps has no web
// implementation, so web gets its own Google Maps integration here while
// native (Map.native.tsx) uses react-native-maps + react-native-map-clustering.
// Markers are created imperatively (classic google.maps.Marker, not the
// newer AdvancedMarker) so this doesn't require a Map ID to be configured
// in Cloud Console on top of the API key - one less setup step.
function ClusteredMarkers({
  listings,
  kind,
  icon,
  onMarkerPress,
}: {
  listings: MapListing[];
  kind: MarkerKind;
  icon?: google.maps.Symbol;
  onMarkerPress?: (listing: MapListing, kind: MarkerKind) => void;
}) {
  const map = useMap();
  const clustererRef = useRef<MarkerClusterer | null>(null);

  useEffect(() => {
    if (!map) return;

    const markers = listings.map((listing: MapListing) => {
      const marker = new google.maps.Marker({
        position: { lat: listing.lat, lng: listing.lng },
        title: listing.name,
        icon,
      });
      if (onMarkerPress) {
        marker.addListener("click", () => onMarkerPress(listing, kind));
      }
      return marker;
    });

    clustererRef.current = new MarkerClusterer({ map, markers });

    return () => {
      clustererRef.current?.clearMarkers();
      markers.forEach((marker) => marker.setMap(null));
    };
  }, [map, listings, kind, icon, onMarkerPress]);

  return null;
}

export default function MapView({
  listings,
  googleResults,
  initialRegion,
  onMarkerPress,
  interactive = true,
  faded = false,
}: MapViewProps) {
  if (!GOOGLE_MAPS_API_KEY) {
    return null;
  }
  return (
    <View style={styles.container}>
      <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={["places"]}>
        <GoogleMap
          style={{ width: "100%", height: "100%" }}
          // Non-interactive maps (the home page's decorative backdrop) use
          // the controlled `center` so it reacts when the user edits their
          // location; interactive maps use `defaultCenter` (initial only)
          // so panning isn't fought by a center prop snapping back.
          {...(interactive
            ? { defaultCenter: { lat: initialRegion.lat, lng: initialRegion.lng } }
            : { center: { lat: initialRegion.lat, lng: initialRegion.lng } })}
          defaultZoom={13}
          gestureHandling={interactive ? "greedy" : "none"}
          disableDefaultUI={!interactive}
          zoomControl={interactive}
          clickableIcons={interactive}
          keyboardShortcuts={interactive}
        >
          <ClusteredMarkers listings={listings} kind="submitted" onMarkerPress={onMarkerPress} />
          {googleResults && (
            <ClusteredMarkers listings={googleResults} kind="google" icon={GOOGLE_RESULT_ICON} onMarkerPress={onMarkerPress} />
          )}
        </GoogleMap>
      </APIProvider>
      {faded && <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.fadeOverlay]} />}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: "100%",
  },
  fadeOverlay: {
    backgroundColor: "rgba(255,255,255,0.7)",
  },
});
