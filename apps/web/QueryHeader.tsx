import { useCallback, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Plus } from "phosphor-react-native";
import type { Community, PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import CreateCommunityModal from "./CreateCommunityModal";
import Wordmark from "./Wordmark";
import {
  buildCommunityNameRegex,
  communityEndingAt,
  computeGhostCompletion,
  hasConnector,
  removeNameFromQuery,
  splitIntoOverlaySegments,
  type QueryCommunity,
} from "./queryHighlight";
import { colors, fonts, radius, spacing } from "./theme";

export interface QueryHeaderCommunity extends QueryCommunity {
  id: string;
}

export interface QueryHeaderProps {
  // Fully controlled, like a TextInput - this component owns no
  // resolved-community state of its own, only the raw text. Highlighting,
  // click-to-navigate, and jump-delete are all derived from `query` +
  // `communities` (same technique as the home page's search box).
  query: string;
  onQueryChange: (text: string) => void;
  // Fires on Enter, and immediately after a jump-delete (that's a
  // complete, decisive action, unlike an in-progress keystroke) - the
  // caller decides what resolving to a new query should do (search.tsx:
  // just keep searching; [slug].tsx: navigate to /search or home).
  onSubmit: (text: string) => void;
  communities: QueryHeaderCommunity[];
  user: PublicUser | null;
  onAuthChange: (user: PublicUser | null) => void;
  loading?: boolean;
  error?: string | null;
  // Shown only when nothing else (not even the create-prompt below)
  // applies - e.g. a multi-term query that resolved to nothing.
  emptyText?: string;
}

// The single header shared by the community page (query = just that
// community's name) and the search page (query = the full combined
// string) - same row as the "oft.io" wordmark, not stacked below it.
// Editing the text is also how either page turns into the other: the
// caller's onSubmit decides whether that means "stay here" (search.tsx)
// or "navigate" ([slug].tsx, when the text no longer names just the
// current community).
export default function QueryHeader({
  query,
  onQueryChange,
  onSubmit,
  communities,
  user,
  onAuthChange,
  loading,
  error,
  emptyText,
}: QueryHeaderProps) {
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [createVisible, setCreateVisible] = useState(false);
  const [createInitialName, setCreateInitialName] = useState("");

  const communityNameRegex = buildCommunityNameRegex(communities);
  const overlaySegments = splitIntoOverlaySegments(query, communityNameRegex);
  const matchedCount = overlaySegments.filter((s) => s.matched).length;
  const ghostCompletion = computeGhostCompletion(query, communities);

  // Same scope as the home page's prompt: only a single bare term with
  // zero matches - exact OR fuzzy (so it doesn't fire while still
  // mid-typing a prefix of a real name) - a multi-term query is ambiguous
  // about what the new community's name would even be.
  const trimmedQuery = query.trim().toLowerCase();
  const hasFuzzyMatch = communities.some((c) => {
    const name = c.name.toLowerCase();
    return name.includes(trimmedQuery) || trimmedQuery.includes(name);
  });
  const showCreatePrompt = communities.length > 0 && trimmedQuery.length > 0 && !hasFuzzyMatch && !hasConnector(query);

  const openCreate = useCallback((initialName: string) => {
    setCreateInitialName(initialName);
    setCreateVisible(true);
  }, []);

  const handleCreated = useCallback((created: Community) => {
    setCreateVisible(false);
    router.push(`/${created.slug}`);
  }, []);

  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <Pressable onPress={() => router.push("/")} hitSlop={8}>
          <Wordmark size={26} />
        </Pressable>
        {query.trim().length > 0 && <Text style={styles.chevron}> {"›"} </Text>}

        <View style={styles.queryStack}>
          <TextInput
            style={styles.queryInput}
            value={query}
            onChangeText={onQueryChange}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            onSubmitEditing={() => onSubmit(query)}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === "Tab" && ghostCompletion) {
                e.preventDefault();
                onQueryChange(ghostCompletion.completed);
                return;
              }
              // "Jump delete": backspace with the cursor right after a
              // complete, recognized community name removes the whole
              // name instead of just its last character.
              if (e.nativeEvent.key === "Backspace" && selection.start === selection.end) {
                const ending = communityEndingAt(query, selection.start, communities);
                if (ending) {
                  e.preventDefault();
                  const next = removeNameFromQuery(query, ending.name);
                  onQueryChange(next);
                  onSubmit(next);
                }
              }
            }}
            placeholder="Search communities..."
            placeholderTextColor={colors.ink300}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
          />
          {/* A visual replica of the input's own text, drawn on top of it -
              same technique as the home page: the real TextInput's text
              stays fully transparent (but still focusable/typeable), and
              this draws every visible character, coloring only recognized
              community names. */}
          <Text style={styles.overlayText} numberOfLines={1} pointerEvents="none">
            {overlaySegments.map((seg, i) =>
              seg.matched ? (
                // The sole community in the box is the one you're already
                // viewing - styled identically, but not a link to itself
                // (no onPress, so a click just places the cursor like any
                // other text instead of navigating nowhere).
                matchedCount === 1 ? (
                  <Text key={i} style={[styles.overlayMatched, styles.overlayMatchedCurrent]}>
                    {seg.text}
                  </Text>
                ) : (
                  <Text
                    key={i}
                    style={[styles.overlayMatched, styles.overlayMatchedLink]}
                    pointerEvents="auto"
                    onPress={() => {
                      const match = communities.find((c) => c.name.toLowerCase() === seg.text.toLowerCase());
                      if (match) router.push(`/${match.slug}`);
                    }}
                  >
                    {seg.text}
                  </Text>
                )
              ) : (
                <Text key={i} style={styles.overlayPlain}>
                  {seg.text}
                </Text>
              ),
            )}
            {ghostCompletion && <Text style={styles.overlayGhost}>{ghostCompletion.remainder}</Text>}
          </Text>
        </View>

        {loading && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
        <Pressable onPress={() => openCreate("")} hitSlop={8} style={styles.createButton}>
          <Plus size={14} weight="bold" color={colors.surfaceCard} />
        </Pressable>
        <AuthButton user={user} onAuthChange={onAuthChange} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {showCreatePrompt ? (
        <Pressable onPress={() => openCreate(query.trim())} hitSlop={8} style={styles.createPromptRow}>
          <Plus size={13} weight="bold" color={colors.brandTerracottaDeep} />
          <Text style={styles.createPromptText}>Create "{query.trim()}" as a new community</Text>
        </Pressable>
      ) : (
        !loading && emptyText && <Text style={styles.empty}>{emptyText}</Text>
      )}
      <CreateCommunityModal
        visible={createVisible}
        initialName={createInitialName}
        user={user}
        onClose={() => setCreateVisible(false)}
        onCreated={handleCreated}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  chevron: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.ink600,
  },
  queryStack: {
    flex: 1,
    position: "relative",
    justifyContent: "center",
  },
  // Text fully transparent - the overlay below draws every visible
  // character instead, so a recognized community name can be colored
  // without the rest of the text changing.
  queryInput: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: "transparent",
    outlineWidth: 0,
    ...Platform.select({ web: { caretColor: colors.ink900 }, default: {} }),
  },
  overlayText: {
    position: "absolute",
    left: 0,
    right: 0,
    fontFamily: fonts.body,
    fontSize: 16,
  },
  overlayPlain: {
    color: colors.ink900,
  },
  // Bold via a text-stroke (not a font-weight swap), so it doesn't reflow
  // the line - same as the home page's matched-name treatment.
  overlayMatched: {
    color: colors.brandTerracottaDeep,
    ...Platform.select({ web: { WebkitTextStroke: `0.6px ${colors.brandTerracottaDeep}` }, default: {} }),
  },
  // Same look either way - only the hover affordance differs, since one
  // is a link to another page and the other is just the text you're
  // currently editing.
  overlayMatchedLink: {
    ...Platform.select({ web: { cursor: "pointer" }, default: {} }),
  },
  overlayMatchedCurrent: {
    ...Platform.select({ web: { cursor: "text" }, default: {} }),
  },
  overlayGhost: {
    color: colors.ink300,
  },
  createButton: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTerracotta,
    alignItems: "center",
    justifyContent: "center",
  },
  createPromptRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  createPromptText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracottaDeep,
  },
  empty: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    marginTop: spacing.xs,
  },
});
