import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass } from "phosphor-react-native";
import { searchPlacesByText, type GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing } from "./theme";

export interface SearchMapModalProps {
  visible: boolean;
  onClose: () => void;
  // Biases results toward wherever the map is already looking, same as
  // AddLocationModal's own place search.
  center: { lat: number; lng: number };
  onFound: (result: GooglePlaceResult) => void;
}

const DEBOUNCE_MS = 300;

// A map-navigation search, not an add-a-location one: "Powell's Books" or
// "Seattle" just pan/zoom the map there (Map.web.tsx's panTo) - nothing
// gets saved. Separate from the header's community search (which finds
// categories, not places) and from AddLocationModal's search (which finds
// a place to save, not to merely look at).
export default function SearchMapModal({ visible, onClose, center, onFound }: SearchMapModalProps) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Re-seed on every open - the same instance gets reused across opens.
  useEffect(() => {
    if (visible) {
      setQuery("");
      setSuggestions([]);
      setError(null);
    }
  }, [visible]);

  useEffect(() => {
    if (!query.trim()) {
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
  }, [query, center]);

  const pick = (result: GooglePlaceResult) => {
    onFound(result);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          <View style={styles.searchRow}>
            <MagnifyingGlass size={16} weight="bold" color={colors.ink300} />
            <TextInput
              autoFocus
              style={styles.searchInput}
              placeholder="Search map"
              placeholderTextColor={colors.ink300}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searching && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
          </View>
          {suggestions.length > 0 && (
            <View style={styles.suggestions}>
              {suggestions.map((s) => (
                <Pressable key={s.id} style={styles.suggestionRow} onPress={() => pick(s)}>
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
          {error && <Text style={styles.error}>{error}</Text>}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(51,44,38,0.3)",
    justifyContent: "flex-start",
    alignItems: "center",
    paddingTop: 100,
    padding: spacing.xl,
  },
  panel: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    padding: spacing.lg + 4,
    gap: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  suggestions: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    overflow: "hidden",
  },
  suggestionRow: {
    paddingHorizontal: spacing.md,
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
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
});
