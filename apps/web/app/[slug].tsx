import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import AuthButton from "../AuthButton";
import SaveSpotFlow from "../SaveSpotFlow";
import ListingDetail from "../ListingDetail";

type Community = Awaited<ReturnType<typeof trpc.community.bySlug.query>>;
type Listings = Awaited<ReturnType<typeof trpc.listing.listByCommunity.query>>;
type Listing = Listings[number];

// Matches app/index.tsx's seed-data fallback.
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The per-community page (the slug in the URL *is* the "what am I looking
// at" answer the user asked for): a full-bleed map of just this
// Community's Listings, with a floating header carrying its name/
// description and a Save-spot flow scoped to this one Community.
export default function CommunityScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [community, setCommunity] = useState<Community>(null);
  const [listings, setListings] = useState<Listings>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  const refresh = useCallback(() => {
    if (!slug) return;
    setLoading(true);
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
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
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

  const handleMarkerPress = useCallback(
    (mapListing: MapListing) => {
      setSelectedListing(listings.find((l) => l.id === mapListing.id) ?? null);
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
        <MapView listings={mapListings} initialRegion={mapCenter} onMarkerPress={handleMarkerPress} />
      </View>

      <View style={styles.floatingHeader}>
        <View style={styles.headerTopRow}>
          <Pressable onPress={() => router.push("/")} hitSlop={8}>
            <Text style={styles.backButton}>{"‹"} All communities</Text>
          </Pressable>
          <AuthButton user={user} onAuthChange={setUser} />
        </View>
        <Text style={styles.communityName}>{community?.name ?? slug}</Text>
        {community?.description && <Text style={styles.communityDescription}>{community.description}</Text>}
        <Text style={styles.count}>
          {mapListings.length} {mapListings.length === 1 ? "place" : "places"}
        </Text>
        {community && <SaveSpotFlow user={user} communities={[community]} onSaved={refresh} />}
        {loading && <ActivityIndicator style={styles.spinner} />}
      </View>

      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  notFoundText: {
    fontSize: 16,
  },
  link: {
    color: "#0a66c2",
    fontWeight: "600",
  },
  floatingHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 56,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  backButton: {
    color: "#0a66c2",
    fontWeight: "600",
  },
  communityName: {
    fontSize: 24,
    fontWeight: "700",
  },
  communityDescription: {
    fontSize: 14,
    color: "#555",
    marginTop: 2,
  },
  count: {
    fontSize: 12,
    color: "#888",
    marginTop: 4,
  },
  spinner: {
    marginTop: 8,
  },
});
