/// <reference types="google.maps" />

export interface GooglePlaceResult {
  id: string;
  name: string;
  address: string | null;
  lat: number;
  lng: number;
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
    fields: ["displayName", "location", "formattedAddress", "id"],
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
    };
  });
}
