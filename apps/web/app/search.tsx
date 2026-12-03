import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { CaretLeft, MagnifyingGlass } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import AuthButton from "../AuthButton";
import ListingDetail from "../ListingDetail";
import { colors, fonts, radius, spacing, tracking } from "../theme";

type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type Listing = SearchResult["listings"][number];

const DEBOUNCE_MS = 300;
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The "I'm looking for..." flagship feature's results (Q5/GLOSSARY) -
// reached from the home page's hero search, not inline there anymore (see
// app/index.tsx). Same intersection/union resolution, same full-bleed-map-
// with-floating-header treatment as a community page.
export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(params.q ?? "");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  const mapListings: MapListing[] = useMemo(
    () =>
      (result?.listings ?? []).map((l) => ({
        id: l.id,
        name: l.location.name,
        lat: l.location.lat,
        lng: l.location.lng,
      })),
    [result],
  );

  const mapCenter = useMemo(() => {
    if (mapListings.length === 0) return DEFAULT_CENTER;
    const lat = mapListings.reduce((sum, l) => sum + l.lat, 0) / mapListings.length;
    const lng = mapListings.reduce((sum, l) => sum + l.lng, 0) / mapListings.length;
    return { lat, lng };
  }, [mapListings]);

  useEffect(() => {
    if (!query.trim()) {
      setResult(null);
      setError(null);
      return;
    }
    setLoading(true);
    const timeout = setTimeout(() => {
      trpc.search.combine
        .query({ query })
        .then((r) => {
          setResult(r);
          setError(null);
        })
        .catch((err) => setError(String(err)))
        .finally(() => setLoading(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query]);

  const handleMarkerPress = useCallback(
    (mapListing: MapListing) => {
      const found = result?.listings.find((l) => l.id === mapListing.id) ?? null;
      setSelectedListing(found);
    },
    [result],
  );

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView listings={mapListings} initialRegion={mapCenter} onMarkerPress={handleMarkerPress} />
      </View>

      <View style={styles.floatingHeader}>
        <View style={styles.headerTopRow}>
          <Pressable style={styles.backButtonRow} onPress={() => router.push("/")} hitSlop={8}>
            <CaretLeft size={16} weight="bold" color={colors.ink900} />
            <Text style={styles.backButton}>oft.io</Text>
          </Pressable>
          <AuthButton user={user} onAuthChange={setUser} />
        </View>
        <View style={styles.headerInner}>
          <View style={styles.searchBar}>
            <MagnifyingGlass size={16} weight="bold" color={colors.ink300} />
            <TextInput
              style={styles.input}
              placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
              placeholderTextColor={colors.ink300}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          {loading && <ActivityIndicator style={styles.spinner} color={colors.brandTerracotta} />}
          {error && <Text style={styles.error}>{error}</Text>}
          {result && (
            <Text style={styles.subheading}>
              {result.op === "intersection" ? "Intersection" : "Union"} of{" "}
              {result.communities.map((c) => c.name).join(result.op === "intersection" ? " + " : " or ") || "(no match)"}
              {" · "}
              {mapListings.length} {mapListings.length === 1 ? "place" : "places"}
            </Text>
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
  floatingHeader: {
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
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.sm,
  },
  headerInner: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  backButtonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  backButton: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 18,
    color: colors.ink900,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink900,
  },
  spinner: {
    marginTop: spacing.md,
  },
  subheading: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink600,
    marginTop: spacing.sm,
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    marginTop: spacing.md,
  },
});
