import { useEffect, useRef, useState, type ElementRef } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, X } from "phosphor-react-native";
import { geocodeArea, searchPlacesByText, type GooglePlaceResult } from "./places";
import type { MapBounds } from "./Map.types";
import { colors, fonts, radius, spacing } from "./theme";

export interface SearchMapBarProps {
  // Biases results toward wherever the map is already looking, same as
  // AddLocationModal's own place search.
  center: { lat: number; lng: number };
  // The live map's current viewport (Map.web.tsx's MapBoundsReporter, via
  // [slug].tsx) - passed straight through to searchPlacesByText, which does
  // the actual viewport-restriction/floor-topup work.
  bounds?: MapBounds;
  // Fires on every suggestions change (including back to empty on
  // collapse/clear) - lets the page mirror them into MapView's
  // `searchResults` pin layer, since results now show on the map itself
  // rather than in a text dropdown here.
  onResultsChange?: (results: GooglePlaceResult[]) => void;
  // Fires instead of a place search when the typed query geocodes to a
  // geographic area ("Baltimore, MD") rather than a business/POI - see the
  // geocode-first check in the search effect below. The page wires this to
  // MapView's `panTo` (same mechanism a search-pin click already uses),
  // so the map pans/zooms there instead of showing pins for it.
  onAreaFound?: (area: { lat: number; lng: number; bounds?: MapBounds }) => void;
}

const DEBOUNCE_MS = 300;
const COLLAPSED_SIZE = 44;
const EXPANDED_WIDTH = 360;
const ANIM_MS = 220;

