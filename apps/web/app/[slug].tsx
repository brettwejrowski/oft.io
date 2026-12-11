import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, Pressable, View, useWindowDimensions } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapBounds, MapListing, MapPreviewTarget, MapViewProps, MarkerKind } from "../Map.types";
import ListingDetail from "../ListingDetail";
import SearchResultDetail from "../SearchResultDetail";
import CreateMenu from "../CreateMenu";
import ModeratePanel from "../ModeratePanel";
import MergeCommunityModal from "../MergeCommunityModal";
import NavSidebar from "../NavSidebar";
import QueryHeader from "../QueryHeader";
import SearchMapBar from "../SearchMapBar";
import { getLastViewport } from "../mapViewport";
import { mobileOverlayAnchorPx } from "../mapPanAnchor";
import { fetchPlaceDetails, type GooglePlaceResult } from "../places";
import { fuzzyMatchCommunity } from "../queryHighlight";
import { recordRecent, recordRecentCommunityId } from "../recentHistory";
import { isMobileWidth } from "../responsive";
import { colors, fonts, spacing } from "../theme";

type Community = Awaited<ReturnType<typeof trpc.community.bySlug.query>>;
type Listings = Awaited<ReturnType<typeof trpc.listing.listByCommunity.query>>;
type Listing = Listings[number];
type AllCommunities = Awaited<ReturnType<typeof trpc.community.search.query>>;

