/// <reference types="google.maps" />
import type { MapBounds } from "./Map.types";

export interface GooglePlaceResult {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
}

// Target size for a "search the map" results list - small enough to stay
// readable as pins, big enough that a hard viewport restriction (see
// searchPlacesByText) still has something to top up to.
export const SEARCH_RESULT_COUNT = 10;

function mapPlaceResult(place: google.maps.places.Place, fallback: { lat: number; lng: number }): GooglePlaceResult {
  const displayName = place.displayName;
  const name = typeof displayName === "string" ? displayName : ((displayName as { text?: string } | null)?.text ?? "Unknown place");
  return {
    id: place.id ?? `${place.location?.lat() ?? fallback.lat},${place.location?.lng() ?? fallback.lng}`,
    name,
    address: place.formattedAddress ?? null,
    lat: place.location?.lat() ?? fallback.lat,
    lng: place.location?.lng() ?? fallback.lng,
  };
}

// Places API (New) - the legacy PlacesService.textSearch can no longer be
// enabled for new Google Cloud projects as of October 2026, so this is the
// only viable path for new projects, not a stylistic choice. Web only for
// now (uses the `google` global loaded by Map.web.tsx's APIProvider); no
// native equivalent is wired up yet.
//
// `bounds`, when given (SearchMapBar's "search the map" flow), hard-restricts
// the primary pass to the live viewport via locationRestriction - locationBias
// alone (AddLocationModal's path, which never passes bounds) only nudges
// results toward `near` and was returning hits scattered across the whole
// metro area. A tight viewport can easily come up short of maxResultCount
// real matches though, so a restricted pass under that count is topped up
// with a second, unconstrained (locationBias) pass, viewport results first,
// de-duplicated by place id.
export async function searchPlacesByText(
  query: string,
  near: { lat: number; lng: number },
  bounds?: MapBounds,
  maxResultCount = SEARCH_RESULT_COUNT,
): Promise<GooglePlaceResult[]> {
  if (typeof window === "undefined" || !window.google?.maps) return [];

  const { Place } = (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
  const fields: ("displayName" | "location" | "formattedAddress" | "id")[] = ["displayName", "location", "formattedAddress", "id"];

  if (!bounds) {
    const { places } = await Place.searchByText({ textQuery: query, fields, locationBias: near, maxResultCount });
    return places.map((place) => mapPlaceResult(place, near));
  }

  const { places: restrictedPlaces } = await Place.searchByText({
    textQuery: query,
    fields,
    locationRestriction: bounds,
    maxResultCount,
  });
  const restricted = restrictedPlaces.map((place) => mapPlaceResult(place, near));
  if (restricted.length >= maxResultCount) return restricted;

  const { places: fallbackPlaces } = await Place.searchByText({ textQuery: query, fields, locationBias: near, maxResultCount });
  const seenIds = new Set(restricted.map((r) => r.id));
  const extra = fallbackPlaces.map((place) => mapPlaceResult(place, near)).filter((r) => !seenIds.has(r.id));
  return [...restricted, ...extra].slice(0, maxResultCount);
}

// Geographic-area place types from the Geocoding API's `types` field -
// checked against a geocode result to tell "go to this place" queries
// (a city/state/zip/country - genuinely political/geographic areas) apart
// from business/POI queries, which either don't geocode cleanly at all or
// come back typed `establishment`/`point_of_interest` instead of any of
// these.
const AREA_TYPES = new Set([
  "locality",
  "sublocality",
  "sublocality_level_1",
  "sublocality_level_2",
  "sublocality_level_3",
  "sublocality_level_4",
  "sublocality_level_5",
  "neighborhood",
  "administrative_area_level_1",
  "administrative_area_level_2",
  "administrative_area_level_3",
  "administrative_area_level_4",
  "administrative_area_level_5",
  "postal_code",
  "country",
]);

export interface GeocodedArea {
  lat: number;
  lng: number;
  bounds?: MapBounds;
}

// SearchMapBar's geocode-first check: before running a place *search*
// (searchPlacesByText, below), see whether the typed query names a
// geographic area instead ("Baltimore, MD") - the user there means "take
// me there," not "find a business literally named that." Uses the plain
// Maps JS `Geocoder` (same class reverseGeocodePlace above already uses),
// not the Places API - a geocode result's `types` is what actually
// distinguishes a political/geographic area from a business, which Places
// text search has no equivalent signal for. Returns null for anything that
// doesn't geocode at all, or that geocodes but isn't area-typed (an
// ordinary business name search will usually land in one of those two
// buckets), so the caller's existing searchPlacesByText fallback runs
// unchanged.
export async function geocodeArea(query: string): Promise<GeocodedArea | null> {
  if (typeof window === "undefined" || !window.google?.maps) return null;

  const result = await new google.maps.Geocoder()
    .geocode({ address: query })
    .then((r) => r.results[0] ?? null)
    .catch(() => null);
  if (!result || !result.types.some((type) => AREA_TYPES.has(type))) return null;

  const viewport = result.geometry.viewport ?? result.geometry.bounds ?? null;
  return {
    lat: result.geometry.location.lat(),
    lng: result.geometry.location.lng(),
    bounds: viewport?.toJSON(),
  };
}

export interface PlaceDetails {
  name: string;
  address: string | null;
  lat: number;
  lng: number;
  googleMapsUri: string | null;
  // Not every place has one, so this can be empty. Capped at 10 - a Place
  // can carry many more than that, and no caller needs the full set.
  photoUrls: string[];
}

function nameFromDisplayName(displayName: string | { text?: string } | null | undefined): string {
  if (typeof displayName === "string") return displayName;
  return displayName?.text ?? "Unknown place";
}

// Full detail fetch for a known placeId - used when the user taps directly
// on a Google Maps POI icon while picking a spot for a new location, so the
// add-location form can be prefilled with the real name/address/link
// instead of just the raw coordinates under the pin. Also the lazy-fetch
// path for a clicked search-result pin's photo/Maps-link (SearchResultDetail) -
// same "resolve one specific placeId once there's a specific one to look
// at" shape, so it's folded into this rather than a near-duplicate function.
export async function fetchPlaceDetails(placeId: string): Promise<PlaceDetails | null> {
  if (typeof window === "undefined" || !window.google?.maps) return null;
  const { Place } = (await google.maps.importLibrary("places")) as google.maps.PlacesLibrary;
  const place = new Place({ id: placeId });
  await place.fetchFields({ fields: ["displayName", "formattedAddress", "location", "googleMapsURI", "photos"] });
  if (!place.location) return null;
  return {
    name: nameFromDisplayName(place.displayName),
    address: place.formattedAddress ?? null,
    lat: place.location.lat(),
    lng: place.location.lng(),
    googleMapsUri: place.googleMapsURI ?? null,
    photoUrls: place.photos?.slice(0, 10).map((photo) => photo.getURI({ maxWidth: 600 })) ?? [],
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
