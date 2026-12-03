import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { searchPlacesByText, type GooglePlaceResult } from "./places";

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
            {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.confirmButtonText}>Add</Text>}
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
        <TextInput
          style={styles.input}
          placeholder="Search the map for a place..."
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searching && <ActivityIndicator size="small" style={styles.spinner} />}
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#ccc",
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  input: {
    flex: 1,
    fontSize: 15,
  },
  spinner: {
    marginLeft: 8,
  },
  loginPrompt: {
    color: "#888",
    fontSize: 14,
  },
  suggestions: {
    backgroundColor: "#fff",
    borderRadius: 12,
    marginBottom: 8,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  suggestionRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  suggestionName: {
    fontWeight: "600",
    fontSize: 14,
  },
  suggestionAddress: {
    fontSize: 12,
    color: "#888",
  },
  confirmText: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  confirmRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  cancel: {
    color: "#333",
    fontWeight: "600",
  },
  confirmButton: {
    backgroundColor: "#222",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  confirmButtonText: {
    color: "#fff",
    fontWeight: "600",
    fontSize: 13,
  },
  error: {
    color: "red",
    fontSize: 12,
    marginTop: 6,
  },
});
