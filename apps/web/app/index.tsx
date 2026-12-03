import { useCallback, useEffect, useState } from "react";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, PencilSimple } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import AuthButton from "../AuthButton";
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
  const [communities, setCommunities] = useState<Communities>([]);
  const [user, setUser] = useState<PublicUser | null>(null);

  const [center, setCenter] = useState(DEFAULT_CENTER);
  const [locationLabel, setLocationLabel] = useState("Set your location");
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationInput, setLocationInput] = useState("");
  const [locationError, setLocationError] = useState<string | null>(null);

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

  const submitSearch = useCallback(() => {
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }, [query]);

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
        <Text style={styles.wordmark}>oft.io</Text>
        <AuthButton user={user} onAuthChange={setUser} />
      </View>

      <View style={styles.hero} pointerEvents="box-none">
        <View style={styles.heroInner}>
          <View style={styles.searchBar}>
            <MagnifyingGlass size={18} weight="bold" color={colors.ink300} />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={submitSearch}
              placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
              placeholderTextColor={colors.ink300}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>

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
              />
            ) : (
              <Pressable style={styles.locationLinkRow} onPress={startEditingLocation} hitSlop={8}>
                <Text style={styles.locationLink}>{locationLabel}</Text>
                <PencilSimple size={13} weight="bold" color={colors.ink600} />
              </Pressable>
            )}
          </View>
          {locationError && <Text style={styles.error}>{locationError}</Text>}

          <View style={styles.chipCloud}>
            {communities.map((c) => (
              <Pressable key={c.id} style={styles.chip} onPress={() => router.push(`/${c.slug}`)}>
                <Text style={styles.chipText}>{c.name}</Text>
              </Pressable>
            ))}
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
    fontSize: 20,
    color: colors.ink900,
  },
  hero: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
  },
  heroInner: {
    width: "100%",
    maxWidth: 560,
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
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 17,
    color: colors.ink900,
  },
  locationRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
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
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: "center",
  },
  chipCloud: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm + 2,
    marginTop: spacing.xs,
  },
  chip: {
    backgroundColor: `${colors.sage500}2E`,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chipText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.sage700,
  },
});
