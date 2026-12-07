import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, X } from "phosphor-react-native";
import { searchPlacesByText, type GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing } from "./theme";

export interface SearchMapBarProps {
  // Biases results toward wherever the map is already looking, same as
  // AddLocationModal's own place search.
  center: { lat: number; lng: number };
  onFound: (result: GooglePlaceResult) => void;
}

const DEBOUNCE_MS = 300;
const EXPANDED_WIDTH = 360;

// A map-navigation search, not an add-a-location one: "Powell's Books" or
// "Seattle" just pan/zoom the map there (Map.web.tsx's panTo) - nothing
// gets saved. Separate from the header's community search (which finds
// categories, not places) and from AddLocationModal's search (which finds
// a place to save, not to merely look at).
//
// The collapsed state is a normal fab (same treatment as CreateMenu's
// neighbors) and renders in-flow in the fabColumn it sits in; expanding it
// switches to an absolutely-positioned overlay instead (so it can grow
// past the column's own 44px width without widening the column itself),
// anchored to the exact same bottom-left corner the collapsed button sat
// at - visually, the button becomes the bar rather than a separate thing
// opening elsewhere. The expanded bar borrows the home page's hero search
// box styling (pill shape, same padding) but drops its shadow - it's
// meant to read as floating directly on the map, not as a raised card.
export default function SearchMapBar({ center, onFound }: SearchMapBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const collapse = () => {
    setExpanded(false);
    setQuery("");
    setSuggestions([]);
    setError(null);
  };

  useEffect(() => {
    if (!expanded || !query.trim()) {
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
  }, [expanded, query, center]);

  const pick = (result: GooglePlaceResult) => {
    onFound(result);
    collapse();
  };

  if (!expanded) {
    return (
      <Pressable style={styles.collapsed} onPress={() => setExpanded(true)}>
        <MagnifyingGlass size={20} weight="bold" color={colors.ink900} />
      </Pressable>
    );
  }

  return (
    <View style={styles.expandedWrap}>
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
      <View style={styles.bar}>
        <MagnifyingGlass size={18} weight="bold" color={colors.ink300} />
        <TextInput
          autoFocus
          style={styles.input}
          placeholder="Search map"
          placeholderTextColor={colors.ink300}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {searching && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
        <Pressable onPress={collapse} hitSlop={8}>
          <X size={16} weight="bold" color={colors.ink300} />
        </Pressable>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  collapsed: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  // Anchored to the fabColumn parent's own bottom-left corner (fabColumn
  // itself is position:"absolute", which makes it the positioning context
  // for this) - the same corner the collapsed button above occupied.
  expandedWrap: {
    position: "absolute",
    left: 0,
    bottom: 0,
    width: EXPANDED_WIDTH,
  },
  // Same shape/padding as the home page's hero search box (searchBar in
  // app/index.tsx) - no shadow, so it reads as floating flush on the map
  // rather than a raised card.
  bar: {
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
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  suggestions: {
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.card,
    overflow: "hidden",
    marginBottom: spacing.sm,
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
    marginTop: spacing.xs,
  },
});
