/// <reference types="google.maps" />

export interface GeocodedLocation {
  label: string;
  lat: number;
  lng: number;
}

// google.maps.Geocoder is part of the core Maps JS bundle (no extra
// `libraries` entry needed, unlike Places) - but it isn't available until
// the script APIProvider injects has actually loaded, which on first page
// load can race with a geolocation callback. Poll briefly rather than
// failing outright on that race.
function waitForGoogleMaps(timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window !== "undefined" && window.google?.maps) {
      resolve(true);
      return;
    }
    const start = Date.now();
    const interval = setInterval(() => {
      if (typeof window !== "undefined" && window.google?.maps) {
        clearInterval(interval);
        resolve(true);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        resolve(false);
      }
    }, 200);
  });
}

function extractCityState(components: google.maps.GeocoderAddressComponent[]): string {
  const locality =
    components.find((c) => c.types.includes("locality"))?.long_name ??
    components.find((c) => c.types.includes("postal_town"))?.long_name ??
    components.find((c) => c.types.includes("administrative_area_level_2"))?.long_name;
  const state = components.find((c) => c.types.includes("administrative_area_level_1"))?.short_name;
  return [locality, state].filter(Boolean).join(", ") || "Unknown location";
}

export async function reverseGeocode(lat: number, lng: number): Promise<GeocodedLocation | null> {
  if (!(await waitForGoogleMaps())) return null;
  const geocoder = new google.maps.Geocoder();
  const { results } = await geocoder.geocode({ location: { lat, lng } });
  if (!results.length) return null;
  return { label: extractCityState(results[0].address_components), lat, lng };
}

export async function forwardGeocode(address: string): Promise<GeocodedLocation | null> {
  if (!(await waitForGoogleMaps())) return null;
  const geocoder = new google.maps.Geocoder();
  const { results } = await geocoder.geocode({ address });
  if (!results.length) return null;
  const location = results[0].geometry.location;
  return { label: extractCityState(results[0].address_components), lat: location.lat(), lng: location.lng() };
}
