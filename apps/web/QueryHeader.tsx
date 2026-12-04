import { useCallback, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, Plus } from "phosphor-react-native";
import type { Community, PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import CreateCommunityModal from "./CreateCommunityModal";
import Wordmark from "./Wordmark";
import { colors, fonts, radius, spacing } from "./theme";

export interface QueryHeaderSegment {
  name: string;
  slug: string;
  // The literal word before this pill ("with"/"and"/"or"), or null for the
  // first pill.
  connector: string | null;
}

export interface QueryHeaderCommunity {
  id: string;
  name: string;
  slug: string;
}

export interface QueryHeaderProps {
  segments: QueryHeaderSegment[];
  communities: QueryHeaderCommunity[];
  onRemove: (index: number) => void;
  onPillPress: (slug: string) => void;
  onAdd: (name: string) => void;
  user: PublicUser | null;
  onAuthChange: (user: PublicUser | null) => void;
  loading?: boolean;
  error?: string | null;
  emptyText?: string;
  // The raw, single-term query that resolved to nothing (search.tsx
  // only) - lets the empty state offer to create it instead of just
  // reporting the failure.
  unresolvedQuery?: string;
}

const COLLAPSE_THRESHOLD = 2;

// The single header shared by the community page (one pill) and the
// search page (N pills, connectors) - same row as the "oft.io" wordmark,
// not stacked below it. It's also how either page turns into the other:
// adding a pill here is what takes a single community page into a
// /search intersection, and removing pills back down to one is what
// brings /search back to a plain community page (that redirect lives on
// the search screen, since this component doesn't know about routing).
export default function QueryHeader({
  segments,
  communities,
  onRemove,
  onPillPress,
  onAdd,
  user,
  onAuthChange,
  loading,
  error,
  emptyText,
  unresolvedQuery,
}: QueryHeaderProps) {
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  // One modal shared by all three entry points this component owns (the
  // global "+", the add-input's "Create ..." row, and the empty-state
  // CTA) - "action" is how onCreated should react, since the right thing
  // to do differs: extend the current pill list vs. just go look at the
  // brand-new community.
  const [createVisible, setCreateVisible] = useState(false);
  const [createInitialName, setCreateInitialName] = useState("");
  const [createAction, setCreateAction] = useState<"navigate" | "add">("navigate");

  const addQueryTrimmed = addQuery.trim();
  const suggestions = addQueryTrimmed
    ? communities
        .filter((c) => !segments.some((s) => s.slug === c.slug))
        .filter((c) => c.name.toLowerCase().includes(addQueryTrimmed.toLowerCase()))
        .slice(0, 5)
    : [];
  const noAddMatches = addQueryTrimmed.length > 0 && suggestions.length === 0;

  const openCreate = useCallback((initialName: string, action: "navigate" | "add") => {
    setCreateInitialName(initialName);
    setCreateAction(action);
    setCreateVisible(true);
  }, []);

  const handleCreated = useCallback(
    (created: Community) => {
      setCreateVisible(false);
      setAdding(false);
      setAddQuery("");
      if (createAction === "add") {
        onAdd(created.name);
      } else {
        router.push(`/${created.slug}`);
      }
    },
    [createAction, onAdd],
  );

  const commitAdd = useCallback(
    (name: string) => {
      onAdd(name);
      setAddQuery("");
      setAdding(false);
    },
    [onAdd],
  );

  const submitAdd = useCallback(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return;
    const exact = communities.find((c) => c.name.toLowerCase() === q);
    if (exact) {
      commitAdd(exact.name);
      return;
    }
    if (suggestions.length === 1) commitAdd(suggestions[0].name);
  }, [addQuery, communities, suggestions, commitAdd]);

  const visibleSegments = expanded ? segments : segments.slice(0, COLLAPSE_THRESHOLD);
  const hiddenCount = segments.length - visibleSegments.length;

  return (
    <View style={styles.header}>
      <View style={styles.row}>
        <Pressable onPress={() => router.push("/")} hitSlop={8}>
          <Wordmark size={26} />
        </Pressable>
        {segments.length > 0 && <Text style={styles.chevron}> {"›"} </Text>}

        {/* Same pill-box treatment as the home search bar: a magnifying
            glass icon, then plain text where each community name is
            colored/bold inline (not a filled chip) and a small "×"
            right after it removes that one, exactly like the overlay
            text rendering on the home page. */}
        <View style={styles.searchBar}>
          <MagnifyingGlass size={18} weight="bold" color={colors.ink300} />
          <View style={styles.searchBarContent}>
            <Text style={styles.queryText} numberOfLines={1}>
              {visibleSegments.map((segment, i) => (
                <Text key={segment.slug}>
                  {i > 0 && <Text style={styles.connectorText}>{(segment.connector ?? "with").toLowerCase()} </Text>}
                  <Text style={styles.matchedName} onPress={() => onPillPress(segment.slug)}>
                    {segment.name}
                  </Text>
                  <Text style={styles.removeX} onPress={() => onRemove(segments.indexOf(segment))}>
                    {" "}
                    ×
                  </Text>
                  {i < visibleSegments.length - 1 && <Text> </Text>}
                </Text>
              ))}
              {!expanded && hiddenCount > 0 && (
                <Text style={styles.moreIndicator} onPress={() => setExpanded(true)}>
                  {" "}
                  +{hiddenCount} more
                </Text>
              )}
            </Text>
            {loading && <ActivityIndicator style={styles.spinner} size="small" color={colors.brandTerracotta} />}
          </View>
          {adding ? (
            <View style={styles.addInputWrap}>
              <TextInput
                autoFocus
                style={styles.addInput}
                value={addQuery}
                onChangeText={setAddQuery}
                onSubmitEditing={submitAdd}
                onBlur={() => {
                  // Deferred: blurring (which a click on a suggestion row
                  // below also causes, since Pressable is focusable) would
                  // otherwise unmount this dropdown before that same
                  // click's own handler ever runs. The delay just needs to
                  // outlast that one click.
                  setTimeout(() => {
                    setAdding(false);
                    setAddQuery("");
                  }, 150);
                }}
                placeholder="Add a community..."
                placeholderTextColor={colors.ink300}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
              />
              {(suggestions.length > 0 || noAddMatches) && (
                <View style={styles.suggestions}>
                  {suggestions.map((c) => (
                    <Pressable key={c.id} style={styles.suggestionRow} onPress={() => commitAdd(c.name)}>
                      <Text style={styles.suggestionText}>{c.name}</Text>
                    </Pressable>
                  ))}
                  {noAddMatches && (
                    <Pressable
                      style={styles.suggestionRow}
                      onPress={() => openCreate(addQueryTrimmed, "add")}
                    >
                      <Plus size={12} weight="bold" color={colors.brandTerracottaDeep} />
                      <Text style={styles.createRowText}>Create "{addQueryTrimmed}"</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          ) : (
            <Pressable onPress={() => setAdding(true)} hitSlop={8} style={styles.addButton}>
              <Plus size={14} weight="bold" color={colors.ink600} />
            </Pressable>
          )}
          <Pressable onPress={() => openCreate("", "navigate")} hitSlop={8} style={styles.createButton}>
            <Plus size={14} weight="bold" color={colors.surfaceCard} />
          </Pressable>
        </View>

        <AuthButton user={user} onAuthChange={onAuthChange} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {!loading && segments.length === 0 && (
        <View style={styles.emptyRow}>
          {unresolvedQuery ? (
            <>
              <Text style={styles.empty}>No community called "{unresolvedQuery}" yet.</Text>
              <Pressable onPress={() => openCreate(unresolvedQuery, "navigate")} hitSlop={8}>
                <Text style={styles.createLink}>Create it</Text>
              </Pressable>
            </>
          ) : (
            emptyText && <Text style={styles.empty}>{emptyText}</Text>
          )}
        </View>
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
  // Exactly the home search bar's pill: same background/border/radius/
  // padding/shadow - the "inside" (icon + text) now matches too, instead
  // of a row of filled CommunityPill chips.
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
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
  searchBarContent: {
    flex: 1,
  },
  queryText: {
    fontFamily: fonts.body,
    fontSize: 17,
    color: colors.ink900,
  },
  connectorText: {
    color: colors.ink900,
  },
  // Same color/stroke treatment as the home page's overlay-matched
  // community names - bold via a text-stroke (not a font-weight swap),
  // so it doesn't reflow the line it's wrapped in.
  matchedName: {
    color: colors.brandTerracottaDeep,
    ...Platform.select({ web: { WebkitTextStroke: `0.6px ${colors.brandTerracottaDeep}` }, default: {} }),
  },
  removeX: {
    fontSize: 13,
    color: colors.ink300,
  },
  moreIndicator: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink600,
  },
  spinner: {
    marginLeft: spacing.sm,
  },
  addButton: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  addInputWrap: {
    position: "relative",
  },
  addInput: {
    minWidth: 140,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
    borderBottomWidth: 1,
    borderBottomColor: colors.ink300,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    outlineWidth: 0,
  },
  suggestions: {
    position: "absolute",
    top: "100%",
    left: 0,
    marginTop: spacing.xs,
    minWidth: 180,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card - 4,
    overflow: "hidden",
    shadowColor: colors.ink900,
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  suggestionText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink900,
  },
  createRowText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.brandTerracottaDeep,
  },
  // The global "create a community" entry point - filled, distinct from
  // the add-input's outlined "+" (adding an EXISTING community to this
  // list) so the two don't read as the same action.
  createButton: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTerracotta,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  createLink: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracottaDeep,
  },
  empty: {
    fontFamily: fonts.body,
    color: colors.ink600,
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    marginTop: spacing.xs,
  },
});