// Matches app/index.tsx's seed-data fallback.
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The per-community page. Header is just "oft.io > {Community}" plus a
// hamburger opening NavSidebar (account, moderator tools, recents) - no
// inline save-flow or description, and no per-page view-settings UI for
// now (NavSidebar's doc comment has the fuller history). Bottom chrome is
// just a single "+" that opens the add-a-place flow (search Google
// Places, or pick a spot on the map).
export default function CommunityScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [community, setCommunity] = useState<Community>(null);
  const [listings, setListings] = useState<Listings>([]);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number; placeId?: string } | null>(null);
  const [allCommunities, setAllCommunities] = useState<AllCommunities>([]);
  const [query, setQuery] = useState("");
  const [isModerator, setIsModerator] = useState(false);
  const [moderateOpen, setModerateOpen] = useState(false);
  const [mergeVisible, setMergeVisible] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<GooglePlaceResult[]>([]);
  // A search-result pin that isn't a saved Listing here yet - opens
  // SearchResultDetail instead of ListingDetail (see handleMarkerPress).
  const [searchResultPreview, setSearchResultPreview] = useState<GooglePlaceResult | null>(null);
  // The floating preview card (MapPreviewOverlay) a marker click opens
  // first - promoting it to the full info box is what sets
  // selectedListing/searchResultPreview above (see handleOpenPreviewDetail).
  const [previewTarget, setPreviewTarget] = useState<MapPreviewTarget | null>(null);
  const [panTo, setPanTo] = useState<MapViewProps["panTo"]>(null);
  // The live map's current viewport (Map.web.tsx's MapBoundsReporter) - fed
  // into SearchMapBar so "search the map" can restrict to what's actually
  // on screen instead of a static community-center guess.
  const [mapBounds, setMapBounds] = useState<MapBounds | undefined>(undefined);
  // The map's *viewport* - read once, from wherever the map was last
  // actually looking (see mapViewport.ts), and never recomputed after that.
  // Deliberately a separate piece of state from `mapCenter` below: that one
  // keeps tracking each community's listing centroid for the legitimate,
  // unrelated things it feeds (CreateMenu/QueryHeader's "new location"
  // default coordinates, SearchMapBar's search bias) - this one exists
  // purely so MapView's initialRegion (itself a one-time initial value, see
  // Map.web.tsx) isn't fed a fresh "centroid of whichever community just
  // loaded" on every community switch, which is what used to make editing
  // the header's query or landing on a new community visibly recenter the
  // map out from under the user.
  const [initialViewport] = useState(() => getLastViewport() ?? DEFAULT_CENTER);

  // Mobile-width only (see responsive.ts) - gates both ListingDetail/
  // SearchResultDetail's own layout (their own useIsMobileWidth) and the
  // "offset pan" below, which only makes sense once those two panels
  // become the large overlay instead of the narrow desktop sidebar.
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isMobile = isMobileWidth(windowWidth);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
    trpc.community.search.query({ query: "" }).then(setAllCommunities).catch(() => {});
  }, []);

  const refresh = useCallback(() => {
    if (!slug) return;
    setNotFound(false);
    trpc.community.bySlug
      .query({ slug })
      .then((found) => {
        if (!found) {
          setNotFound(true);
          return [];
        }
        setCommunity(found);
        setQuery(found.name);
        recordRecent(found.name, `/${found.slug}`);
        recordRecentCommunityId(found.id);
        return trpc.listing.listByCommunity.query({ communityId: found.id });
      })
      .then((l) => setListings(l ?? []))
      .catch(() => setNotFound(true));
  }, [slug]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Gates both moderator-only controls (the "Moderate" FAB and the merge
  // FAB) - fetched once a logged-in user and the community are both
  // known, rather than speculatively fetching moderator-only data just to
  // see if it 403s.
  useEffect(() => {
    if (!user || !community) {
      setIsModerator(false);
      return;
    }
    trpc.community.isModerator
      .query({ communityId: community.id })
      .then(setIsModerator)
      .catch(() => setIsModerator(false));
  }, [user, community]);

  // Listings whose placeId currently matches a visible search result - the
  // search layer's own "already saved" pin is the sole marker/click-target
  // for that spot, so the submitted layer below skips rendering one too
  // (otherwise both layers stack an identical marker at that coordinate).
  const searchResultPlaceIds = useMemo(() => new Set(searchResults.map((r) => r.id)), [searchResults]);

  const mapListings: MapListing[] = useMemo(
    () =>
      listings
        .filter((l) => !searchResultPlaceIds.has(l.location.placeId))
        .map((l) => ({ id: l.id, name: l.location.name, lat: l.location.lat, lng: l.location.lng, score: l.score })),
    [listings, searchResultPlaceIds],
  );

  // "Search the map" results as their own pin layer (SearchMapBar renders
  // no dropdown itself anymore - see its onResultsChange doc comment).
  // isSavedMatch flags a result whose placeId is already a saved Listing's
  // Location in this community, purely by comparing against the listings
  // already loaded above - no extra round-trip needed.
  // Per-id cache of the MapListing objects produced below, so a recompute
  // triggered by one new/changed search result doesn't hand Map.web.tsx's
  // ClusteredMarkers sync effect brand-new object references for every
  // *other*, unchanged result too (that effect diffs by reference, so a
  // fresh reference means a needless marker-content rebuild).
  const searchMapListingCache = useRef<Map<string, MapListing>>(new Map());

  const searchMapListings: MapListing[] = useMemo(() => {
    const cache = searchMapListingCache.current;
    const nextCache = new Map<string, MapListing>();
    const result = searchResults.map((r) => {
      const matched = listings.find((l) => l.location.placeId === r.id);
      const isSavedMatch = Boolean(matched);
      const cached = cache.get(r.id);
      const entry =
        cached &&
        cached.name === r.name &&
        cached.lat === r.lat &&
        cached.lng === r.lng &&
        cached.isSavedMatch === isSavedMatch &&
        cached.score === matched?.score
          ? cached
          : { id: r.id, name: r.name, lat: r.lat, lng: r.lng, isSavedMatch, score: matched?.score };
      nextCache.set(r.id, entry);
      return entry;
    });
    searchMapListingCache.current = nextCache;
    return result;
  }, [searchResults, listings]);

  // Deliberately computed from raw `listings`, not the (now search-filtered)
  // `mapListings` - keeping this off searchResults avoids making the map's
  // center reactive to search activity, which previously fed a
  // same-value-but-new-identity object into SearchMapBar's `center` prop and
  // retriggered its collapsed-state effect into an infinite setSearchResults
  // loop (that effect's own re-firing is pre-existing/out of scope - this
  // just stops handing it a reason to fire from search activity alone).
  const mapCenter = useMemo(() => {
    if (listings.length === 0) return DEFAULT_CENTER;
    const lat = listings.reduce((sum, l) => sum + l.location.lat, 0) / listings.length;
    const lng = listings.reduce((sum, l) => sum + l.location.lng, 0) / listings.length;
    return { lat, lng };
  }, [listings]);

  // The community's true highest vote score across ALL its saved listings -
  // deliberately computed from the raw `listings`, not `mapListings`, since
  // `mapListings` is already filtered (see searchResultPlaceIds above) to
  // exclude anything currently shown as a search match, so its own max
  // score can be missing exactly the listing a saved search marker needs
  // to size against. Feeds MapView's communityMaxScore prop, which an
  // already-saved search marker needs to size itself the same way it would
  // as an ordinary submitted marker.
  const communityMaxScore = useMemo(() => listings.reduce((max, l) => Math.max(max, l.score ?? 0), 0), [listings]);

  // Mirrors the latest listings/searchResults into refs so handleMarkerPress
  // below can read them without closing over the state directly - that
  // keeps its own identity stable (it's handed down as MapView's
  // onMarkerPress, which is itself a dependency of ClusteredMarkers'
  // rebuild effect in Map.web.tsx), so a pan that surfaces a brand-new
  // search result (changing searchResults' identity) no longer tears down
  // and rebuilds the whole marker layer.
  const listingsRef = useRef(listings);
  listingsRef.current = listings;
  const searchResultsRef = useRef(searchResults);
  searchResultsRef.current = searchResults;

  // Fires at the moment ListingDetail/SearchResultDetail actually opens
  // (handleOpenPreviewDetail/handleSearchResultAdded/handlePreviewAdded
  // below) - the "offset pan" (Map.web.tsx's MapPanController, via
  // mapPanAnchor.ts) that puts the newly-opened pin at bottom-center,
  // above the fabColumn chrome, so the overlay can visually "pop up from"
  // it. No-op on desktop, where these panels stay the plain right-docked
  // sidebar and nothing should pan on open.
  const panToMobileOverlay = useCallback(
    (lat: number, lng: number) => {
      if (!isMobile) return;
      setPanTo({ lat, lng, anchorPx: mobileOverlayAnchorPx(windowWidth, windowHeight) });
    },
    [isMobile, windowWidth, windowHeight],
  );

  const handleMarkerPress = useCallback((marker: MapListing, kind: MarkerKind) => {
    // Only one docked/floating thing at a time (see ModeratePanel's own
    // doc comment) - any marker click always means "show this one", not
    // "keep reviewing" or "keep that other info box open".
    setModerateOpen(false);
    setSelectedListing(null);
    setSearchResultPreview(null);
    // A search-result pin opens a preview rather than zooming to it -
    // already-saved (isSavedMatch) means it's a real Listing, so reuse
    // the exact same preview (and, once opened, ListingDetail) a normal
    // marker click uses; otherwise there's nothing to show yet but the
    // Google result itself, via SearchResultDetail's "add this" flow. It
    // still pans (not zooms) there first, since a result from off-screen
    // would otherwise preview a pin the user can't even see. The search
    // bar/its pins are left exactly as they are - clicking through a few
    // results shouldn't mean re-typing the query each time.
    if (kind === "search") {
      const found = searchResultsRef.current.find((r) => r.id === marker.id);
      if (!found) return;
      const matched = listingsRef.current.find((l) => l.location.placeId === found.id);
      setPreviewTarget(matched ? { kind: "listing", listing: matched } : { kind: "unsaved", result: found });
      setPanTo({ lat: found.lat, lng: found.lng });
      return;
    }
    const listing = listingsRef.current.find((l) => l.id === marker.id);
    setPreviewTarget(listing ? { kind: "listing", listing } : null);
  }, []);

  // The preview's name/comment-count calls this to promote it to the full
  // info box - same branches handleMarkerPress used to run directly, just
  // one step later.
  const handleOpenPreviewDetail = useCallback(() => {
    if (!previewTarget) return;
    setPreviewTarget(null);
    if (previewTarget.kind === "listing") {
      setSelectedListing(previewTarget.listing);
      panToMobileOverlay(previewTarget.listing.location.lat, previewTarget.listing.location.lng);
    } else {
      setSearchResultPreview(previewTarget.result);
      panToMobileOverlay(previewTarget.result.lat, previewTarget.result.lng);
    }
  }, [previewTarget, panToMobileOverlay]);

  // SearchResultDetail just saved a brand-new Listing - swap straight into
  // ListingDetail for it instead of just closing, so voting/commenting is
  // immediately available rather than making the user re-find and re-click
  // the same pin.
  const handleSearchResultAdded = useCallback(
    (listing: Listing) => {
      setSearchResultPreview(null);
      setSelectedListing(listing);
      panToMobileOverlay(listing.location.lat, listing.location.lng);
      refresh();
    },
    [refresh, panToMobileOverlay],
  );

  // MapPreviewOverlay's own quick-add equivalent of handleSearchResultAdded
  // above - just closes previewTarget instead of searchResultPreview.
  const handlePreviewAdded = useCallback(
    (listing: Listing) => {
      setPreviewTarget(null);
      setSelectedListing(listing);
      panToMobileOverlay(listing.location.lat, listing.location.lng);
      refresh();
    },
    [refresh, panToMobileOverlay],
  );

  const openModerate = useCallback(() => {
    setSelectedListing(null);
    setSearchResultPreview(null);
    setPreviewTarget(null);
    setSidebarOpen(false);
    setModerateOpen(true);
  }, []);

  const openMerge = useCallback(() => {
    setSidebarOpen(false);
    setMergeVisible(true);
  }, []);

  const handleMapPress = useCallback((coords: { lat: number; lng: number }, placeId?: string) => {
    setPickingOnMap(false);
    setPickedCoords({ ...coords, placeId });
  }, []);

  // A blank-map click closes whatever sidebar/preview is open - by
  // construction only one of these three is ever non-null at once (see
  // the comment on MapView's selectedListingId prop above), so clearing
  // all three unconditionally is safe.
  const handleBackgroundClick = useCallback(() => {
    setSelectedListing(null);
    setPreviewTarget(null);
    setSearchResultPreview(null);
  }, []);

  // A tap on a native Google Maps POI icon outside of "pick a spot" mode -
  // resolves it and opens the same preview overlay a marker click would
  // (listing variant if it's already a saved Listing, unsaved variant
  // otherwise), instead of Google's own default info-window bubble.
  const latestPlaceClickRef = useRef<string | null>(null);
  const handlePlaceClick = useCallback((placeId: string, _latLng: { lat: number; lng: number }) => {
    latestPlaceClickRef.current = placeId;
    fetchPlaceDetails(placeId).then((details) => {
      // A second, faster-resolving click on a different icon shouldn't be
      // clobbered by this one's late arrival.
      if (!details || latestPlaceClickRef.current !== placeId) return;
      setModerateOpen(false);
      setSelectedListing(null);
      setSearchResultPreview(null);
      const matched = listingsRef.current.find((l) => l.location.placeId === placeId);
      setPreviewTarget(
        matched
          ? { kind: "listing", listing: matched }
          : { kind: "unsaved", result: { id: placeId, name: details.name, address: details.address, lat: details.lat, lng: details.lng } },
      );
    });
  }, []);

  // What lets this page and /search fluidly swap: editing the header's
  // text to name a second community (or a different one entirely) hands
  // off to /search, which resolves it (and redirects straight back here
  // if that ever collapses to this same single community). Clearing it
  // entirely (e.g. jump-deleting the only name) also hands off to
  // /search rather than all the way home - its own empty state already
  // waits quietly for input, and the wordmark is still right there to
  // actually go home.
  const handleQuerySubmit = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        router.replace("/search");
        return;
      }
      if (community && trimmed.toLowerCase() === community.name.toLowerCase()) return;
      // Same shortcut as the home page: an exact or unambiguous fuzzy
      // match jumps straight there instead of a round-trip through
      // /search just to redirect right back.
      const fuzzy = fuzzyMatchCommunity(trimmed, allCommunities);
      if (fuzzy) {
        router.replace(`/${fuzzy.slug}`);
        return;
      }
      router.replace(`/search?q=${encodeURIComponent(trimmed)}`);
    },
    [community, allCommunities],
  );

  if (notFound) {
    return (
      <View style={styles.centered}>
        <Text style={styles.notFoundText}>No community at "{slug}".</Text>
        <Pressable onPress={() => router.replace("/")}>
          <Text style={styles.link}>Back home</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView
          listings={mapListings}
          searchResults={searchMapListings}
          communityMaxScore={communityMaxScore}
          initialRegion={initialViewport}
          // An open previewTarget counts as "active" too, same as the full
          // info box - by construction only one of previewTarget/
          // selectedListing/searchResultPreview is ever non-null at once.
          selectedListingId={selectedListing?.id ?? (previewTarget?.kind === "listing" ? previewTarget.listing.id : undefined)}
          // Whichever search-pin-shaped panel is actually open right now,
          // however it got opened - a submitted-marker click that happens
          // to match a visible search pin should still light that pin up,
          // not just the search-pin-click path (see MapViewProps' comment).
          selectedSearchResultId={
            selectedListing?.location.placeId ??
            searchResultPreview?.id ??
            (previewTarget?.kind === "listing" ? previewTarget.listing.location.placeId : previewTarget?.result.id)
          }
          onMarkerPress={handleMarkerPress}
          onMapPress={pickingOnMap ? handleMapPress : undefined}
          onPlaceClick={handlePlaceClick}
          onBackgroundClick={handleBackgroundClick}
          panTo={panTo}
          onBoundsChanged={setMapBounds}
          previewTarget={previewTarget}
          user={user}
          onOpenPreviewDetail={handleOpenPreviewDetail}
          onClosePreview={() => setPreviewTarget(null)}
          onAuthChange={setUser}
          communityId={community?.id}
          communityName={community?.name}
          onPreviewAdded={handlePreviewAdded}
        />
      </View>

      {/* Before QueryHeader in paint order, not after - the docked panels
          run full-height and the header needs to paint over their top
          edge, not the other way around. */}
      <NavSidebar
        visible={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        user={user}
        onAuthChange={setUser}
        moderator={community && isModerator ? { communityName: community.name, onOpenModerate: openModerate, onOpenMerge: openMerge } : undefined}
      />
      <ListingDetail
        listing={selectedListing}
        user={user}
        onClose={() => setSelectedListing(null)}
        onAuthChange={setUser}
        onListingDeleted={refresh}
        communities={allCommunities}
      />
      {community && (
        <SearchResultDetail
          result={searchResultPreview}
          communities={allCommunities}
          initialCommunityId={community.id}
          user={user}
          onClose={() => setSearchResultPreview(null)}
          onAdded={handleSearchResultAdded}
          onAuthChange={setUser}
        />
      )}
      {community && (
        <ModeratePanel
          communityId={community.id}
          communityName={community.name}
          visible={moderateOpen}
          onClose={() => setModerateOpen(false)}
          onRenamed={(newName) => {
            setCommunity((c) => (c ? { ...c, name: newName } : c));
            setQuery(newName);
            // Otherwise the header's own highlighting (driven by
            // allCommunities, fetched once on mount) still matches the old
            // name until the next full reload.
            trpc.community.search.query({ query: "" }).then(setAllCommunities).catch(() => {});
          }}
          onContentChanged={refresh}
          user={user}
        />
      )}

      <QueryHeader
        query={query}
        onQueryChange={setQuery}
        onSubmit={handleQuerySubmit}
        communities={allCommunities}
        user={user}
        onAuthChange={setUser}
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        center={mapCenter}
        onLocationAdded={refresh}
      />

      {community && community.status !== "APPROVED" && (
        <View style={styles.pendingBanner}>
          <Text style={styles.pendingBannerText}>Pending admin approval</Text>
        </View>
      )}

      {pickingOnMap && (
        <View style={styles.pickBanner}>
          <Text style={styles.pickBannerText}>Tap the map to place a pin</Text>
          <Pressable onPress={() => setPickingOnMap(false)}>
            <Text style={styles.pickBannerCancel}>Cancel</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.fabColumn}>
        {community && (
          <CreateMenu
            communities={allCommunities}
            defaultCommunityIds={[community.id]}
            center={mapCenter}
            user={user}
            onAuthChange={setUser}
            onCommunityCreated={(c) => router.push(`/${c.slug}`)}
            onLocationAdded={refresh}
            pickedCoords={pickedCoords}
            onRequestPickOnMap={() => setPickingOnMap(true)}
            size="large"
            menuPlacement="above"
            menuAlign="left"
          />
        )}
        <SearchMapBar
          center={mapCenter}
          bounds={mapBounds}
          onResultsChange={setSearchResults}
          onAreaFound={setPanTo}
        />
      </View>

      {community && (
        <MergeCommunityModal
          communityId={community.id}
          communityName={community.name}
          visible={mergeVisible}
          onClose={() => setMergeVisible(false)}
          onMerged={(survivingSlug) => router.replace(`/${survivingSlug}`)}
          user={user}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  notFoundText: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink900,
  },
  link: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracotta,
  },
  // position: "relative" matters here, not just "absolute" for its own
  // screen placement - SearchMapBar's expanded state anchors itself to
  // this exact box's bottom-left corner via position: "absolute" + left/
  // bottom: 0, which only works because this is the nearest positioned
  // ancestor.
  fabColumn: {
    position: "absolute",
    left: spacing.lg,
    bottom: spacing.xl,
    gap: spacing.sm + 2,
    alignItems: "center",
  },
  // Same floating-pill treatment as pickBanner below, just pinned higher
  // (top: 16 vs pickBanner's top: 72) so the two never overlap on the
  // rare occasion a moderator is picking a spot on a still-pending
  // community.
  pendingBanner: {
    position: "absolute",
    top: 16,
    left: spacing.lg,
    right: spacing.lg,
    alignSelf: "center",
    maxWidth: 420,
    backgroundColor: colors.ink900,
    borderRadius: 999,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    alignItems: "center",
  },
  pendingBannerText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 14,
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
