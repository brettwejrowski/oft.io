/// <reference types="google.maps" />
import { useCallback, useEffect, useRef } from "react";
import { APIProvider, InfoWindow, Map as GoogleMap, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import {
  MarkerClusterer,
  type Marker,
  type Renderer,
  type onClusterClickHandler,
} from "@googlemaps/markerclusterer";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { MapListing, MapViewProps, MarkerKind } from "./Map.types";
import MapPreviewOverlay from "./MapPreviewOverlay";
import { setLastViewport } from "./mapViewport";
import { MOBILE_OVERLAY_BOTTOM_CLEARANCE } from "./mapPanAnchor";
import { isMobileWidth } from "./responsive";
import { colors, fonts, radius, spacing } from "./theme";

// Mobile-width tier-1 preview only (see styles.mobilePreviewCard below) -
// how much map stays visible on the left/right of the card, mirroring the
// old ListingDetail panelMobile's identical MOBILE_MARGIN.
const MOBILE_PREVIEW_MARGIN = 20;

// Mobile-only caret below the preview card (Fix 2) - a rotated square half
// hidden behind the card's own opaque background, half poking out below it
// as a triangle tip, standing in for the tail Google's InfoWindow draws
// for free on desktop.
const MOBILE_PREVIEW_CARET_SIZE = 14;

const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

// AdvancedMarkerElement (which is what lets a marker be real DOM, and so
// carry a real CSS drop shadow - google.maps.Symbol only ever supported a
// solid stroke) requires the map to be created with a Map ID. "DEMO_MAP_ID"
// is Google's own public development Map ID: it works with any API key with
// no Cloud Console setup, which keeps `pnpm dev` zero-config.
//
// MANUAL SETUP STILL WORTH DOING BEFORE PRODUCTION: create a Map ID
// (Cloud Console > Google Maps Platform > Map management, map type
// "JavaScript", rendering "Vector") and set EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID
// to it. DEMO_MAP_ID is documented as development-only, isn't covered by
// an SLA, and can't carry cloud-based map styling.
const MAP_ID = process.env.EXPO_PUBLIC_GOOGLE_MAPS_MAP_ID ?? "DEMO_MAP_ID";

// Map markers (docs/design/DESIGN_SYSTEM.md, "Map markers"). Sizes are in
// CSS px and have been bumped twice from the spec's original 12px/10px:
// against real map tiles (full of Google's own colorful POI icons) the
// spec sizes read as nearly invisible, and the first bump still read as
// small once the hard ink.900 outline was dropped for a drop shadow.
const SUBMITTED_SIZE = 26;
const SUBMITTED_SELECTED_SIZE = 36;
const GOOGLE_RESULT_SIZE = 18;
const SEARCH_PIN_WIDTH = 26;
const SEARCH_PIN_HEIGHT = 34;
const SEARCH_PIN_SELECTED_WIDTH = 34;
const SEARCH_PIN_SELECTED_HEIGHT = 44;
// Above every unselected marker and above the cluster bubbles, so the pin
// the open sidebar belongs to is never buried.
const SELECTED_Z_INDEX = 2000;
// Above ordinary submitted/google markers and cluster bubbles (which run
// 1000+count) but below SELECTED_Z_INDEX - a search pin is what the user
// just asked to look at, so it shouldn't end up hidden under a same-spot
// cluster bubble, but an already-open listing's selected marker still
// wins if the two ever coincide.
const SEARCH_RESULT_Z_INDEX = 1500;

// A marker is a plain DOM circle rather than a vector google.maps.Symbol
// precisely so it can have `box-shadow` - a soft drop shadow lifts the pin
// off the tiles the way the dark outline used to, without the hard
// "sticker" edge.
function circleMarkerContent(options: {
  size: number;
  fill: string;
  shadow: string;
  borderColor?: string;
  borderWidth?: number;
  label?: string;
  labelColor?: string;
}): HTMLElement {
  const el = document.createElement("div");
  el.style.width = `${options.size}px`;
  el.style.height = `${options.size}px`;
  el.style.boxSizing = "border-box";
  el.style.borderRadius = "50%";
  el.style.backgroundColor = options.fill;
  el.style.boxShadow = options.shadow;
  if (options.borderColor) {
    // Longhand, not the `border` shorthand - restyleSubmittedMarker below
    // needs to animate borderWidth alone on selection change without
    // re-stating (or accidentally resetting) the color/style every time.
    el.style.borderStyle = "solid";
    el.style.borderColor = options.borderColor;
    el.style.borderWidth = `${options.borderWidth ?? 2}px`;
  }
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.cursor = "pointer";
  // An AdvancedMarkerElement anchors its content by the bottom center (it
  // assumes a teardrop pin); these are circles, so nudge them down half
  // their own height to sit centered on the actual coordinate - the same
  // place the old Symbol circles sat.
  el.style.transform = "translateY(50%)";
  // Lets restyleSubmittedMarker's in-place size/shadow swap (normal <->
  // selected) animate smoothly instead of snapping - harmless on the
  // other marker kinds, which never touch these properties again after
  // creation.
  el.style.transition = "width 160ms ease, height 160ms ease, box-shadow 160ms ease, border-width 160ms ease";
  if (options.label) {
    const text = document.createElement("span");
    text.textContent = options.label;
    text.style.color = options.labelColor ?? colors.surfaceCard;
    text.style.fontSize = "12px";
    text.style.fontFamily = fonts.bodySemibold;
    text.style.lineHeight = "1";
    el.appendChild(text);
  }
  return el;
}

// How much bigger/smaller a pin reads next to its neighbors, by vote
// score: a 0 or 1 score (the common case - unvoted or a lone self-upvote
// from submitting, see location.ts) is the baseline size; the
// highest-scored Listing in the current `listings` set (the most popular
// one "in that area," since `listings` is already scoped to whichever
// community/communities are on screen) reads at 2x; anything negative
// reads at half size, flagging it as unpopular at a glance. Scores
// between 1 and the max interpolate linearly rather than jumping straight
// to 2x, so a modest lead doesn't look identical to a landslide one.
function markerSizeScale(score: number, maxScore: number): number {
  if (score < 0) return 0.5;
  if (score <= 1 || maxScore <= 1) return 1;
  return 1 + Math.min(1, (score - 1) / (maxScore - 1));
}

function submittedMarkerContent(selected: boolean, listing: MapListing, maxScore: number): HTMLElement {
  const scale = markerSizeScale(listing.score ?? 0, maxScore);
  return selected
    ? circleMarkerContent({
        size: SUBMITTED_SELECTED_SIZE * scale,
        fill: colors.mapMarker,
        // Halo ring + a deeper shadow: reads as "this is the one you have
        // open" at a glance without changing the marker's hue, so it's
        // still obviously the same kind of pin.
        shadow: `0 0 0 6px ${colors.mapMarkerHalo}, 0 4px 10px ${colors.mapMarkerShadow}`,
        borderColor: colors.surfaceCard,
        borderWidth: 3,
      })
    : circleMarkerContent({
        size: SUBMITTED_SIZE * scale,
        fill: colors.mapMarker,
        // Darker and tighter than the selected marker's shadow (which is
        // fine as-is) - this one needed to read as more "grounded" against
        // the tiles rather than floating.
        shadow: `0 1px 3px ${colors.mapMarkerShadowDefault}`,
        borderColor: colors.surfaceCard,
        borderWidth: 1,
      });
}

// Restyles an already-mounted submitted marker's DOM node in place for a
// normal<->selected change, instead of ClusteredMarkers tearing the whole
// marker down and building a fresh one - a swapped-in node has no "before"
// state to transition from, so it would just snap to its new size instead
// of growing/shrinking.
function restyleSubmittedMarker(el: HTMLElement, selected: boolean, listing: MapListing, maxScore: number): void {
  const scale = markerSizeScale(listing.score ?? 0, maxScore);
  const size = (selected ? SUBMITTED_SELECTED_SIZE : SUBMITTED_SIZE) * scale;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.boxShadow = selected
    ? `0 0 0 6px ${colors.mapMarkerHalo}, 0 4px 10px ${colors.mapMarkerShadow}`
    : `0 1px 3px ${colors.mapMarkerShadowDefault}`;
  el.style.borderWidth = `${selected ? 3 : 1}px`;
}

// An already-saved "search the map" match: the same circle an ordinary
// submitted marker would be (same shape/size/vote-scaling - reused via
// submittedMarkerContent, not reimplemented), with a small magnifying-glass
// glyph overlaid so it still reads as "this is a search hit" rather than
// looking identical to every other saved pin. circleMarkerContent (which
// submittedMarkerContent calls) already centers its content via flex, and
// submitted markers never set a `label`, so overwriting innerHTML here
// can't clobber anything.
function savedMatchSearchMarkerContent(selected: boolean, listing: MapListing, maxScore: number): HTMLElement {
  const el = submittedMarkerContent(selected, listing, maxScore);
  el.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="11" cy="11" r="7" stroke="${colors.surfaceCard}" stroke-width="2.2" fill="none"/>
      <line x1="16" y1="16" x2="20" y2="20" stroke="${colors.surfaceCard}" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `;
  return el;
}

// Google result: a hollow "unclaimed/preview" dot - deliberately quieter
// than both terracotta (your data) and ink (a cluster of your data).
function googleMarkerContent(): HTMLElement {
  return circleMarkerContent({
    size: GOOGLE_RESULT_SIZE,
    fill: colors.surfaceCard,
    shadow: `0 1px 3px ${colors.mapMarkerShadow}`,
    borderColor: colors.ink300,
    borderWidth: 2.5,
  });
}

// "Search the map" result: a teardrop pin, not a circle - submitted and
// Google-layer markers are both dots, so a different silhouette reads as
// "this is what you just searched for" rather than a third flavor of dot.
// A magnifying-glass glyph (lens + handle) sits in the pin's head, reading
// as "this is a search hit" rather than a blank dot. The small terracotta
// badge (only when the place is also a saved Listing) answers "is this
// already on oft.io" - it sits in the opposite corner from the glass so
// the two never collide. Shared by both searchMarkerContent (initial
// build) and restyleSearchMarker (in-place selection restyle) so the
// markup only lives in one place.
function searchPinMarkup(selected: boolean, saved: boolean): string {
  const width = selected ? SEARCH_PIN_SELECTED_WIDTH : SEARCH_PIN_WIDTH;
  const height = selected ? SEARCH_PIN_SELECTED_HEIGHT : SEARCH_PIN_HEIGHT;
  return `
    <svg width="${width}" height="${height}" viewBox="0 0 26 34" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M13 0C5.82 0 0 5.82 0 13c0 9.75 13 21 13 21s13-11.25 13-21C26 5.82 20.18 0 13 0z" fill="${colors.ink900}" ${
        selected ? `stroke="${colors.surfaceCard}" stroke-width="1.5"` : ""
      }/>
      <circle cx="12" cy="12" r="4" stroke="${colors.surfaceCard}" stroke-width="1.8" fill="none"/>
      <line x1="15.2" y1="15.2" x2="17.7" y2="17.7" stroke="${colors.surfaceCard}" stroke-width="1.8" stroke-linecap="round"/>
      ${saved ? `<circle cx="20" cy="6" r="5.5" fill="${colors.mapMarker}" stroke="${colors.surfaceCard}" stroke-width="1.5"/>` : ""}
    </svg>
  `;
}

// Sets the wrapping div's size and drop-shadow for a normal<->selected
// change - shared by the initial build and the restyle below. `filter:
// drop-shadow` (rather than box-shadow, which only follows a rectangular
// box) blurs and recolors the SVG's own alpha shape, so a zero-offset
// halo glow actually traces the teardrop's silhouette instead of boxing it.
function styleSearchPin(el: HTMLElement, selected: boolean): void {
  el.style.width = `${selected ? SEARCH_PIN_SELECTED_WIDTH : SEARCH_PIN_WIDTH}px`;
  el.style.height = `${selected ? SEARCH_PIN_SELECTED_HEIGHT : SEARCH_PIN_HEIGHT}px`;
  el.style.filter = selected
    ? `drop-shadow(0 2px 4px ${colors.mapMarkerShadow}) drop-shadow(0 0 5px ${colors.mapSearchMarkerHalo}) drop-shadow(0 0 5px ${colors.mapSearchMarkerHalo})`
    : `drop-shadow(0 2px 3px ${colors.mapMarkerShadow})`;
}

// Its tip sits exactly at the SVG's bottom edge, so (unlike
// circleMarkerContent) it needs no translateY recenter -
// AdvancedMarkerElement's default bottom-center anchor is already correct
// for a teardrop shape, selected or not. An already-saved match
// (isSavedMatch, with a score to size by) instead gets the circle-based
// savedMatchSearchMarkerContent above - only a genuinely-unsaved result
// still gets the teardrop.
function searchMarkerContent(selected: boolean, listing: MapListing, maxScore: number): HTMLElement {
  if (listing.isSavedMatch && listing.score !== undefined) {
    return savedMatchSearchMarkerContent(selected, listing, maxScore);
  }
  const el = document.createElement("div");
  el.style.cursor = "pointer";
  styleSearchPin(el, selected);
  el.innerHTML = searchPinMarkup(selected, Boolean(listing.isSavedMatch));
  return el;
}

// Restyles an already-mounted search marker's DOM node in place for a
// normal<->selected change - same idea as restyleSubmittedMarker, but
// since this pin's whole look is one innerHTML SVG string rather than
// individually-styled sub-elements, "restyle" means regenerating that
// markup via the shared helper above instead of touching individual
// style properties. For an already-saved match, restyleSubmittedMarker
// only ever touches width/height/boxShadow/borderWidth - never innerHTML -
// so the magnifying-glass glyph set at creation time survives untouched.
function restyleSearchMarker(el: HTMLElement, selected: boolean, listing: MapListing, maxScore: number): void {
  if (listing.isSavedMatch && listing.score !== undefined) {
    restyleSubmittedMarker(el, selected, listing, maxScore);
    return;
  }
  styleSearchPin(el, selected);
  el.innerHTML = searchPinMarkup(selected, Boolean(listing.isSavedMatch));
}

// A cluster bubble's size floor: reads a member marker's actual rendered
// size straight off its content element's own style, with no DOM
// measurement needed (and so no need for the element to be attached to the
// document) - every marker in this file (circleMarkerContent,
// styleSearchPin) sets `.content.style.width` directly at creation
// time to its real px size, so parsing that back out is exact.
function markerContentSize(marker: Marker): number {
  if (!("content" in marker) || !(marker.content instanceof HTMLElement)) return 0;
  const size = parseFloat(marker.content.style.width);
  return Number.isNaN(size) ? 0 : size;
}

function clusterRenderer(fillColor: string, textColor: string): Renderer {
  return {
    render: ({ count, position, markers }) => {
      const countBasedSize = Math.min(52, Math.max(32, 28 + Math.log2(count) * 6));
      // The bubble is standing in for every marker it absorbed, so it can
      // never be allowed to render smaller than the largest of them (e.g.
      // a low-count cluster that happens to contain a vote-scaled
      // submitted marker near its 2x max) - the count-based formula above
      // stays the baseline, this just raises it to that floor when needed.
      const size = Math.max(countBasedSize, ...(markers ?? []).map(markerContentSize));
      // Advanced markers for the bubbles too, so clusters and single pins
      // share one shadow treatment instead of one being outlined and the
      // other shadowed.
      return new google.maps.marker.AdvancedMarkerElement({
        position,
        content: circleMarkerContent({
          size,
          fill: fillColor,
          shadow: `0 2px 6px ${colors.mapMarkerShadow}`,
          borderColor: colors.surfaceCard,
          borderWidth: 2,
          label: String(count),
          labelColor: textColor,
        }),
        gmpClickable: true,
        zIndex: 1000 + count,
      });
    },
  };
}

const SUBMITTED_CLUSTER_RENDERER = clusterRenderer(colors.mapMarker, colors.surfaceCard);
const GOOGLE_CLUSTER_RENDERER = clusterRenderer(colors.surfaceCard, colors.ink600);
const SEARCH_CLUSTER_RENDERER = clusterRenderer(colors.ink900, colors.surfaceCard);

// MarkerClusterer's default cluster-click handler is a bare
// `map.fitBounds(cluster.bounds)`, which frames the cluster's own bounding
// box edge to edge - for a visually tight cluster (a few bars on one
// block) that lands somewhere around zoom 20 and every bit of surrounding
// context, including the neighbouring pins, drops out of frame. So the
// fitted zoom is capped at a comfort ceiling. For a geographically
// spread-out cluster, fitBounds already lands at or below that cap, so the
// fit is used as-is with no adjustment. The ceiling must be at least 17,
// not 16: 16 is MarkerClusterer's own default `maxZoom`, and its tree still
// re-clusters at exactly that zoom (it only stops once the map's zoom
// exceeds `maxZoom`), so capping at 16 could leave the very markers the
// click was trying to separate still grouped.
const MAX_CLUSTER_CLICK_ZOOM = 17;

const handleClusterClick: onClusterClickHandler = (_event, cluster, map) => {
  if (!cluster.bounds) return;
  map.fitBounds(cluster.bounds);
  const fitted = map.getZoom();
  if (fitted == null) return;
  map.setZoom(Math.min(fitted, MAX_CLUSTER_CLICK_ZOOM));
};

// Dynamic clustering (ADR-0002 correction): react-native-maps has no web
// implementation, so web gets its own Google Maps integration here while
// native (Map.native.tsx) uses react-native-maps + react-native-map-clustering.
// Markers are created imperatively because MarkerClusterer owns their
// lifecycle (it adds/removes them from the map as clusters form), so the
// declarative <AdvancedMarker> component can't be the one mounting them;
// the marker library itself still comes from the vis.gl hook rather than
// a hand-rolled importLibrary call.
function ClusteredMarkers({
  listings,
  kind,
  renderer,
  buildContent,
  restyleContent,
  onMarkerPress,
  selectedListingId,
}: {
  listings: MapListing[];
  kind: MarkerKind;
  renderer: Renderer;
  buildContent: (selected: boolean, listing: MapListing, maxScore: number) => HTMLElement;
  // Optional: when given, a selection change restyles each already-mounted
  // marker's DOM node in place (see restyleSubmittedMarker) instead of
  // rebuilding the whole marker set, which is what actually lets the CSS
  // transition on that node animate rather than snap. Layers with no
  // "selected" concept (google, search) just omit this.
  restyleContent?: (el: HTMLElement, selected: boolean, listing: MapListing, maxScore: number) => void;
  onMarkerPress?: (listing: MapListing, kind: MarkerKind) => void;
  selectedListingId?: string;
}) {
  const map = useMap();
  const markerLibrary = useMapsLibrary("marker");
  const clustererRef = useRef<MarkerClusterer | null>(null);
  // Keyed by listing id (rather than the old plain array) so the sync
  // effect below can look up "is this id already mounted" in constant time
  // instead of re-scanning the whole layer on every listings change.
  const markerEntriesRef = useRef<Map<string, { marker: google.maps.marker.AdvancedMarkerElement; listing: MapListing }>>(new Map());
  // What each marker's content was last restyled for - lets the restyle
  // effect below skip a marker whose selected/listing/maxScore inputs
  // haven't actually changed since its last restyle, instead of
  // regenerating every marker's content on any `listings` reference change
  // (e.g. a pan-triggered re-search that only actually altered one marker,
  // via searchMapListings' per-id stable references - see [slug].tsx).
  const lastRestyledRef = useRef<Map<string, { selected: boolean; listing: MapListing; maxScore: number }>>(new Map());
  // Mirrors the latest prop into a ref so the rebuild effect can read
  // "what's selected right now" at marker-creation time without taking a
  // dependency on it - selection changes are handled entirely by the
  // restyle effect instead, so a click never tears down and rebuilds
  // every marker in this layer.
  const selectedListingIdRef = useRef(selectedListingId);
  selectedListingIdRef.current = selectedListingId;
  // listings itself is deliberately not a dependency of the rebuild effect
  // below (that's the whole point of the sync effect that follows it), so
  // it needs a ref to read "whatever listings currently are" on the rarer
  // occasions the rebuild effect does fire.
  const listingsRef = useRef(listings);
  listingsRef.current = listings;
  // Same idea, for the sync effect: it only depends on `listings`
  // (plus map/markerLibrary) so a kind/buildContent/onMarkerPress change
  // doesn't also trigger it - that's the rebuild effect's job instead.
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const buildContentRef = useRef(buildContent);
  buildContentRef.current = buildContent;
  const onMarkerPressRef = useRef(onMarkerPress);
  onMarkerPressRef.current = onMarkerPress;

  // Full rebuild: creates the clusterer and every marker from scratch.
  // Fires on mount and on the rare kind/renderer/buildContent/onMarkerPress
  // change, but deliberately not on listings churn - that's handled
  // incrementally by the sync effect below instead, which is what avoids
  // tearing down and recreating every unchanged marker on every pan.
  useEffect(() => {
    if (!map || !markerLibrary) return;

    // "The most popular one in that area" (see markerSizeScale) - scoped
    // to this specific layer's own listings, so a community/search view
    // always has its own clear #1 marker rather than comparing against
    // listings elsewhere on the map.
    const currentListings = listingsRef.current;
    const maxScore = currentListings.reduce((max, l) => Math.max(max, l.score ?? 0), 0);

    const entries = new Map<string, { marker: google.maps.marker.AdvancedMarkerElement; listing: MapListing }>();
    currentListings.forEach((listing: MapListing) => {
      const selected = listing.id === selectedListingIdRef.current;
      const marker = new markerLibrary.AdvancedMarkerElement({
        position: { lat: listing.lat, lng: listing.lng },
        title: listing.name,
        content: buildContent(selected, listing, maxScore),
        gmpClickable: Boolean(onMarkerPress),
        ...(selected ? { zIndex: SELECTED_Z_INDEX } : kind === "search" ? { zIndex: SEARCH_RESULT_Z_INDEX } : {}),
      });
      if (onMarkerPress) {
        // Advanced markers are real custom elements - the DOM event API is
        // what they want (addListener logs a deprecation warning).
        marker.addEventListener("gmp-click", () => onMarkerPress(listing, kind));
      }
      entries.set(listing.id, { marker, listing });
    });
    markerEntriesRef.current = entries;

    clustererRef.current = new MarkerClusterer({
      map,
      markers: Array.from(entries.values()).map((entry) => entry.marker),
      renderer,
      onClusterClick: handleClusterClick,
    });

    return () => {
      // Reads markerEntriesRef.current rather than closing over `entries`
      // directly so a listings-driven add/remove from the sync effect
      // since this ran is still fully cleared - same Map object, just
      // possibly mutated in place by then.
      clustererRef.current?.clearMarkers();
      markerEntriesRef.current.forEach(({ marker }) => {
        marker.map = null;
      });
      markerEntriesRef.current = new Map();
    };
    // selectedListingId is deliberately excluded - see selectedListingIdRef's
    // comment above and the restyle effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, markerLibrary, kind, renderer, buildContent, onMarkerPress]);

  // Incremental sync: on a listings change, diffs against whatever's
  // already mounted instead of tearing the whole layer down - this is the
  // fix for the pan-time flicker, since `listings` getting a new array
  // reference (even for a purely additive change) used to blow away and
  // recreate every unchanged marker too.
  useEffect(() => {
    if (!map || !markerLibrary || !clustererRef.current) return;

    const entries = markerEntriesRef.current;
    const maxScore = listings.reduce((max, l) => Math.max(max, l.score ?? 0), 0);
    const nextIds = new Set(listings.map((l) => l.id));

    const toRemove: google.maps.marker.AdvancedMarkerElement[] = [];
    entries.forEach((entry, id) => {
      if (!nextIds.has(id)) {
        entry.marker.map = null;
        toRemove.push(entry.marker);
        entries.delete(id);
      }
    });
    if (toRemove.length > 0) clustererRef.current.removeMarkers(toRemove);

    const toAdd: google.maps.marker.AdvancedMarkerElement[] = [];
    listings.forEach((listing) => {
      const existing = entries.get(listing.id);
      if (!existing) {
        const selected = listing.id === selectedListingIdRef.current;
        const marker = new markerLibrary.AdvancedMarkerElement({
          position: { lat: listing.lat, lng: listing.lng },
          title: listing.name,
          content: buildContentRef.current(selected, listing, maxScore),
          gmpClickable: Boolean(onMarkerPressRef.current),
          ...(selected ? { zIndex: SELECTED_Z_INDEX } : kindRef.current === "search" ? { zIndex: SEARCH_RESULT_Z_INDEX } : {}),
        });
        if (onMarkerPressRef.current) {
          marker.addEventListener("gmp-click", () => onMarkerPressRef.current?.(listing, kindRef.current));
        }
        entries.set(listing.id, { marker, listing });
        toAdd.push(marker);
      } else if (existing.listing !== listing) {
        // Same place, but a genuinely different listing object (e.g. its
        // score changed after a vote) - refresh the marker's content in
        // place rather than destroying/recreating the marker itself.
        existing.marker.content = buildContentRef.current(listing.id === selectedListingIdRef.current, listing, maxScore);
        existing.listing = listing;
      }
    });
    if (toAdd.length > 0) clustererRef.current.addMarkers(toAdd);
  }, [listings, map, markerLibrary]);

  useEffect(() => {
    if (!restyleContent) return;
    const maxScore = listings.reduce((max, l) => Math.max(max, l.score ?? 0), 0);
    const lastRestyled = lastRestyledRef.current;
    markerEntriesRef.current.forEach(({ marker, listing }, id) => {
      const selected = listing.id === selectedListingId;
      // Same kind-aware baseline as the rebuild effect above - otherwise
      // an unselected "search" marker would drop from SEARCH_RESULT_Z_INDEX
      // back to the default stacking order the moment any selection
      // change fires for this layer, not just when it's deselected itself.
      marker.zIndex = selected ? SELECTED_Z_INDEX : kind === "search" ? SEARCH_RESULT_Z_INDEX : undefined;
      const prev = lastRestyled.get(id);
      // Skip the restyle (and the el.innerHTML/style rewrite it does) when
      // nothing this marker's content actually depends on has changed -
      // otherwise a `listings` reference change that only reflects one
      // genuinely different entry (e.g. one new search result) would still
      // regenerate every other, untouched marker's content on every pan.
      if (prev && prev.selected === selected && prev.listing === listing && prev.maxScore === maxScore) {
        return;
      }
      if (marker.content instanceof HTMLElement) {
        restyleContent(marker.content, selected, listing, maxScore);
      }
      lastRestyled.set(id, { selected, listing, maxScore });
    });
    // Drop bookkeeping for markers the sync effect has since removed, so
    // this map doesn't grow unboundedly across a long session.
    lastRestyled.forEach((_entry, id) => {
      if (!markerEntriesRef.current.has(id)) lastRestyled.delete(id);
    });
  }, [selectedListingId, listings, restyleContent]);

  return null;
}

// panTo is imperative on purpose (see its doc comment on MapViewProps) -
// a plain prop can't re-pan an already-mounted map on its own, so this
// reaches for the live google.maps.Map instance via useMap() instead, the
// same way ClusteredMarkers reaches it to manage marker lifecycles.
// Deliberately never touches zoom for a plain lat/lng pan - a search-pin
// click should bring a pin into view, not also jump the user to a
// different scale than they'd set themselves. `bounds`, when given (a
// geocoded area from SearchMapBar's "go to this place" check), is the one
// case meant to re-zoom too - fitBounds frames the whole city/state/zip
// rather than just centering on a point at whatever zoom already happened
// to be set.
// `anchorPx`'s offset math: rather than centering lat/lng dead-center
// (a plain panTo), this works out the center that instead puts lat/lng at
// a specific on-screen pixel. The map's pixel projection is linear in its
// "world point" (the projection's zoom-0 coordinate space - see
// google.maps.Projection), with a fixed scale of 2^zoom: centering on some
// point C puts C at the div's own center pixel, and any other point P then
// renders at divCenterPx + (worldPoint(P) - worldPoint(C)) * scale. Solving
// that for the C that puts the *target* lat/lng at the desired anchor pixel
// instead of divCenterPx gives the center this pans to.
function panToWithAnchor(map: google.maps.Map, lat: number, lng: number, anchorPx: { x: number; y: number }): boolean {
  const projection = map.getProjection();
  const zoom = map.getZoom();
  const div = map.getDiv();
  if (!projection || zoom == null || !div) return false;

  const targetWorld = projection.fromLatLngToPoint({ lat, lng });
  if (!targetWorld) return false;

  const scale = Math.pow(2, zoom);
  const divCenterPx = { x: div.offsetWidth / 2, y: div.offsetHeight / 2 };
  const centerWorld = new google.maps.Point(
    targetWorld.x - (anchorPx.x - divCenterPx.x) / scale,
    targetWorld.y - (anchorPx.y - divCenterPx.y) / scale,
  );
  const center = projection.fromPointToLatLng(centerWorld);
  if (!center) return false;

  map.panTo(center);
  return true;
}

function MapPanController({ panTo }: { panTo: MapViewProps["panTo"] }) {
  const map = useMap();

  useEffect(() => {
    if (!map || !panTo) return;
    if (panTo.bounds) {
      map.fitBounds(panTo.bounds);
      return;
    }
    // Falls back to a plain centered pan if the projection isn't available
    // yet (only possible before the map's first "idle" - see
    // google.maps.Map.getProjection's own docs) or anchorPx wasn't given.
    if (panTo.anchorPx && panToWithAnchor(map, panTo.lat, panTo.lng, panTo.anchorPx)) return;
    map.panTo({ lat: panTo.lat, lng: panTo.lng });
  }, [map, panTo]);

  return null;
}

// Reports the live viewport up to the caller (see onBoundsChanged's doc
// comment on MapViewProps) on "idle" rather than "bounds_changed" -
// "bounds_changed" fires continuously mid-drag/zoom, which would spam the
// caller with intermediate viewports instead of the one the user actually
// settled on. Also mirrors the settled center/zoom into mapViewport.ts
// regardless of whether a caller even passed onBoundsChanged - that's what
// lets a fresh mount of a *different* page (app/[slug].tsx, app/search.tsx)
// pick up wherever this map was last actually looking, instead of always
// falling back to its own computed default (see those files' initialViewport
// state). Runs for every map, including the home page's non-interactive
// backdrop - its controlled `center` prop still settles into an "idle" once
// geolocation (or a manual location edit) resolves, which is exactly the
// resolved location bug 2 needs to carry forward.
function MapBoundsReporter({ onBoundsChanged }: { onBoundsChanged: MapViewProps["onBoundsChanged"] }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("idle", () => {
      const center = map.getCenter();
      const zoom = map.getZoom();
      if (center) setLastViewport({ lat: center.lat(), lng: center.lng(), zoom });
      const bounds = map.getBounds()?.toJSON();
      if (bounds) onBoundsChanged?.(bounds);
    });
    return () => listener.remove();
  }, [map, onBoundsChanged]);

  return null;
}

// Closes an open preview on a genuine user-drag of the map, same as a
// blank-background click already does (see GoogleMap's onClick below) -
// "dragstart" specifically, not "idle"/"bounds_changed"/"center_changed",
// because it only fires for an actual user-initiated drag gesture, never
// for this file's own programmatic map.panTo()/fitBounds() calls
// (panToWithAnchor, MapPanController above) - confirmed against Google's
// own Map class reference docs, which describe dragstart/drag/dragend as
// firing only "when the user starts/drags/stops dragging the map," unlike
// idle/bounds_changed/center_changed which fire for both user and
// programmatic movement. Without that distinction, opening the overlay
// (which pans the map to tuck the marker behind it) would immediately
// close the very thing it just opened.
function MapDragController({ onBackgroundClick }: { onBackgroundClick: MapViewProps["onBackgroundClick"] }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const listener = map.addListener("dragstart", () => onBackgroundClick?.());
    return () => listener.remove();
  }, [map, onBackgroundClick]);

  return null;
}

