import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { searchPlacesByText, type GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing } from "./theme";

export interface PlaceSearchBarProps {
  communityId: string;
  communityName: string;
  center: { lat: number; lng: number };
  user: PublicUser | null;
  onAdded: () => void;
}

const DEBOUNCE_MS = 300;

// The always-visible bottom search bar (per the community-page sketch) -
// searches Google Places directly (not our DB stub, see places.ts) so it
// finds real nearby places, not just what's already been submitted.
export default function PlaceSearchBar({ communityId, communityName, center, user, onAdded }: PlaceSearchBarProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState<GooglePlaceResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!query.trim() || confirming) {
      setSuggestions([]);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(() => {
      searchPlacesByText(query, center)
        .then(setSuggestions)
        .catch((err) => setError(String(err)))
        .finally(() => setSearching(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query, center, confirming]);

  function reset() {
    setQuery("");
    setSuggestions([]);
    setConfirming(null);
    setError(null);
  }

  function confirmAdd() {
    if (!confirming) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: confirming.id,
        name: confirming.name,
        address: confirming.address,
        lat: confirming.lat,
        lng: confirming.lng,
        communityIds: [communityId],
      })
      .then(() => {
        reset();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }

  if (!user) {
    return (
      <View style={styles.bar}>
        <Text style={styles.loginPrompt}>Log in to add a place</Text>
      </View>
    );
  }

  if (confirming) {
    return (
      <View style={styles.bar}>
        <Text style={styles.confirmText} numberOfLines={1}>
          Add "{confirming.name}" to {communityName}?
        </Text>
        <View style={styles.confirmRow}>
          <Pressable onPress={reset}>
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Pressable style={styles.confirmButton} onPress={confirmAdd} disabled={submitting}>
            {submitting ? (
              <ActivityIndicator size="small" color={colors.surfaceCard} />
            ) : (
              <Text style={styles.confirmButtonText}>Add</Text>
            )}
          </Pressable>
        </View>
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View>
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((s) => (
            <Pressable key={s.id} style={styles.suggestionRow} onPress={() => setConfirming(s)}>
              <Text style={styles.suggestionName}>{s.name}</Text>
              {s.address && (
                <Text style={styles.suggestionAddress} numberOfLines={1}>
                  {s.address}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
      )}
      <View style={styles.bar}>
        <MagnifyingGlass size={16} weight="bold" color={colors.ink300} />
        <TextInput
          style={styles.input}
          placeholder="Search the map for a place..."
          placeholderTextColor={colors.ink300}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searching && <ActivityIndicator size="small" style={styles.spinner} color={colors.brandTerracotta} />}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    shadowColor: colors.ink900,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
  },
  spinner: {
    marginLeft: spacing.sm,
  },
  loginPrompt: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 14,
  },
  suggestions: {
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card - 4,
    marginBottom: spacing.sm,
    overflow: "hidden",
    shadowColor: colors.ink900,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  suggestionRow: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  suggestionName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  suggestionAddress: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  confirmText: {
    flex: 1,
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  confirmRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  cancel: {
    fontFamily: fonts.bodySemibold,
    color: colors.ink900,
  },
  confirmButton: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm - 2,
  },
  confirmButtonText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 13,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 12,
    marginTop: spacing.xs + 2,
  },
});
