// Where the map was last actually looking - shared across every page that
// renders one (Map.web.tsx writes it, app/[slug].tsx and app/search.tsx
// read it), so navigating between them doesn't reset the user's pan/zoom.
//
// This is deliberately just an in-memory module variable, not localStorage
// (contrast recentHistory.ts, which does want to survive a reload): a
// client-side navigation between pages never reloads the JS bundle, so a
// plain variable already survives exactly the transitions that matter here
// (switching communities via the header, a /search redirect). A hard
// reload starting over with no memory is fine - geolocation itself doesn't
// re-prompt once granted, so the home page's own effect just resolves the
// real location again, fast and silently.
export interface MapViewport {
  lat: number;
  lng: number;
  // Omitted when the source didn't have an opinion on zoom (e.g. a
  // geolocation result) - callers fall back to their own default.
  zoom?: number;
}

let lastViewport: MapViewport | null = null;

export function getLastViewport(): MapViewport | null {
  return lastViewport;
}

export function setLastViewport(viewport: MapViewport): void {
  lastViewport = viewport;
}
