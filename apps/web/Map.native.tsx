import ClusteredMapView from "react-native-map-clustering";
import { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import type { MapViewProps } from "./Map.types";

// Native half of the platform split (see Map.web.tsx) - react-native-maps
// with the Google provider (ADR-0002), wrapped by react-native-map-clustering
// for dynamic clustering.
export default function MapView({ listings, initialRegion, onMarkerPress }: MapViewProps) {
  return (
    <ClusteredMapView
      style={{ flex: 1 }}
      provider={PROVIDER_GOOGLE}
      initialRegion={{
        latitude: initialRegion.lat,
        longitude: initialRegion.lng,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      }}
    >
      {listings.map((listing) => (
        <Marker
          key={listing.id}
          coordinate={{ latitude: listing.lat, longitude: listing.lng }}
          title={listing.name}
          onPress={() => onMarkerPress?.(listing)}
        />
      ))}
    </ClusteredMapView>
  );
}
