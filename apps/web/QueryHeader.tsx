import { useCallback, useMemo, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { List, Plus } from "phosphor-react-native";
import type { Community, PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import CreateCommunityModal from "./CreateCommunityModal";
import CreateMenu from "./CreateMenu";
import LoginPrompt from "./LoginPrompt";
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
import { colors, fonts, spacing } from "./theme";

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
  // Opens LoginPrompt from this header's own "Log in" link, and threaded
  // through to the nested CreateMenu's "+" below.
  onAuthChange: (user: PublicUser | null) => void;
  // Opens NavSidebar - owned by the page, not this component, since the
  // sidebar's other content (moderator tools, recents) depends on
  // page-specific state this header doesn't have.
  onToggleSidebar: () => void;
  loading?: boolean;
  error?: string | null;
  // Shown only when nothing else (not even the create-prompt below)
  // applies - e.g. a multi-term query that resolved to nothing.
  emptyText?: string;
  // Passed straight through to the "+" menu's "Add a location" flow.
  center: { lat: number; lng: number };
  onLocationAdded: () => void;
  // Only wired up on a page where no other "+" already owns picking a
  // spot on the map (search.tsx) - omitted on [slug].tsx, whose FAB owns
  // it instead, so a map pick there doesn't pop open two modals at once.
  pickedCoords?: { lat: number; lng: number; placeId?: string } | null;
  onRequestPickOnMap?: () => void;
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
  onToggleSidebar,
  loading,
  error,
  emptyText,
  center,
  onLocationAdded,
  pickedCoords,
  onRequestPickOnMap,
}: QueryHeaderProps) {
  const [selection, setSelection] = useState({ start: 0, end: 0 });
  const [createVisible, setCreateVisible] = useState(false);
  const [createInitialName, setCreateInitialName] = useState("");
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  const communityNameRegex = buildCommunityNameRegex(communities);
  const overlaySegments = splitIntoOverlaySegments(query, communityNameRegex);
  const matchedCount = overlaySegments.filter((s) => s.matched).length;
  const ghostCompletion = computeGhostCompletion(query, communities);

  // The communities actually named in the box right now - naturally just
  // the one on a community page (query = its name) and every one shown on
  // a search page (query = the combined string) - what "Add a location"
  // defaults its selection to.
  const currentCommunityIds = useMemo(
    () =>
      communities
        .filter((c) => overlaySegments.some((seg) => seg.matched && seg.text.toLowerCase() === c.name.toLowerCase()))
        .map((c) => c.id),
    [communities, overlaySegments],
  );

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
        {/* alignItems: "baseline" here, not on the outer row - that's
            what actually aligns differently-sized/fonted text onto one
            shared baseline (letting the browser use each font's real
            metrics instead of a hand-tuned offset that only happens to
            work for one particular community name), but it would also
            pull the icon buttons in the outer row down to their own
            bottom edge, since a plain View has no text baseline of its
            own to align by. */}
        <Pressable onPress={onToggleSidebar} hitSlop={8} style={styles.hamburger}>
          <List size={20} weight="bold" color={colors.ink900} />
        </Pressable>
        <View style={styles.textGroup}>
          <Pressable onPress={() => router.push("/")} hitSlop={8}>
            <Wordmark size={26} />
          </Pressable>
          <Text style={styles.chevron}> {"›"} </Text>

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
              placeholder="Search..."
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
        </View>

        {loading && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
        {!user && (
          <View style={styles.loginAnchor}>
            <Pressable onPress={() => setLoginPromptVisible(true)} hitSlop={8}>
              <Text style={styles.loginLink}>Log in</Text>
            </Pressable>
            <LoginPrompt
              visible={loginPromptVisible}
              onClose={() => setLoginPromptVisible(false)}
              onAuthChange={onAuthChange}
              align="right"
            />
          </View>
        )}
        <CreateMenu
          communities={communities}
          defaultCommunityIds={currentCommunityIds}
          center={center}
          user={user}
          onAuthChange={onAuthChange}
          onCommunityCreated={(c) => router.push(`/${c.slug}`)}
          onLocationAdded={onLocationAdded}
          pickedCoords={pickedCoords}
          onRequestPickOnMap={onRequestPickOnMap}
          size="small"
          menuPlacement="below"
        />
        {user && <AuthButton user={user} onAuthChange={onAuthChange} />}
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
    paddingBottom: spacing.lg,
    backgroundColor: `${colors.surfaceCard}F5`,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  // Plain icon press, not a filled button - a peer of the wordmark it
  // sits beside, not an action like CreateMenu's "+".
  hamburger: {
    padding: 2,
    // Optical correction, same idea as `chevron`'s translateY below: this
    // icon is a sibling of `textGroup` in the outer `row`, which centers
    // it (a plain View has no text baseline to align by), but the
    // wordmark/chevron/query text next to it sit on `textGroup`'s
    // baseline alignment instead - which lands a bit lower than dead
    // center. Nudge the icon down to match rather than restructuring the
    // row's alignment model.
    transform: [{ translateY: 2 }],
  },
  // Fraunces (the wordmark's display font) and Figtree (everything else
  // here) don't share a baseline at any shared line-height - their
  // ascent/descent ratios just differ. alignItems: "baseline" on this
  // inner group (not the outer row - see its own comment above) lets the
  // browser align them using each font's real metrics, which is correct
  // regardless of which community name is actually showing; a hand-tuned
  // pixel offset (the previous approach here) only ever matched the one
  // string of text it was measured against.
  textGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.sm,
  },
  // A further 1px nudge on top of the baseline alignment above - true
  // baseline match still read as sitting a touch low next to the
  // wordmark's heavier display weight, which is an optical/perceptual
  // correction baseline math alone doesn't account for.
  chevron: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    lineHeight: 16,
    color: colors.ink600,
    transform: [{ translateY: -1 }],
  },
  queryStack: {
    flex: 1,
    position: "relative",
    justifyContent: "center",
    transform: [{ translateY: -1 }],
  },
  // Text fully transparent - the overlay below draws every visible
  // character instead, so a recognized community name can be colored
  // without the rest of the text changing.
  // lineHeight is intentionally larger than fontSize (1.25x, the low end
  // of the usual 1.2-1.4x range) - at lineHeight === fontSize there's no
  // room below the baseline for descenders ("g", "y", "p", "j", "q"),
  // which were getting clipped. Must stay equal to overlayText's
  // lineHeight below so the overlay keeps lining up over the real
  // (invisible) characters as you type.
  queryInput: {
    fontFamily: fonts.body,
    fontSize: 16,
    lineHeight: 20,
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
    lineHeight: 20,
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
  // A peer of CreateMenu's "+" in the same row - plain text rather than a
  // filled button, same weight as the row's other secondary affordances.
  loginLink: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracottaDeep,
  },
  loginAnchor: {
    position: "relative",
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
