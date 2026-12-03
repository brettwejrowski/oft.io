import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, PencilSimple, WarningCircle } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import AuthButton from "../AuthButton";
import CommunityPill from "../CommunityPill";
import { forwardGeocode, reverseGeocode } from "../geocoding";
import { colors, fonts, radius, spacing, tracking } from "../theme";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;

// Portland fallback - matches the seed data (packages/db/prisma/seed.ts).
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The landing page: a hero search box over a faint, non-interactive map of
// your (guessed, editable) location, with existing/popular communities
// below as quick links. Submitting the search navigates to /search - the
// combined-intersection/union results view used to live inline here, see
// app/search.tsx.
export default function Home() {
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [communities, setCommunities] = useState<Communities>([]);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [locationLabel, setLocationLabel] = useState("Set your location");
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationInput, setLocationInput] = useState("");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [errorHovered, setErrorHovered] = useState(false);

  useEffect(() => {
    trpc.community.search.query({ query: "" }).then(setCommunities).catch(() => {});
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError("Location isn't available in this browser - set it manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCenter({ lat: latitude, lng: longitude });
        reverseGeocode(latitude, longitude).then((result) => {
          if (result) setLocationLabel(result.label);
        });
      },
      () => setLocationError("Location permission denied - set it manually."),
    );
  }, []);

  // Autocomplete against the already-loaded community list (small enough
  // that client-side filtering beats a debounced round-trip per keystroke).
  // An exact match flips the search bar into "pill" styling so the user
  // can see they've found a real community before they even hit enter.
  const matchedCommunity = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return undefined;
    return communities.find((c) => c.name.toLowerCase() === q);
  }, [query, communities]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || matchedCommunity) return [];
    return communities.filter((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())).slice(0, 5);
  }, [query, communities, matchedCommunity]);

  const submitSearch = useCallback(() => {
    if (matchedCommunity) {
      router.push(`/${matchedCommunity.slug}`);
      return;
    }
    if (suggestions.length === 1) {
      router.push(`/${suggestions[0].slug}`);
      return;
    }
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }, [query, matchedCommunity, suggestions]);

  const startEditingLocation = useCallback(() => {
    setLocationInput(locationLabel === "Set your location" ? "" : locationLabel);
    setEditingLocation(true);
  }, [locationLabel]);

  const submitLocationEdit = useCallback(() => {
    const text = locationInput.trim();
    setEditingLocation(false);
    if (!text) return;
    forwardGeocode(text).then((result) => {
      if (result) {
        setCenter({ lat: result.lat, lng: result.lng });
        setLocationLabel(result.label);
        setLocationError(null);
      } else {
        setLocationError(`Couldn't find "${text}"`);
      }
    });
  }, [locationInput]);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView listings={[]} initialRegion={center} interactive={false} faded />
      </View>

      <View style={styles.topBar}>
        <Text style={styles.wordmark}>
          oft<Text style={styles.wordmarkAccent}>.io</Text>
        </Text>
        <AuthButton user={user} onAuthChange={setUser} />
      </View>

      <View style={styles.hero} pointerEvents="box-none">
        <View style={styles.heroCard}>
          <View style={styles.heroInner}>
            <View style={[styles.searchBar, searchFocused && styles.searchBarFocused, matchedCommunity && styles.searchBarMatched]}>
              <MagnifyingGlass size={18} weight="bold" color={matchedCommunity ? colors.sage700 : colors.ink300} />
              <TextInput
                style={[styles.searchInput, matchedCommunity && styles.searchInputMatched]}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={submitSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setSearchFocused(false)}
                placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
                placeholderTextColor={colors.ink300}
                autoCapitalize="none"
                autoCorrect={false}
                // We have our own suggestion dropdown right below - the
                // browser's native autocomplete (blue inline-selected
                // suggestion text) was the actual cause of the "odd active
                // state," not a styling bug.
                autoComplete="off"
                returnKeyType="search"
              />
            </View>

            {suggestions.length > 0 && (
              <View style={styles.suggestions}>
                {suggestions.map((c) => (
                  <Pressable key={c.id} style={styles.suggestionRow} onPress={() => router.push(`/${c.slug}`)}>
                    <Text style={styles.suggestionText}>{c.name}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            <View style={styles.locationRow}>
              <Text style={styles.locationPrefix}>in </Text>
              {editingLocation ? (
                <TextInput
                  style={styles.locationInput}
                  value={locationInput}
                  onChangeText={setLocationInput}
                  onSubmitEditing={submitLocationEdit}
                  onBlur={submitLocationEdit}
                  autoFocus
                  placeholder="City, State"
                  placeholderTextColor={colors.ink300}
                  autoComplete="off"
                />
              ) : (
                <Pressable style={styles.locationLinkRow} onPress={startEditingLocation} hitSlop={8}>
                  <Text style={styles.locationLink}>{locationLabel}</Text>
                  <PencilSimple size={13} weight="bold" color={colors.ink600} />
                </Pressable>
              )}
              {locationError && (
                <View style={styles.errorWrap}>
                  <Pressable onHoverIn={() => setErrorHovered(true)} onHoverOut={() => setErrorHovered(false)} hitSlop={8}>
                    <WarningCircle size={16} weight="bold" color={colors.voteDown} />
                  </Pressable>
                  {errorHovered && (
                    <View style={styles.errorTooltip}>
                      <Text style={styles.errorTooltipText}>{locationError}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            <View style={styles.chipCloud}>
              {communities.map((c) => (
                <CommunityPill key={c.id} name={c.name} onPress={() => router.push(`/${c.slug}`)} />
              ))}
            </View>
          </View>
        </View>
      </View>

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  wordmark: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 28,
    color: colors.ink900,
  },
  wordmarkAccent: {
    color: colors.brandTerracottaDeep,
  },
  hero: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
  },
  // A frosted-card backdrop behind the controls, independent of the map's
  // own fade gradient (Map.web.tsx) - the gradient alone still let map
  // detail compete with the text on top of it.
  heroCard: {
    width: "100%",
    maxWidth: 560 + spacing.xxl * 2,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 28,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xl,
  },
  heroInner: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    gap: spacing.lg,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    width: "100%",
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md + 4,
    shadowColor: colors.ink900,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  searchBarFocused: {
    borderColor: colors.brandTerracotta,
    borderWidth: 2,
  },
  searchBarMatched: {
    backgroundColor: `${colors.sage500}2E`,
    borderColor: colors.sage500,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 17,
    color: colors.ink900,
    // react-native-web draws a default focus outline ring on TextInput
    // that clashed with our own border treatment above - width 0 removes
    // it regardless of outlineStyle; ignored harmlessly on native.
    outlineWidth: 0,
  },
  searchInputMatched: {
    fontFamily: fonts.bodySemibold,
    color: colors.sage700,
  },
  suggestions: {
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card - 4,
    overflow: "hidden",
    shadowColor: colors.ink900,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    marginTop: -spacing.sm,
  },
  suggestionRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  suggestionText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  locationRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
  },
  locationPrefix: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink600,
  },
  locationLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  locationLink: {
    fontFamily: fonts.bodySemibold,
    fontSize: 15,
    color: colors.ink900,
  },
  locationInput: {
    fontFamily: fonts.bodySemibold,
    fontSize: 15,
    color: colors.ink900,
    borderBottomWidth: 1,
    borderBottomColor: colors.ink300,
    minWidth: 140,
    textAlign: "center",
    outlineWidth: 0,
  },
  errorWrap: {
    position: "relative",
  },
  errorTooltip: {
    position: "absolute",
    bottom: 24,
    left: "50%",
    transform: [{ translateX: -90 }],
    width: 180,
    backgroundColor: colors.ink900,
    borderRadius: radius.input,
    padding: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  errorTooltipText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.surfaceCard,
    textAlign: "center",
  },
  chipCloud: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm + 2,
    marginTop: spacing.xs,
  },
});
