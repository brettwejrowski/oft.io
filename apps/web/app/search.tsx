import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import ListingDetail from "../ListingDetail";
import QueryHeader from "../QueryHeader";
import { fuzzyMatchCommunity } from "../queryHighlight";
import { colors } from "../theme";

type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type Listing = SearchResult["listings"][number];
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
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(params.q ?? "");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [allCommunities, setAllCommunities] = useState<AllCommunities>([]);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
    trpc.community.search.query({ query: "" }).then(setAllCommunities).catch(() => {});
  }, []);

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

  // A single resolved Community doesn't need this page - it needs the
  // community page. Fires whether the original query only ever matched
  // one Community, or editing the text left just one.
  useEffect(() => {
    if (result && result.communities.length === 1) {
      router.replace(`/${result.communities[0].slug}`);
    }
  }, [result]);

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

  const handleMarkerPress = useCallback(
    (mapListing: MapListing) => {
      const found = result?.listings.find((l) => l.id === mapListing.id) ?? null;
      setSelectedListing(found);
    },
    [result],
  );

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
          initialRegion={mapCenter}
          selectedListingId={selectedListing?.id}
          onMarkerPress={handleMarkerPress}
        />
      </View>

      {/* Before QueryHeader in paint order, not after - the sidebar runs
          full-height and the header needs to paint over its top edge, not
          the other way around. */}
      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />

      <QueryHeader
        query={query}
        onQueryChange={setQuery}
        onSubmit={handleQuerySubmit}
        communities={allCommunities}
        user={user}
        onAuthChange={setUser}
        loading={loading}
        error={error}
        emptyText={result && result.communities.length === 0 ? "No communities matched." : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
});
