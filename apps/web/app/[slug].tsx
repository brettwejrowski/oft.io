import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArrowsMerge, ShieldCheck } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import ListingDetail from "../ListingDetail";
import GooglePlaceDetail from "../GooglePlaceDetail";
import CreateMenu from "../CreateMenu";
import ModeratePanel from "../ModeratePanel";
import MergeCommunityModal from "../MergeCommunityModal";
import ViewSettingsButton, { DEFAULT_VIEW_SETTINGS, type ViewSettings } from "../ViewSettingsButton";
import QueryHeader from "../QueryHeader";
import { fuzzyMatchCommunity } from "../queryHighlight";
import { searchPlacesByText, type GooglePlaceResult } from "../places";
import { colors, fonts, spacing } from "../theme";

type Community = Awaited<ReturnType<typeof trpc.community.bySlug.query>>;
type Listings = Awaited<ReturnType<typeof trpc.listing.listByCommunity.query>>;
type Listing = Listings[number];
type AllCommunities = Awaited<ReturnType<typeof trpc.community.search.query>>;

// Matches app/index.tsx's seed-data fallback.
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// A "google:"-prefixed id distinguishes a live Places result from a real
// Listing id in map-rendering state (see googleResults below) without
// colliding with it.
const GOOGLE_ID_PREFIX = "google:";

// The per-community page. Header is just "oft.io > {Community}" + account
// (per the sketch - no inline save-flow or description anymore). Bottom
// chrome: a single "+" that opens the add-a-place flow (search Google
// Places, or pick a spot on the map), and a gear for view settings
// (currently just the "show Google results" toggle, with room reserved for
// future filters).
export default function CommunityScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [community, setCommunity] = useState<Community>(null);
  const [listings, setListings] = useState<Listings>([]);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [viewSettings, setViewSettings] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS);
  const [googlePlaceResults, setGooglePlaceResults] = useState<GooglePlaceResult[]>([]);
  const [selectedGooglePlace, setSelectedGooglePlace] = useState<GooglePlaceResult | null>(null);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number; placeId?: string } | null>(null);
  const [allCommunities, setAllCommunities] = useState<AllCommunities>([]);
  const [query, setQuery] = useState("");
  const [isModerator, setIsModerator] = useState(false);
  const [moderateOpen, setModerateOpen] = useState(false);
  const [mergeVisible, setMergeVisible] = useState(false);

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
    () => listings.map((l) => ({ id: l.id, name: l.location.name, lat: l.location.lat, lng: l.location.lng })),
    [listings],
  );

  const mapCenter = useMemo(() => {
    if (mapListings.length === 0) return DEFAULT_CENTER;
    const lat = mapListings.reduce((sum, l) => sum + l.lat, 0) / mapListings.length;
    const lng = mapListings.reduce((sum, l) => sum + l.lng, 0) / mapListings.length;
    return { lat, lng };
  }, [mapListings]);

  const googleResults: MapListing[] = useMemo(
    () => googlePlaceResults.map((r) => ({ id: `${GOOGLE_ID_PREFIX}${r.id}`, name: r.name, lat: r.lat, lng: r.lng })),
    [googlePlaceResults],
  );

  // Live Google Places results for the community's name - off by default
  // (ViewSettingsButton), fetched once per toggle-on against the current
  // map center rather than continuously re-searching while panning. Keeps
  // the full record (address, real placeId) so handleMarkerPress can show
  // it in GooglePlaceDetail, not just the stripped-down MapListing shape
  // the map itself needs.
  useEffect(() => {
    if (!viewSettings.showGoogleResults || !community) {
      setGooglePlaceResults([]);
      return;
    }
    searchPlacesByText(community.name, mapCenter)
      .then(setGooglePlaceResults)
      .catch(() => setGooglePlaceResults([]));
  }, [viewSettings.showGoogleResults, community, mapCenter]);

  const handleMarkerPress = useCallback(
    (marker: MapListing, kind: "submitted" | "google") => {
      if (kind === "google") {
        const placeId = marker.id.slice(GOOGLE_ID_PREFIX.length);
        setSelectedGooglePlace(googlePlaceResults.find((r) => r.id === placeId) ?? null);
        return;
      }
      // Only one docked sidebar at a time (see ModeratePanel's own doc
      // comment) - a normal marker click always means "show that
      // listing", not "keep reviewing".
      setModerateOpen(false);
      setSelectedListing(listings.find((l) => l.id === marker.id) ?? null);
    },
    [listings, googlePlaceResults],
  );

  const openModerate = useCallback(() => {
    setSelectedListing(null);
    setModerateOpen(true);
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
          googleResults={viewSettings.showGoogleResults ? googleResults : undefined}
          initialRegion={mapCenter}
          selectedListingId={selectedListing?.id}
          onMarkerPress={handleMarkerPress}
          onMapPress={pickingOnMap ? handleMapPress : undefined}
          onPlaceClick={handlePlaceClick}
        />
      </View>

      {/* Before QueryHeader in paint order, not after - the sidebar runs
          full-height and the header needs to paint over its top edge, not
          the other way around. */}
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
        onAuthChange={setUser}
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
        <ViewSettingsButton settings={viewSettings} onChange={setViewSettings} communityName={community?.name ?? ""} />
        {isModerator && (
          <Pressable style={styles.moderateFab} onPress={openModerate}>
            <ShieldCheck size={20} weight="bold" color={colors.brandTerracottaDeep} />
          </Pressable>
        )}
        {community && isModerator && (
          <Pressable style={styles.mergeFab} onPress={() => setMergeVisible(true)}>
            <ArrowsMerge size={20} weight="bold" color={colors.ink900} />
          </Pressable>
        )}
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
      </View>

      {community && (
        <GooglePlaceDetail
          place={selectedGooglePlace}
          communityId={community.id}
          communityName={community.name}
          user={user}
          onClose={() => setSelectedGooglePlace(null)}
          onAdded={refresh}
        />
      )}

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
  fabColumn: {
    position: "absolute",
    left: spacing.lg,
    bottom: spacing.xl,
    gap: spacing.sm + 2,
    alignItems: "center",
  },
  // Same outline-circle treatment as ViewSettingsButton's own fab -
  // moderator-only controls read as a peer of view settings, not a
  // heavier/filled action like CreateMenu's "+".
  moderateFab: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  mergeFab: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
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
