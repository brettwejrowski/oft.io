import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { Me, PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing, MapPreviewTarget, MapViewProps } from "../Map.types";
import NavSidebar from "../NavSidebar";
import QueryHeader from "../QueryHeader";
import { getLastViewport } from "../mapViewport";
import { mobileOverlayAnchorPx } from "../mapPanAnchor";
import { fuzzyMatchCommunity } from "../queryHighlight";
import { recordRecent } from "../recentHistory";
import { isMobileWidth } from "../responsive";
import { colors, fonts, spacing } from "../theme";

type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type AllCommunities = Awaited<ReturnType<typeof trpc.community.search.query>>;

const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };
// The header's text box is now live-editable (see QueryHeader) - debounce
// the backend call the same way AddLocationModal debounces its own
// search-as-you-type, so every keystroke doesn't fire a request.
const DEBOUNCE_MS = 300;

// The "I'm looking for..." flagship feature's results (Q5/GLOSSARY) -
// reached from the home page's hero search, not inline there anymore (see
// app/index.tsx). The header's text box (QueryHeader) IS the editable
// query now - typing, Tab-completing, or jump-deleting a name all just
// change `query`, which re-resolves below. A single resolved Community
// skips this page entirely via redirect below.
export default function Search() {
  // `preview` reflects the open preview's identity in the URL (Fix 4, see
  // updatePreviewTarget/the restore effect below) - a plain query param,
  // coexisting with `q`.
  const params = useLocalSearchParams<{ q?: string; preview?: string }>();
  const [query, setQuery] = useState(params.q ?? "");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<Me | null>(null);
  // The floating preview card (MapPreviewOverlay) a marker click opens
  // first - this page has no "unsaved" POI concept (no search-the-map pin
  // layer, no community to quick-add into), so previewTarget here is
  // always `{ kind: "listing" }` - see handleMarkerPress. Promoting it
  // navigates straight to the full /location page instead of opening a
  // docked sidebar on this one.
  const [previewTarget, setPreviewTarget] = useState<MapPreviewTarget | null>(null);
  const [allCommunities, setAllCommunities] = useState<AllCommunities>([]);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number; placeId?: string } | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // The map's *viewport* - read once from wherever the map was last
  // actually looking (see mapViewport.ts and [slug].tsx's identical
  // comment), kept deliberately separate from `mapCenter` below (which
  // keeps reacting to the current result set for QueryHeader's "new
  // location" default coordinates) so resolving a new/different community
  // while typing doesn't drag MapView's one-time initialRegion along with it.
  const [initialViewport] = useState(() => getLastViewport() ?? DEFAULT_CENTER);
  // Only ever set on mobile width, to drive the "offset pan" below - this
  // page has no other reason to re-pan an already-mounted map (unlike
  // [slug].tsx's panTo, which also serves its own search-pin/geocoded-area
  // panning).
  const [panTo, setPanTo] = useState<MapViewProps["panTo"]>(null);

  // Mobile-width only (see responsive.ts) - gates both MapPreviewOverlay's
  // mobile sizing (Map.web.tsx reads this independently) and the
  // pan-on-open below.
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isMobile = isMobileWidth(windowWidth);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
    trpc.community.search.query({ query: "" }).then(setAllCommunities).catch(() => {});
  }, []);

  // AuthButton/CreateMenu etc. only ever hand back a PublicUser (login/
  // logout never produce the richer Me shape user.me returns) - this cast
  // is safe for the fields they actually set; email/isAdmin just go back
  // to their defaults until the next me.query() (e.g. a reload) repopulates
  // them.
  const handleAuthChange = useCallback((u: PublicUser | null) => setUser(u as Me | null), []);

  // Pulled out of the debounced effect so "Add a location" can re-run it
  // directly once a new listing exists, without waiting on a query edit.
  const runSearch = useCallback(() => {
    trpc.search.combine
      .query({ query })
      .then((r) => {
        setResult(r);
        setError(null);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [query]);

  useEffect(() => {
    if (!query.trim()) {
      setResult(null);
      setError(null);
      return;
    }
    setLoading(true);
    const timeout = setTimeout(runSearch, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query, runSearch]);

  // A single resolved Community doesn't need this page - it needs the
  // community page. Fires whether the original query only ever matched
  // one Community, or editing the text left just one.
  useEffect(() => {
    if (!result) return;
    if (result.communities.length === 1) {
      router.replace(`/${result.communities[0].slug}`);
      return;
    }
    // Only a genuine multi-community search is worth remembering here -
    // the single-match case above redirects to the community page, which
    // records its own recent entry.
    if (result.communities.length > 1) {
      recordRecent(result.communities.map((c) => c.name).join(" + "), `/search?q=${encodeURIComponent(query)}`);
    }
  }, [result, query]);

  const mapListings: MapListing[] = useMemo(
    () =>
      (result?.listings ?? []).map((l) => ({
        id: l.id,
        name: l.location.name,
        lat: l.location.lat,
        lng: l.location.lng,
        score: l.score,
      })),
    [result],
  );

  const mapCenter = useMemo(() => {
    if (mapListings.length === 0) return DEFAULT_CENTER;
    const lat = mapListings.reduce((sum, l) => sum + l.lat, 0) / mapListings.length;
    const lng = mapListings.reduce((sum, l) => sum + l.lng, 0) / mapListings.length;
    return { lat, lng };
  }, [mapListings]);

  // Mirrors the open preview's identity into this page's own URL (`preview`,
  // see useLocalSearchParams above), same reasoning as [slug].tsx's
  // identical helper - setParams (not push/replace) so open/close never
  // grows history, and every previewTarget set/clear here goes through
  // this except handleOpenPreviewDetail's own setPreviewTarget(null), which
  // deliberately leaves the param in place for Back to land on.
  const updatePreviewTarget = useCallback((target: MapPreviewTarget | null) => {
    setPreviewTarget(target);
    router.setParams({ preview: target?.kind === "listing" ? target.listing.id : undefined });
  }, []);

  // Mirrors previewTarget for the restore effect below, which needs the
  // latest "is anything currently open" value without re-running every time
  // previewTarget itself changes (see that effect's comment).
  const previewTargetRef = useRef(previewTarget);
  previewTargetRef.current = previewTarget;

  // Restores a preview carried over via the `preview` URL param - see
  // [slug].tsx's identical effect for the full reasoning. Gated on
  // previewTarget already being null (via the ref above, not a dependency),
  // not a one-shot-per-mount flag: `params.preview` also changes on every
  // ordinary updatePreviewTarget call, and this screen is kept mounted by
  // the Stack across a push to /location/[id] and back, so a one-shot ref
  // would get permanently consumed by the first ordinary click rather than
  // a real restore - then silently no-op on the Back navigation that
  // actually needs it.
  //
  // useFocusEffect, not plain useEffect - see [slug].tsx's identical
  // comment: handleOpenPreviewDetail leaves `params.preview` unchanged
  // across the push-to-/location/[id]-then-Back round trip, so a
  // dependency-array effect never re-runs on that Back (its deps never
  // actually change value). useFocusEffect also fires on the 'focus' event
  // React Navigation raises when the pushed screen is popped back to this
  // one, regardless of whether that pop came from an in-app router.back()
  // or a raw browser/OS Back.
  const restorePreviewFromParam = useCallback(() => {
    if (previewTargetRef.current !== null || !params.preview || !result?.listings.length) return;
    const match = result.listings.find((l) => l.id === params.preview);
    if (!match) return;
    setPreviewTarget({ kind: "listing", listing: match });
    if (isMobile) {
      setPanTo({ lat: match.location.lat, lng: match.location.lng, anchorPx: mobileOverlayAnchorPx(windowWidth, windowHeight) });
    }
  }, [params.preview, result, isMobile, windowWidth, windowHeight]);
  useFocusEffect(restorePreviewFromParam);

  const handleMarkerPress = useCallback(
    (mapListing: MapListing) => {
      const found = result?.listings.find((l) => l.id === mapListing.id) ?? null;
      updatePreviewTarget(found ? { kind: "listing", listing: found } : null);
      // Offset pan on open (see MapPreviewOverlay's mobile layout in
      // Map.web.tsx) - no-op on desktop.
      if (found && isMobile) {
        setPanTo({ lat: found.location.lat, lng: found.location.lng, anchorPx: mobileOverlayAnchorPx(windowWidth, windowHeight) });
      }
    },
    [result, isMobile, windowWidth, windowHeight, updatePreviewTarget],
  );

  // Promotes previewTarget to the full /location page - this page's own
  // equivalent of app/[slug].tsx's handleOpenPreviewDetail (always the
  // "listing" branch here, since this page has no unsaved-POI concept).
  const handleOpenPreviewDetail = useCallback(() => {
    if (!previewTarget || previewTarget.kind !== "listing") return;
    setPreviewTarget(null);
    router.push(`/location/${previewTarget.listing.location.id}`);
  }, [previewTarget]);

  const handleMapPress = useCallback((coords: { lat: number; lng: number }, placeId?: string) => {
    setPickingOnMap(false);
    setPickedCoords({ ...coords, placeId });
  }, []);

  // A blank-map click closes whatever preview is open - this page's own,
  // simpler equivalent of [slug].tsx's handleBackgroundClick.
  const handleBackgroundClick = useCallback(() => {
    updatePreviewTarget(null);
  }, [updatePreviewTarget]);

  // A tap on a native Google Maps POI icon outside of "pick a spot" mode -
  // feeds the same pickedCoords the header's own "pick a spot on the map"
  // flow uses, so its AddLocationModal pops open already resolving that
  // place's real name/address, instead of Google's own default
  // info-window bubble.
  const handlePlaceClick = useCallback((placeId: string, latLng: { lat: number; lng: number }) => {
    setPickedCoords({ ...latLng, placeId });
  }, []);

  // Same shortcut as the home page: a single unambiguous (exact or fuzzy)
  // match jumps straight to that community instead of waiting on a
  // debounced round-trip just to redirect right back.
  const handleQuerySubmit = useCallback(
    (text: string) => {
      const fuzzy = fuzzyMatchCommunity(text, allCommunities);
      if (fuzzy) {
        router.replace(`/${fuzzy.slug}`);
        return;
      }
      setQuery(text);
    },
    [allCommunities],
  );

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView
          listings={mapListings}
          initialRegion={initialViewport}
          // An open previewTarget counts as "active" too - always the
          // "listing" branch on this page (see previewTarget's own doc
          // comment above).
          selectedListingId={previewTarget?.kind === "listing" ? previewTarget.listing.id : undefined}
          onMarkerPress={handleMarkerPress}
          onMapPress={pickingOnMap ? handleMapPress : undefined}
          onPlaceClick={handlePlaceClick}
          onBackgroundClick={handleBackgroundClick}
          panTo={panTo}
          previewTarget={previewTarget}
          user={user}
          onOpenPreviewDetail={handleOpenPreviewDetail}
          onClosePreview={() => updatePreviewTarget(null)}
          onAuthChange={handleAuthChange}
        />
      </View>

      {/* Before QueryHeader in paint order, not after - the docked panels
          run full-height and the header needs to paint over their top
          edge, not the other way around. */}
      <NavSidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} onAuthChange={handleAuthChange} />

      <QueryHeader
        query={query}
        onQueryChange={setQuery}
        onSubmit={handleQuerySubmit}
        communities={allCommunities}
        user={user}
        onAuthChange={handleAuthChange}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        loading={loading}
        error={error}
        emptyText={result && result.communities.length === 0 ? "No matches." : undefined}
        center={mapCenter}
        onLocationAdded={runSearch}
        pickedCoords={pickedCoords}
        onRequestPickOnMap={() => setPickingOnMap(true)}
      />

      {pickingOnMap && (
        <View style={styles.pickBanner}>
          <Text style={styles.pickBannerText}>Tap the map to place a pin</Text>
          <Pressable onPress={() => setPickingOnMap(false)}>
            <Text style={styles.pickBannerCancel}>Cancel</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  pickBanner: {
    position: "absolute",
    top: 72,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    alignSelf: "center",
    maxWidth: 420,
    backgroundColor: colors.ink900,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  pickBannerText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 14,
  },
  pickBannerCancel: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracotta,
    fontSize: 14,
  },
});
