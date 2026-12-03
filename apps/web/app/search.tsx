import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { CaretLeft } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import type { MapListing } from "../Map.types";
import AuthButton from "../AuthButton";
import CommunityPill from "../CommunityPill";
import ListingDetail from "../ListingDetail";
import { colors, fonts, spacing, tracking } from "../theme";

type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;
type Listing = SearchResult["listings"][number];
type Community = SearchResult["communities"][number];

const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };
// Collapse to this many pills before showing a "+N more" expand affordance -
// a heuristic (not real layout measurement), matching the "browser address
// bar" collapse-then-expand behavior asked for without needing onLayout
// plumbing for a row that's rarely more than 2-3 pills long anyway.
const COLLAPSE_THRESHOLD = 2;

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
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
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

  const visibleSegments = expanded ? resolvedSegments : resolvedSegments.slice(0, COLLAPSE_THRESHOLD);
  const hiddenCount = resolvedSegments.length - visibleSegments.length;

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
          {loading && <ActivityIndicator style={styles.spinner} color={colors.brandTerracotta} />}
          {error && <Text style={styles.error}>{error}</Text>}

          {resolvedSegments.length > 0 ? (
            <View style={[styles.pillRow, expanded && styles.pillRowExpanded]}>
              {visibleSegments.map((segment, i) => (
                <Fragment key={segment.community.id}>
                  {i > 0 && <Text style={styles.connector}>{(segment.connector ?? "with").toLowerCase()}</Text>}
                  <CommunityPill
                    name={segment.community.name}
                    onPress={() => router.push(`/${segment.community.slug}`)}
                    onRemove={() => handleRemove(resolvedSegments.indexOf(segment))}
                  />
                </Fragment>
              ))}
              {!expanded && hiddenCount > 0 && (
                <Pressable onPress={() => setExpanded(true)} hitSlop={8}>
                  <Text style={styles.moreIndicator}>+{hiddenCount} more</Text>
                </Pressable>
              )}
            </View>
          ) : (
            result && <Text style={styles.empty}>No communities matched.</Text>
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
  spinner: {
    marginVertical: spacing.sm,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    overflow: "hidden",
    alignItems: "center",
    gap: spacing.sm,
  },
  pillRowExpanded: {
    flexWrap: "wrap",
  },
  connector: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink600,
  },
  moreIndicator: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink600,
  },
  empty: {
    fontFamily: fonts.body,
    color: colors.ink600,
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    marginBottom: spacing.sm,
  },
});
