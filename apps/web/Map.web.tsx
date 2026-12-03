/// <reference types="google.maps" />
import { useEffect, useRef } from "react";
import { APIProvider, Map as GoogleMap, useMap } from "@vis.gl/react-google-maps";
import { MarkerClusterer, type Renderer } from "@googlemaps/markerclusterer";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { MapListing, MapViewProps, MarkerKind } from "./Map.types";
import { colors } from "./theme";

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

// Map markers (docs/design/DESIGN_SYSTEM.md, "Map markers"). `path: 0` is
// google.maps.SymbolPath.CIRCLE, inlined because these are built at module
// scope, before the Maps script (and so `google.maps`) is guaranteed to
// exist yet. Sizes bumped up from the spec's original 12px/10px - against
// real map tiles (full of Google's own colorful POI icons) those read as
// nearly invisible; verified these larger sizes in the running app.
const SUBMITTED_ICON: google.maps.Symbol = {
  path: 0,
  scale: 9,
  fillColor: colors.mapMarker,
  fillOpacity: 1,
  // A dark outline reads as more "graphic"/higher-contrast against real
  // map tiles than the white halo other markers use - softer brand
  // colors with a white border were blending into Google's own palette.
  strokeColor: colors.ink900,
  strokeWeight: 2,
};

// Google result: a hollow "unclaimed/preview" dot - deliberately quieter
// than both terracotta (your data) and sage (a cluster of your data).
const GOOGLE_RESULT_ICON: google.maps.Symbol = {
  path: 0,
  scale: 7,
  fillColor: colors.surfaceCard,
  fillOpacity: 1,
  strokeColor: colors.ink300,
  strokeWeight: 2.5,
};

function clusterRenderer(fillColor: string, textColor: string): Renderer {
  return {
    render: ({ count, position }) => {
      const size = Math.min(48, Math.max(28, 24 + Math.log2(count) * 6));
      return new google.maps.Marker({
        position,
        icon: {
          path: 0,
          scale: size / 2,
          fillColor,
          fillOpacity: 1,
          strokeColor: colors.surfaceCard,
          strokeWeight: 2,
        },
        label: { text: String(count), color: textColor, fontSize: "12px", fontFamily: "Figtree_600SemiBold" },
        zIndex: 1000 + count,
      });
    },
  };
}

const SUBMITTED_CLUSTER_RENDERER = clusterRenderer(colors.mapCluster, colors.surfaceCard);
const GOOGLE_CLUSTER_RENDERER = clusterRenderer(colors.surfaceCard, colors.ink600);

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
  renderer,
  onMarkerPress,
}: {
  listings: MapListing[];
  kind: MarkerKind;
  icon: google.maps.Symbol;
  renderer: Renderer;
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

    clustererRef.current = new MarkerClusterer({ map, markers, renderer });

    return () => {
      clustererRef.current?.clearMarkers();
      markers.forEach((marker) => marker.setMap(null));
    };
  }, [map, listings, kind, icon, renderer, onMarkerPress]);

  return null;
}

export default function MapView({
  listings,
  googleResults,
  initialRegion,
  onMarkerPress,
  onMapPress,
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
          // Google's own map-type toggle ("Map"/"Satellite" text) and the
          // street-view pegman both visually collided with our own header/
          // FAB chrome - neither adds enough value here to keep.
          mapTypeControl={false}
          streetViewControl={false}
          clickableIcons={interactive}
          keyboardShortcuts={interactive}
          onClick={
            onMapPress
              ? (e) => {
                  if (!e.detail.latLng) return;
                  // A click on a Google POI icon still goes through
                  // onMapPress (with its placeId) rather than falling
                  // through to Google's own default info window - the
                  // caller can fetch that place's real details instead of
                  // just the raw coordinates under the pin.
                  if (e.detail.placeId) e.stop();
                  onMapPress(e.detail.latLng, e.detail.placeId ?? undefined);
                }
              : undefined
          }
        >
          <ClusteredMarkers
            listings={listings}
            kind="submitted"
            icon={SUBMITTED_ICON}
            renderer={SUBMITTED_CLUSTER_RENDERER}
            onMarkerPress={onMarkerPress}
          />
          {googleResults && (
            <ClusteredMarkers
              listings={googleResults}
              kind="google"
              icon={GOOGLE_RESULT_ICON}
              renderer={GOOGLE_CLUSTER_RENDERER}
              onMarkerPress={onMarkerPress}
            />
          )}
        </GoogleMap>
      </APIProvider>
      {faded && (
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(255,255,255,0.6)", "rgba(255,255,255,0.93)", "rgba(255,255,255,0.75)"]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: "100%",
  },
});
