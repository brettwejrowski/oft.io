import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import AuthButton from "../AuthButton";
import ListingDetail from "../ListingDetail";
import GooglePlaceDetail from "../GooglePlaceDetail";
import AddLocationModal from "../AddLocationModal";
import ViewSettingsButton, { DEFAULT_VIEW_SETTINGS, type ViewSettings } from "../ViewSettingsButton";
import { searchPlacesByText, type GooglePlaceResult } from "../places";
import { colors, fonts, spacing } from "../theme";

type Community = Awaited<ReturnType<typeof trpc.community.bySlug.query>>;
type Listings = Awaited<ReturnType<typeof trpc.listing.listByCommunity.query>>;
type Listing = Listings[number];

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
  const [pickedCoords, setPickedCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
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
        return trpc.listing.listByCommunity.query({ communityId: found.id });
      })
      .then((l) => setListings(l ?? []))
      .catch(() => setNotFound(true));
  }, [slug]);

  useEffect(() => {
    refresh();
  }, [refresh]);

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
      setSelectedListing(listings.find((l) => l.id === marker.id) ?? null);
    },
    [listings, googlePlaceResults],
  );

  const handleMapPress = useCallback((coords: { lat: number; lng: number }) => {
    setPickingOnMap(false);
    setPickedCoords(coords);
  }, []);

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
          onMarkerPress={handleMarkerPress}
          onMapPress={pickingOnMap ? handleMapPress : undefined}
        />
      </View>

      <View style={styles.header}>
        <Pressable onPress={() => router.push("/")} hitSlop={8} style={styles.breadcrumb}>
          <Text style={styles.breadcrumbMuted}>oft.io</Text>
          <Text style={styles.breadcrumbMuted}> {"›"} </Text>
          <Text style={styles.breadcrumbActive}>{community?.name ?? slug}</Text>
        </Pressable>
        <AuthButton user={user} onAuthChange={setUser} />
      </View>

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
        {community && (
          <AddLocationModal
            communityId={community.id}
            communityName={community.name}
            center={mapCenter}
            user={user}
            onAdded={refresh}
            pickedCoords={pickedCoords}
            onRequestPickOnMap={() => setPickingOnMap(true)}
          />
        )}
      </View>

      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />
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
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: `${colors.surfaceCard}F5`,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  breadcrumb: {
    flexDirection: "row",
    alignItems: "center",
  },
  breadcrumbMuted: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.ink600,
  },
  // Same family/size as the "oft.io" prefix, distinguished only by color -
  // Fraunces at this size, inline next to a sans-serif prefix, read as
  // mismatched rather than distinctive; it has more room to work in
  // ListingDetail's title instead.
  breadcrumbActive: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.ink900,
  },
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
