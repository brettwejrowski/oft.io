import ClusteredMapView from "react-native-map-clustering";
import { Marker, PROVIDER_GOOGLE, type MapPressEvent } from "react-native-maps";
import type { MapViewProps } from "./Map.types";

// Native half of the platform split (see Map.web.tsx) - react-native-maps
// with the Google provider (ADR-0002), wrapped by react-native-map-clustering
// for dynamic clustering. `faded` (the home page's decorative backdrop map)
// isn't implemented here yet - native screens aren't this pass's focus.
export default function MapView({
  listings,
  googleResults,
  initialRegion,
  onMarkerPress,
  onMapPress,
  interactive = true,
}: MapViewProps) {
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
      scrollEnabled={interactive}
      zoomEnabled={interactive}
      rotateEnabled={interactive}
      pitchEnabled={interactive}
      onPress={
        onMapPress
          ? (e: MapPressEvent) => onMapPress({ lat: e.nativeEvent.coordinate.latitude, lng: e.nativeEvent.coordinate.longitude })
          : undefined
      }
    >
      {listings.map((listing) => (
        <Marker
          key={listing.id}
          coordinate={{ latitude: listing.lat, longitude: listing.lng }}
          title={listing.name}
          onPress={() => onMarkerPress?.(listing, "submitted")}
        />
      ))}
      {googleResults?.map((listing) => (
        <Marker
          key={listing.id}
          coordinate={{ latitude: listing.lat, longitude: listing.lng }}
          title={listing.name}
          pinColor="dodgerblue"
          onPress={() => onMarkerPress?.(listing, "google")}
        />
      ))}
    </ClusteredMapView>
  );
}