export default function MapView({
  listings,
  googleResults,
  searchResults,
  communityMaxScore,
  initialRegion,
  selectedListingId,
  selectedSearchResultId,
  onMarkerPress,
  onMapPress,
  onPlaceClick,
  onBackgroundClick,
  interactive = true,
  faded = false,
  panTo,
  onBoundsChanged,
  previewTarget,
  user,
  onOpenPreviewDetail,
  onClosePreview,
  onAuthChange,
  communityId,
  communityName,
  onPreviewAdded,
}: MapViewProps) {
  // Wraps searchMarkerContent/restyleSearchMarker so the search layer's
  // ClusteredMarkers instance sizes an already-saved match against the
  // whole community's real top score (communityMaxScore) rather than the
  // maxScore ClusteredMarkers would otherwise compute internally, scoped
  // to just this layer's own, mostly score-less searchResults. Memoized on
  // communityMaxScore alone so these keep a stable identity across
  // unrelated re-renders - ClusteredMarkers' rebuild effect depends on
  // buildContent/restyleContent, so a fresh function every render would
  // tear down and rebuild every search marker on every render instead of
  // just the incremental sync this file otherwise goes out of its way to do.
  const searchBuildContent = useCallback(
    (selected: boolean, listing: MapListing) => searchMarkerContent(selected, listing, communityMaxScore ?? 0),
    [communityMaxScore],
  );
  const searchRestyleContent = useCallback(
    (el: HTMLElement, selected: boolean, listing: MapListing) => restyleSearchMarker(el, selected, listing, communityMaxScore ?? 0),
    [communityMaxScore],
  );

  // Desktop keeps the preview inside Google's own InfoWindow (which
  // auto-sizes tightly around its content, "the right normal overlay
  // size"); mobile renders it as a plain sibling view positioned over the
  // map instead (styles.mobilePreviewCard below) - InfoWindow can't be told
  // to take up most of the screen the way the wireframe wanted.
  const { width: windowWidth } = useWindowDimensions();
  const isMobile = isMobileWidth(windowWidth);

  if (!GOOGLE_MAPS_API_KEY) {
    return null;
  }
  return (
    <View style={styles.container}>
      <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={["places", "marker"]}>
        <GoogleMap
          style={{ width: "100%", height: "100%" }}
          mapId={MAP_ID}
          // Non-interactive maps (the home page's decorative backdrop) use
          // the controlled `center` so it reacts when the user edits their
          // location; interactive maps use `defaultCenter` (initial only)
          // so panning isn't fought by a center prop snapping back.
          {...(interactive
            ? { defaultCenter: { lat: initialRegion.lat, lng: initialRegion.lng } }
            : { center: { lat: initialRegion.lat, lng: initialRegion.lng } })}
          defaultZoom={initialRegion.zoom ?? 13}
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
            interactive
              ? (e) => {
                  if (!e.detail.latLng) return;
                  if (onMapPress) {
                    // A click on a Google POI icon still goes through
                    // onMapPress (with its placeId) rather than falling
                    // through to Google's own default info window - the
                    // caller can fetch that place's real details instead of
                    // just the raw coordinates under the pin.
                    if (e.detail.placeId) e.stop();
                    onMapPress(e.detail.latLng, e.detail.placeId ?? undefined);
                    return;
                  }
                  // Not in a "pick a location" mode - a POI click still
                  // shouldn't fall through to Google's own default info
                  // window (see onPlaceClick's doc comment).
                  if (e.detail.placeId && onPlaceClick) {
                    e.stop();
                    onPlaceClick(e.detail.placeId, e.detail.latLng);
                    return;
                  }
                  // A blank-map click - close whatever sidebar/preview is
                  // currently open, same as its own close button would.
                  if (!e.detail.placeId) onBackgroundClick?.();
                }
              : undefined
          }
        >
          <MapPanController panTo={panTo} />
          <MapBoundsReporter onBoundsChanged={onBoundsChanged} />
          {/* Matches the onClick handler's own `interactive` gating above -
              the home page's decorative backdrop map is never draggable in
              the first place (gestureHandling="none"), so it has nothing
              to close. */}
          {interactive && <MapDragController onBackgroundClick={onBackgroundClick} />}
          <ClusteredMarkers
            listings={listings}
            kind="submitted"
            renderer={SUBMITTED_CLUSTER_RENDERER}
            buildContent={submittedMarkerContent}
            restyleContent={restyleSubmittedMarker}
            onMarkerPress={onMarkerPress}
            selectedListingId={selectedListingId}
          />
          {googleResults && (
            <ClusteredMarkers
              listings={googleResults}
              kind="google"
              renderer={GOOGLE_CLUSTER_RENDERER}
              buildContent={googleMarkerContent}
              onMarkerPress={onMarkerPress}
            />
          )}
          {searchResults && searchResults.length > 0 && (
            <ClusteredMarkers
              listings={searchResults}
              kind="search"
              renderer={SEARCH_CLUSTER_RENDERER}
              buildContent={searchBuildContent}
              restyleContent={searchRestyleContent}
              onMarkerPress={onMarkerPress}
              selectedListingId={selectedSearchResultId}
            />
          )}
          {previewTarget && !isMobile && (
            <InfoWindow
              position={
                previewTarget.kind === "listing"
                  ? { lat: previewTarget.listing.location.lat, lng: previewTarget.listing.location.lng }
                  : { lat: previewTarget.result.lat, lng: previewTarget.result.lng }
              }
              // Disables Google's own header row entirely (including its
              // default close "x") rather than just omitting onCloseClick -
              // headerDisabled is what actually removes the chrome/padding;
              // without it the header row's own fixed sizing still reserves
              // space even with no onCloseClick wired up. MapPreviewOverlay
              // supplies its own close button instead, routed to the same
              // onClosePreview callback below.
              headerDisabled
            >
              <MapPreviewOverlay
                target={previewTarget}
                user={user ?? null}
                onOpenDetail={() => onOpenPreviewDetail?.()}
                onClose={() => onClosePreview?.()}
                onAuthChange={(u) => onAuthChange?.(u)}
                communityId={communityId}
                communityName={communityName}
                onAdded={onPreviewAdded}
              />
            </InfoWindow>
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
      {/* Mobile-width equivalent of the InfoWindow above - a plain sibling
          view over the map rather than a Google-owned bubble, so it can
          actually take up most of the screen (see MOBILE_PREVIEW_MARGIN/
          mobilePreviewCard). Positioned at the same bottom clearance the
          "offset pan" (mobileOverlayAnchorPx) already targets, so the FAB
          column underneath stays visible below the card instead of the
          card covering it. */}
      {previewTarget && isMobile && (
        <>
          {/* Painted before the card below, not after - the card's own
              opaque background then covers this diamond's top half,
              leaving only its bottom half visible as a downward-pointing
              tip just under the card. Centered the same way the card
              itself is (symmetric left/right: 0 - see mobilePreviewCard's
              own left/right), which is also mobileOverlayAnchorPx's own x,
              so the tip lands on the anchored marker. */}
          <View style={styles.mobilePreviewCaretWrap}>
            <View style={styles.mobilePreviewCaret} />
          </View>
          <View style={styles.mobilePreviewCard}>
            <MapPreviewOverlay
              target={previewTarget}
              user={user ?? null}
              onOpenDetail={() => onOpenPreviewDetail?.()}
              onClose={() => onClosePreview?.()}
              onAuthChange={(u) => onAuthChange?.(u)}
              communityId={communityId}
              communityName={communityName}
              onAdded={onPreviewAdded}
              mobile
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: "100%",
  },
  // Mobile-width tier-1 preview card (see the `isMobile` branch above) -
  // margin on all sides like the old ListingDetail panelMobile, now a real
  // top-to-bottom-clearance height (not content-sized) so there's room for
  // a comment preview without the card constantly resizing - anchored low
  // at the bottom so the FAB column stays visible below it per the
  // wireframe.
  mobilePreviewCard: {
    position: "absolute",
    left: MOBILE_PREVIEW_MARGIN,
    right: MOBILE_PREVIEW_MARGIN,
    top: MOBILE_PREVIEW_MARGIN,
    bottom: MOBILE_OVERLAY_BOTTOM_CLEARANCE,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    padding: spacing.md,
  },
  // Full-width + alignItems: "center" rather than left:"50%"/negative
  // margin - centers the caret below on the same line mobilePreviewCard's
  // own symmetric left/right margins center it on, with no percentage/
  // margin math to keep in sync if either card's margin ever changes.
  mobilePreviewCaretWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: MOBILE_OVERLAY_BOTTOM_CLEARANCE - MOBILE_PREVIEW_CARET_SIZE / 2,
    alignItems: "center",
  },
  // A square rotated 45deg, centered on the card's own bottom edge (see
  // mobilePreviewCaretWrap's `bottom` above) - half tucked behind the
  // card (hidden by its opaque background, painted after this in the JSX
  // above), half exposed below as the visible downward-pointing tip.
  mobilePreviewCaret: {
    width: MOBILE_PREVIEW_CARET_SIZE,
    height: MOBILE_PREVIEW_CARET_SIZE,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    transform: [{ rotate: "45deg" }],
  },
});
