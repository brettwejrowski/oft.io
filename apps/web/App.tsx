import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import MapView from "./Map";
import type { MapListing } from "./Map.types";
import AuthButton from "./AuthButton";
import SaveSpotFlow from "./SaveSpotFlow";
import ListingDetail from "./ListingDetail";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;
type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type Listing = SearchResult["listings"][number];

const DEBOUNCE_MS = 300;

// Fallback center when there's nothing to average a region from yet -
// matches the seed data's city (see packages/db/prisma/seed.ts).
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The "I'm looking for..." flagship feature (Q5/GLOSSARY): free text like
// "dive bars with smash burgers" resolves to an intersection of those two
// Communities' Listings; "x or y" resolves to a union. Below the search
// box, an empty query falls back to browsing all Communities.
export default function App() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [communities, setCommunities] = useState<Communities>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);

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
    trpc.community.search.query({ query: "" }).then(setCommunities).catch((err) => setError(String(err)));
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  // Extracted so SaveSpotFlow's onSaved can re-run the current search
  // after adding a Listing, without duplicating the debounced effect below.
  const runSearch = useCallback((q: string) => {
    if (!q.trim()) {
      setResult(null);
      setError(null);
      return;
    }
    setLoading(true);
    trpc.search.combine
      .query({ query: q })
      .then((r) => {
        setResult(r);
        setError(null);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => runSearch(query), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query, runSearch]);

  const handleMarkerPress = useCallback(
    (mapListing: MapListing) => {
      const found = result?.listings.find((l) => l.id === mapListing.id) ?? null;
      setSelectedListing(found);
    },
    [result],
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>oft.io</Text>
        <AuthButton user={user} onAuthChange={setUser} />
      </View>
      <TextInput
        style={styles.input}
        placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <SaveSpotFlow user={user} communities={communities} onSaved={() => runSearch(query)} />

      {loading && <ActivityIndicator style={styles.spinner} />}
      {error && <Text style={styles.error}>{error}</Text>}

      {result ? (
        <View style={styles.resultContainer}>
          <Text style={styles.subheading}>
            {result.op === "intersection" ? "Intersection" : "Union"} of{" "}
            {result.communities.map((c) => c.name).join(result.op === "intersection" ? " + " : " or ") || "(no match)"}
            {" · "}
            {mapListings.length} {mapListings.length === 1 ? "place" : "places"}
          </Text>
          <View style={styles.mapContainer}>
            <MapView listings={mapListings} initialRegion={mapCenter} onMarkerPress={handleMarkerPress} />
          </View>
        </View>
      ) : (
        <>
          <Text style={styles.subheading}>Browse communities</Text>
          <FlatList
            data={communities}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={styles.name}>{item.name}</Text>
                {item.description && <Text>{item.description}</Text>}
              </View>
            )}
          />
        </>
      )}

      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    paddingTop: 60,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  heading: {
    fontSize: 24,
    fontWeight: "700",
  },
  subheading: {
    fontSize: 14,
    fontWeight: "600",
    color: "#555",
    marginTop: 16,
    marginBottom: 8,
  },
  resultContainer: {
    flex: 1,
  },
  mapContainer: {
    flex: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  spinner: {
    marginTop: 12,
  },
  row: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  name: {
    fontWeight: "600",
  },
  meta: {
    color: "#888",
    fontSize: 12,
  },
  error: {
    color: "red",
    marginTop: 12,
  },
});