// A map-navigation search, not an add-a-location one: results land as
// pins on the map (Map.web.tsx's "search" marker kind) rather than being
// saved - clicking one opens an info box to view or add it (the page's
// own marker-click handling), which leaves this bar and its pins exactly
// as they were (no pan/zoom, no clearing the query/results) so browsing
// several results in a row doesn't mean re-searching every time. Separate
// from the header's community search (which finds categories, not
// places) and from AddLocationModal's search (which finds a place to
// save, not to merely look at).
//
// The rendered control is always the *same* element (one Animated.View,
// one fixed 44px height, same icon/padding) whose width animates between
// the collapsed circle and the expanded pill - not a swap between two
// different things. overflow: "hidden" on it is what makes the text
// input/suggestions "reveal" as it grows, instead of needing a separate
// cross-fade. A reserved, always-present 44x44 placeholder sits in
// fabColumn's normal flow underneath (see `anchor`/`placeholder` below) so
// the "+" button beside it never shifts position - the first version of
// this let the expanded state remove its own flow contribution entirely,
// which shrank the column and dropped "+" right where the search button
// used to be.
export default function SearchMapBar({ center, bounds, onResultsChange, onAreaFound }: SearchMapBarProps) {
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const width = useRef(new Animated.Value(COLLAPSED_SIZE)).current;
  const inputRef = useRef<ElementRef<typeof TextInput>>(null);
  // Lets the search effect below tell a genuinely new query (reset the
  // list) apart from a bounds-only re-trigger of the same query (merge
  // into it instead) - see that effect's comment.
  const prevQueryRef = useRef("");
  // Remembers whether the current query was resolved as a geographic area
  // (geocodeArea) rather than a place search - set by the search effect,
  // read by that same effect on a bounds-only retrigger of the same query
  // text, so panning (which itself changes bounds once it settles) doesn't
  // re-geocode and re-pan in a loop, and doesn't also run a place search
  // for a query that was never meant to be one.
  const areaQueryRef = useRef<string | null>(null);

  const setExpandedAnimated = (next: boolean) => {
    setExpanded(next);
    Animated.timing(width, {
      toValue: next ? EXPANDED_WIDTH : COLLAPSED_SIZE,
      duration: ANIM_MS,
      easing: Easing.out(Easing.cubic),
      // Width isn't supported by the native driver (it affects layout,
      // not just paint) - irrelevant on web anyway, where this all
      // compiles to a plain CSS transition regardless.
      useNativeDriver: false,
    }).start();
    if (next) {
      // Focus once the grow animation is mostly done rather than
      // instantly, so the cursor doesn't show up in a box that's still
      // visibly resizing.
      setTimeout(() => inputRef.current?.focus(), ANIM_MS * 0.6);
    }
  };

  const collapse = () => {
    setExpandedAnimated(false);
    setQuery("");
    setSuggestions([]);
    setError(null);
  };

  useEffect(() => {
    if (!expanded || !query.trim()) {
      setSuggestions([]);
      return;
    }
    // This effect also re-runs on a bounds-only change (panning, while the
    // same query is still active) - that case should merge newly-found
    // results into what's already shown instead of replacing it, so
    // already-rendered pins don't flicker away and back on every pan. Only
    // an actual query-text change resets to a fresh list.
    const isNewQuery = query !== prevQueryRef.current;
    prevQueryRef.current = query;
    setSearching(true);
    const timeout = setTimeout(() => {
      (async () => {
        try {
          // Geocode-first check, only on a genuinely new query - geocoding
          // doesn't depend on the viewport, so re-running it on a
          // bounds-only retrigger would just re-fire onAreaFound (panning
          // again) as that very pan settles and reports a new bounds. If
          // the previous run of this same query resolved as an area,
          // there's nothing to do here either: it was never a place
          // search to begin with.
          if (isNewQuery) {
            const area = await geocodeArea(query);
            areaQueryRef.current = area ? query : null;
            if (area) {
              setSuggestions([]);
              onAreaFound?.(area);
              return;
            }
          } else if (areaQueryRef.current === query) {
            return;
          }
          const results = await searchPlacesByText(query, center, bounds);
          setSuggestions((prev) => {
            if (isNewQuery) return results;
            const seenIds = new Set(prev.map((r) => r.id));
            const merged = results.filter((r) => !seenIds.has(r.id));
            return merged.length > 0 ? [...prev, ...merged] : prev;
          });
        } catch (err) {
          setError(String(err));
        } finally {
          setSearching(false);
        }
      })();
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [expanded, query, center, bounds, onAreaFound]);

  // Mirrors every suggestions change up to the page, which renders them as
  // pins on the map itself (see SearchMapBarProps.onResultsChange) - this
  // also naturally clears the map's pins on collapse/clear, since
  // `collapse` above already sets suggestions back to [].
  useEffect(() => {
    onResultsChange?.(suggestions);
  }, [suggestions, onResultsChange]);

  return (
    <View style={styles.anchor}>
      <View style={styles.placeholder} pointerEvents="none" />
      <View style={styles.overlay}>
        <Animated.View style={[styles.bar, { width }]}>
          <Pressable onPress={() => !expanded && setExpandedAnimated(true)} hitSlop={8} style={styles.iconButton}>
            <MagnifyingGlass size={20} weight="bold" color={expanded ? colors.ink300 : colors.ink900} />
          </Pressable>
          <TextInput
            ref={inputRef}
            style={styles.input}
            placeholder="Search map"
            placeholderTextColor={colors.ink300}
            value={query}
            onChangeText={setQuery}
            editable={expanded}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searching && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
          {expanded && (
            <Pressable onPress={collapse} hitSlop={8} style={styles.closeButton}>
              <X size={16} weight="bold" color={colors.ink300} />
            </Pressable>
          )}
        </Animated.View>
        {expanded && error && <Text style={styles.error}>{error}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // position: "relative" matters here, not just for its own screen
  // placement - it's what lets `overlay` below anchor to this exact
  // box's bottom-left corner.
  anchor: {
    position: "relative",
  },
  // Reserves the 44x44 slot in fabColumn's normal flow at all times -
  // invisible, never interactive, exists purely so the sibling "+"
  // button's position is unaffected by anything below.
  placeholder: {
    width: COLLAPSED_SIZE,
    height: COLLAPSED_SIZE,
  },
  overlay: {
    position: "absolute",
    left: 0,
    bottom: 0,
  },
  // Same shape as the home page's hero search box (pill, same family of
  // padding) but with no shadow, and a fixed height instead of one
  // implied by padding - that's what keeps it exactly as tall as the
  // collapsed circle throughout the grow/shrink animation, not just at
  // its two endpoints.
  bar: {
    height: COLLAPSED_SIZE,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.pill,
    overflow: "hidden",
  },
  iconButton: {
    width: COLLAPSED_SIZE,
    height: COLLAPSED_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  closeButton: {
    paddingHorizontal: spacing.lg,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
    marginTop: spacing.xs,
  },
});
