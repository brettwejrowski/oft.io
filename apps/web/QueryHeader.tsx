import { Fragment, useCallback, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Plus } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import CommunityPill from "./CommunityPill";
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
}: QueryHeaderProps) {
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addQuery, setAddQuery] = useState("");

  const suggestions = addQuery.trim()
    ? communities
        .filter((c) => !segments.some((s) => s.slug === c.slug))
        .filter((c) => c.name.toLowerCase().includes(addQuery.trim().toLowerCase()))
        .slice(0, 5)
    : [];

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
        <View style={styles.breadcrumbRow}>
          <Pressable onPress={() => router.push("/")} hitSlop={8}>
            <Wordmark size={26} />
          </Pressable>
          {segments.length > 0 && <Text style={styles.chevron}> {"›"} </Text>}
          <View style={[styles.pillRow, expanded && styles.pillRowExpanded]}>
            {visibleSegments.map((segment, i) => (
              <Fragment key={segment.slug}>
                {i > 0 && <Text style={styles.connector}>{(segment.connector ?? "with").toLowerCase()}</Text>}
                <CommunityPill
                  name={segment.name}
                  onPress={() => onPillPress(segment.slug)}
                  onRemove={() => onRemove(segments.indexOf(segment))}
                />
              </Fragment>
            ))}
            {!expanded && hiddenCount > 0 && (
              <Pressable onPress={() => setExpanded(true)} hitSlop={8}>
                <Text style={styles.moreIndicator}>+{hiddenCount} more</Text>
              </Pressable>
            )}
            {loading && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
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
              {suggestions.length > 0 && (
                <View style={styles.suggestions}>
                  {suggestions.map((c) => (
                    <Pressable key={c.id} style={styles.suggestionRow} onPress={() => commitAdd(c.name)}>
                      <Text style={styles.suggestionText}>{c.name}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          ) : (
            <Pressable onPress={() => setAdding(true)} hitSlop={8} style={styles.addButton}>
              <Plus size={14} weight="bold" color={colors.ink600} />
            </Pressable>
          )}
        </View>
        <AuthButton user={user} onAuthChange={onAuthChange} />
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {!loading && segments.length === 0 && emptyText && <Text style={styles.empty}>{emptyText}</Text>}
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
    justifyContent: "space-between",
    alignItems: "center",
  },
  breadcrumbRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    gap: spacing.sm,
  },
  chevron: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.ink600,
  },
  pillRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    overflow: "hidden",
    alignItems: "center",
    gap: spacing.sm,
  },
  pillRowExpanded: {
    flexWrap: "wrap",
  },
  connector: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink600,
  },
  moreIndicator: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink600,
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
