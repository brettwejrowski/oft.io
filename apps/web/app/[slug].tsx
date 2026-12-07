import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, Pressable, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing, MapViewProps, MarkerKind } from "../Map.types";
import ListingDetail from "../ListingDetail";
import CreateMenu from "../CreateMenu";
import ModeratePanel from "../ModeratePanel";
import MergeCommunityModal from "../MergeCommunityModal";
import NavSidebar from "../NavSidebar";
import QueryHeader from "../QueryHeader";
import SearchMapBar, { type SearchMapBarHandle } from "../SearchMapBar";
import type { GooglePlaceResult } from "../places";
import { fuzzyMatchCommunity } from "../queryHighlight";
import { recordRecent } from "../recentHistory";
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
  const [panTo, setPanTo] = useState<MapViewProps["panTo"]>(null);
  const [searchResults, setSearchResults] = useState<GooglePlaceResult[]>([]);
  const searchBarRef = useRef<SearchMapBarHandle>(null);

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

  const mapListings: MapListing[] = useMemo(
    () => listings.map((l) => ({ id: l.id, name: l.location.name, lat: l.location.lat, lng: l.location.lng, score: l.score })),
    [listings],
  );

  // "Search the map" results as their own pin layer (SearchMapBar renders
  // no dropdown itself anymore - see its onResultsChange doc comment).
  // isSavedMatch flags a result whose placeId is already a saved Listing's
  // Location in this community, purely by comparing against the listings
  // already loaded above - no extra round-trip needed.
  const searchMapListings: MapListing[] = useMemo(
    () =>
      searchResults.map((r) => ({
        id: r.id,
        name: r.name,
        lat: r.lat,
        lng: r.lng,
        isSavedMatch: listings.some((l) => l.location.placeId === r.id),
      })),
    [searchResults, listings],
  );

  const mapCenter = useMemo(() => {
    if (mapListings.length === 0) return DEFAULT_CENTER;
    const lat = mapListings.reduce((sum, l) => sum + l.lat, 0) / mapListings.length;
    const lng = mapListings.reduce((sum, l) => sum + l.lng, 0) / mapListings.length;
    return { lat, lng };
  }, [mapListings]);

  const handleMarkerPress = useCallback(
    (marker: MapListing, kind: MarkerKind) => {
      // A search-result pin isn't a Listing - it's the same "select this
      // result" action a dropdown row click used to be, before results
      // moved onto the map (see SearchMapBar's onResultsChange).
      if (kind === "search") {
        const found = searchResults.find((r) => r.id === marker.id);
        if (found) searchBarRef.current?.pick(found);
        return;
      }
      // Only one docked sidebar at a time (see ModeratePanel's own doc
      // comment) - a normal marker click always means "show that
      // listing", not "keep reviewing".
      setModerateOpen(false);
      setSelectedListing(listings.find((l) => l.id === marker.id) ?? null);
    },
    [listings, searchResults],
  );

  const openModerate = useCallback(() => {
    setSelectedListing(null);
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

  // A tap on a native Google Maps POI icon outside of "pick a spot" mode -
  // feeds the exact same pickedCoords the FAB's own "pick a spot on the
  // map" flow uses, so the FAB's AddLocationModal pops open already
  // resolving that place's real name/address, instead of Google's own
  // default info-window bubble.
  const handlePlaceClick = useCallback((placeId: string, latLng: { lat: number; lng: number }) => {
    setPickedCoords({ ...latLng, placeId });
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
          initialRegion={mapCenter}
          selectedListingId={selectedListing?.id}
          onMarkerPress={handleMarkerPress}
          onMapPress={pickingOnMap ? handleMapPress : undefined}
          onPlaceClick={handlePlaceClick}
          panTo={panTo}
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
      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />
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
        onToggleSidebar={() => setSidebarOpen((open) => !open)}
        center={mapCenter}
        onLocationAdded={refresh}
      />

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
          ref={searchBarRef}
          center={mapCenter}
          onFound={(result) => setPanTo({ lat: result.lat, lng: result.lng, bounds: result.viewport })}
          onResultsChange={setSearchResults}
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
