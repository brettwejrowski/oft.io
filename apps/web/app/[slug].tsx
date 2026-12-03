import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import AuthButton from "../AuthButton";
import ListingDetail from "../ListingDetail";
import PlaceSearchBar from "../PlaceSearchBar";
import AddLocationModal from "../AddLocationModal";
import ViewSettingsButton, { DEFAULT_VIEW_SETTINGS, type ViewSettings } from "../ViewSettingsButton";
import { searchPlacesByText } from "../places";
import { colors, fonts, spacing } from "../theme";

type Community = Awaited<ReturnType<typeof trpc.community.bySlug.query>>;
type Listings = Awaited<ReturnType<typeof trpc.listing.listByCommunity.query>>;
type Listing = Listings[number];

// Matches app/index.tsx's seed-data fallback.
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The per-community page. Header is just "oft.io > {Community}" + account
// (per the sketch - no inline save-flow or description anymore). Bottom
// chrome: an always-visible Google-Places search bar for adding a place,
// a "+" for manual entry, and a gear for view settings (currently just the
// "show Google results" toggle, with room reserved for future filters).
export default function CommunityScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [community, setCommunity] = useState<Community>(null);
  const [listings, setListings] = useState<Listings>([]);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [viewSettings, setViewSettings] = useState<ViewSettings>(DEFAULT_VIEW_SETTINGS);
  const [googleResults, setGoogleResults] = useState<MapListing[]>([]);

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

  // Live Google Places results for the community's name - off by default
  // (ViewSettingsButton), fetched once per toggle-on against the current
  // map center rather than continuously re-searching while panning.
  useEffect(() => {
    if (!viewSettings.showGoogleResults || !community) {
      setGoogleResults([]);
      return;
    }
    searchPlacesByText(community.name, mapCenter)
      .then((results) => setGoogleResults(results.map((r) => ({ id: `google:${r.id}`, name: r.name, lat: r.lat, lng: r.lng }))))
      .catch(() => setGoogleResults([]));
  }, [viewSettings.showGoogleResults, community, mapCenter]);

  const handleMarkerPress = useCallback(
    (marker: MapListing, kind: "submitted" | "google") => {
      if (kind === "google") return; // adding a Google result directly is a future enhancement
      setSelectedListing(listings.find((l) => l.id === marker.id) ?? null);
    },
    [listings],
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
          onMarkerPress={handleMarkerPress}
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

      <View style={styles.fabColumn}>
        <ViewSettingsButton settings={viewSettings} onChange={setViewSettings} communityName={community?.name ?? ""} />
        {community && <AddLocationModal communityId={community.id} communityName={community.name} user={user} onAdded={refresh} />}
      </View>

      <View style={styles.searchBarSlot}>
        <View style={styles.searchBarInner}>
          {community && (
            <PlaceSearchBar
              communityId={community.id}
              communityName={community.name}
              center={mapCenter}
              user={user}
              onAdded={refresh}
            />
          )}
        </View>
      </View>

      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />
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
  searchBarSlot: {
    position: "absolute",
    bottom: spacing.xl,
    left: spacing.lg + 44 + spacing.sm + 2 + spacing.lg,
    right: spacing.lg,
  },
  searchBarInner: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
});
