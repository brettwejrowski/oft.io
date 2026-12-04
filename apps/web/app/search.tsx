import { useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import ListingDetail from "../ListingDetail";
import QueryHeader from "../QueryHeader";
import { colors } from "../theme";

type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type Listing = SearchResult["listings"][number];
type Community = SearchResult["communities"][number];
type AllCommunities = Awaited<ReturnType<typeof trpc.community.search.query>>;

const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

interface ResolvedSegment {
  community: Community;
  // The literal word the user typed before this pill ("with"/"and"/"or"),
  // or null for the first pill. Mirrors packages/api/src/routers/search.ts's
  // splitQuery, but keeps the connector instead of discarding it - that
  // function only needs op+fragments, we also need which literal word was
  // used, purely for display.
  connector: string | null;
}

function fuzzyMatches(fragment: string, name: string): boolean {
  const f = fragment.trim().toLowerCase();
  const n = name.toLowerCase();
  return f === n || n.includes(f) || f.includes(n);
}

function splitQueryWithConnectors(query: string): { fragments: string[]; connectors: string[] } {
  // String.split with a capturing group interleaves the captured delimiter
  // into the result array, which is exactly what lets us recover the
  // literal connector words (vs. the backend, which only needs to know
  // *that* a split happened, not what the delimiter text was).
  const orSplit = query.split(/\b(or)\b/i);
  const orFragments = orSplit.filter((_, i) => i % 2 === 0).map((s) => s.trim()).filter(Boolean);
  const orConnectors = orSplit.filter((_, i) => i % 2 === 1);
  if (orFragments.length > 1) {
    return { fragments: orFragments, connectors: orConnectors };
  }
  const andSplit = query.split(/\b(with|and)\b/i);
  const andFragments = andSplit.filter((_, i) => i % 2 === 0).map((s) => s.trim()).filter(Boolean);
  const andConnectors = andSplit.filter((_, i) => i % 2 === 1);
  return { fragments: andFragments.length > 0 ? andFragments : [query.trim()], connectors: andConnectors };
}

function buildQueryFromSegments(segments: ResolvedSegment[]): string {
  return segments.map((s, i) => (i === 0 ? s.community.name : `${s.connector ?? "with"} ${s.community.name}`)).join(" ");
}

// The "I'm looking for..." flagship feature's results (Q5/GLOSSARY) -
// reached from the home page's hero search, not inline there anymore (see
// app/index.tsx). No search box here anymore and no "intersection"/"union"
// jargon - the resolved Communities render as a row of pills joined by
// whatever connector word the user actually typed, removable, clickable
// straight through to each community's own page. A single resolved
// Community skips this page entirely via redirect below.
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
    trpc.search.combine
      .query({ query })
      .then((r) => {
        setResult(r);
        setError(null);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [query]);

  // A single resolved Community doesn't need this page - it needs the
  // community page. Fires whether the original query only ever matched
  // one Community, or removing pills left just one.
  useEffect(() => {
    if (result && result.communities.length === 1) {
      router.replace(`/${result.communities[0].slug}`);
    }
  }, [result]);

  const resolvedSegments = useMemo<ResolvedSegment[]>(() => {
    if (!result) return [];
    const { fragments, connectors } = splitQueryWithConnectors(query);
    const used = new Set<string>();
    const segments: ResolvedSegment[] = [];
    fragments.forEach((fragment, i) => {
      const match = result.communities.find((c) => !used.has(c.id) && fuzzyMatches(fragment, c.name));
      if (match) {
        used.add(match.id);
        segments.push({ community: match, connector: segments.length === 0 ? null : (connectors[i - 1] ?? null) });
      }
    });
    // Safety net: local fragment matching should mirror the backend's, but
    // if it ever diverges, fall back to the backend's own resolved list
    // rather than silently dropping pills the user can see are missing.
    if (segments.length < result.communities.length) {
      const fallbackConnector = result.op === "union" ? "or" : "with";
      return result.communities.map((community, i) => ({ community, connector: i === 0 ? null : fallbackConnector }));
    }
    return segments;
  }, [query, result]);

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

  const handleRemove = useCallback(
    (index: number) => {
      const remaining = resolvedSegments.filter((_, i) => i !== index);
      setQuery(remaining.length === 0 ? "" : buildQueryFromSegments(remaining));
    },
    [resolvedSegments],
  );

  // Only offer to create from a single bare term - a multi-term query
  // that resolved to nothing is ambiguous about which word(s) would even
  // be the new community's name, so that case just keeps the plain
  // "no communities matched" message.
  const unresolvedQuery = useMemo(() => {
    if (!result || resolvedSegments.length > 0) return undefined;
    if (/\b(with|and|or)\b/i.test(query)) return undefined;
    return query.trim() || undefined;
  }, [result, resolvedSegments, query]);

  // Extends the current query with another community - this is the other
  // half of what lets this page and the community page fluidly swap: a
  // community page adding a second community navigates here; this page
  // just keeps growing the same way whether it started with one or many.
  const handleAdd = useCallback((name: string) => {
    setQuery((q) => (q.trim() ? `${q.trim()} with ${name}` : name));
  }, []);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView listings={mapListings} initialRegion={mapCenter} onMarkerPress={handleMarkerPress} />
      </View>

      <QueryHeader
        segments={resolvedSegments.map((s) => ({ name: s.community.name, slug: s.community.slug, connector: s.connector }))}
        communities={allCommunities}
        onRemove={handleRemove}
        onPillPress={(slug) => router.push(`/${slug}`)}
        onAdd={handleAdd}
        user={user}
        onAuthChange={setUser}
        loading={loading}
        error={error}
        emptyText={result ? "No communities matched." : undefined}
        unresolvedQuery={unresolvedQuery}
      />

      <ListingDetail listing={selectedListing} user={user} onClose={() => setSelectedListing(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
});
