/// <reference types="google.maps" />

export interface GooglePlaceResult {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  // Present for places with a natural extent (cities, neighborhoods,
  // parks) - absent for a single point like a business address. Lets
  // "search map" (Map.web.tsx's panTo) fit the whole place in view
  // instead of guessing one fixed zoom level for every kind of result.
  viewport: { north: number; south: number; east: number; west: number } | null;
}

// Places API (New) - the legacy PlacesService.textSearch can no longer be
// enabled for new Google Cloud projects as of October 2026, so this is the
// only viable path for new projects, not a stylistic choice. Web only for
// now (uses the `google` global loaded by Map.web.tsx's APIProvider); no
// native equivalent is wired up yet.
export async function searchPlacesByText(
  query: string,
  near: { lat: number; lng: number },
  maxResultCount = 10,
): Promise<GooglePlaceResult[]> {
  if (typeof window === "undefined" || !window.google?.maps) return [];

  const { Place } = (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
  const { places } = await Place.searchByText({
    textQuery: query,
    fields: ["displayName", "location", "formattedAddress", "id", "viewport"],
    locationBias: near,
    maxResultCount,
  });

  return places.map((place) => {
    const displayName = place.displayName;
    const name = typeof displayName === "string" ? displayName : ((displayName as { text?: string } | null)?.text ?? "Unknown place");
    return {
      id: place.id ?? `${place.location?.lat() ?? near.lat},${place.location?.lng() ?? near.lng}`,
      name,
      address: place.formattedAddress ?? null,
      lat: place.location?.lat() ?? near.lat,
      lng: place.location?.lng() ?? near.lng,
      viewport: place.viewport?.toJSON() ?? null,
    };
  });
}

export interface PlaceDetails {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  googleMapsUri: string | null;
}

function nameFromDisplayName(displayName: string | { text?: string } | null | undefined): string {
  if (typeof displayName === "string") return displayName;
  return displayName?.text ?? "Unknown place";
}

// Full detail fetch for a known placeId - used when the user taps directly
// on a Google Maps POI icon while picking a spot for a new location, so the
// add-location form can be prefilled with the real name/address/link
// instead of just the raw coordinates under the pin.
export async function fetchPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  if (typeof window === "undefined" || !window.google?.maps) return null;
  const { Place } = (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
  const place = new Place({ id: placeId });
  await place.fetchFields({ fields: ["displayName", "formattedAddress", "location", "googleMapsURI"] });
  if (!place.location) return null;
  return {
    name: nameFromDisplayName(place.displayName),
    address: place.formattedAddress ?? null,
    lat: place.location.lat(),
    lng: place.location.lng(),
    googleMapsUri: place.googleMapsURI ?? null,
  };
}

// Reverse-geocodes a tapped-on-blank-map point to a full street address, and
// takes a best guess at a name by checking for an established place
// sitting right on top of it (e.g. a restaurant whose icon the user missed
// by a few pixels) - a nearby search is the only way to get a name at all,
// since Geocoder only ever returns addresses, never business names.
export async function reverseGeocodePlace(lat: number, lng: number): Promise<{ name: string | null; address: string | null }> {
  if (typeof window === "undefined" || !window.google?.maps) return { name: null, address: null };

  const geocodePromise = new google.maps.Geocoder()
    .geocode({ location: { lat, lng } })
    .then((r) => r.results[0]?.formatted_address ?? null)
    .catch(() => null);

  const nearbyPromise = google.maps
    .importLibrary("places")
    .then(({ Place }) =>
      (Place as typeof google.maps.places.Place).searchNearby({
        locationRestriction: { center: { lat, lng }, radius: 40 },
        rankPreference: "DISTANCE",
        maxResultCount: 1,
        fields: ["displayName"],
      }),
    )
    .then(({ places }) => (places[0] ? nameFromDisplayName(places[0].displayName) : null))
    .catch(() => null);

  const [address, name] = await Promise.all([geocodePromise, nearbyPromise]);
  return { name, address };
}
