import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { MapTrifold, Rows, X } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import MapView from "./Map";
import type { MapListing } from "./Map.types";
import { colors, fonts, radius, spacing, tracking } from "./theme";

// Same clearance as ListingDetail.tsx's docked sidebar - clears the
// floating QueryHeader plus a bit of breathing room.
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 420;

export interface ModeratePanelProps {
  communityId: string;
  communityName: string;
  visible: boolean;
  onClose: () => void;
  // The header's QueryHeader/page title both derive from the community's
  // name, so a successful rename needs to propagate back up rather than
  // only updating this panel's own copy.
  onRenamed: (newName: string) => void;
  // A removal here also needs to drop that marker from the page's own
  // background map, which this panel doesn't own - it only refetches its
  // own review data.
  onContentChanged: () => void;
  user: PublicUser | null;
}

type Review = Awaited<ReturnType<typeof trpc.moderation.review.query>>;

type Tab = "locations" | "comments";
type LocationsView = "list" | "map";

// Moderator-only review panel (GLOSSARY.md, Moderator - "after-the-fact":
// there's no approval queue, this is just every Listing/Comment in the
// Community, newest first, with a Remove action on each - plus renaming
// the Community itself, which is also a Moderator-only action. Docked the
// same way as ListingDetail.tsx (full-height, right edge, behind the
// floating header) rather than a centered modal, since the content here
// (two lists, a rename field, a map) needs real room - closes
// ListingDetail if that's open (see [slug].tsx) so the two docked panels
// never fight for the same edge.
export default function ModeratePanel({
  communityId,
  communityName,
  visible,
  onClose,
  onRenamed,
  onContentChanged,
  user,
}: ModeratePanelProps) {
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState(communityName);
  const [savingName, setSavingName] = useState(false);

  const [tab, setTab] = useState<Tab>("locations");
  const [locationsView, setLocationsView] = useState<LocationsView>("list");
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setLoading(true);
    trpc.moderation.review
      .query({ communityId })
      .then(setReview)
      .catch((err) => setError(String(err)))
      .finally(() => setLoading(false));
  }, [communityId]);

  // Re-seed the name field and refetch every time this opens - the same
  // instance gets reused across community pages (one per [slug].tsx
  // mount, but the community itself can change via navigation).
  useEffect(() => {
    if (!visible) return;
    setName(communityName);
    setError(null);
    setSelectedListingId(null);
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, communityId]);

  if (!visible) return null;

  const saveName = () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === communityName) return;
    setSavingName(true);
    setError(null);
    trpc.community.update
      .mutate({ communityId, name: trimmed })
      .then((updated) => onRenamed(updated.name))
      .catch((err) => setError(String(err)))
      .finally(() => setSavingName(false));
  };

  const removeListing = (listingId: string) => {
    trpc.listing.remove
      .mutate({ listingId })
      .then(() => {
        setSelectedListingId((id) => (id === listingId ? null : id));
        refresh();
        onContentChanged();
      })
      .catch((err) => setError(String(err)));
  };

  const removeComment = (commentId: string) => {
    trpc.comment.remove
      .mutate({ commentId })
      .then(() => {
        refresh();
        onContentChanged();
      })
      .catch((err) => setError(String(err)));
  };

  const mapListings: MapListing[] = (review?.listings ?? []).map((l) => ({
    id: l.id,
    name: l.location.name,
    lat: l.location.lat,
    lng: l.location.lng,
    score: l.score,
  }));

  const mapCenter =
    mapListings.length > 0
      ? {
          lat: mapListings.reduce((sum, l) => sum + l.lat, 0) / mapListings.length,
          lng: mapListings.reduce((sum, l) => sum + l.lng, 0) / mapListings.length,
        }
      : { lat: 45.5152, lng: -122.6784 };

  const selectedListing = review?.listings.find((l) => l.id === selectedListingId) ?? null;

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Moderate {communityName}</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>

      {!user ? (
        <Text style={styles.meta}>Log in to moderate this community.</Text>
      ) : (
        <>
          <View style={styles.renameRow}>
            <TextInput style={styles.renameInput} value={name} onChangeText={setName} onSubmitEditing={saveName} />
            <Pressable
              style={[styles.saveButton, (name.trim() === communityName || !name.trim()) && styles.saveButtonDisabled]}
              onPress={saveName}
              disabled={savingName || name.trim() === communityName || !name.trim()}
            >
              {savingName ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.saveButtonText}>Save</Text>}
            </Pressable>
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          <View style={styles.tabRow}>
            <Pressable style={[styles.tab, tab === "locations" && styles.tabActive]} onPress={() => setTab("locations")}>
              <Text style={[styles.tabText, tab === "locations" && styles.tabTextActive]}>
                Locations{review ? ` (${review.listings.length})` : ""}
              </Text>
            </Pressable>
            <Pressable style={[styles.tab, tab === "comments" && styles.tabActive]} onPress={() => setTab("comments")}>
              <Text style={[styles.tabText, tab === "comments" && styles.tabTextActive]}>
                Comments{review ? ` (${review.comments.length})` : ""}
              </Text>
            </Pressable>
          </View>

          {tab === "locations" && (
            <View style={styles.viewToggleRow}>
              <Pressable
                style={[styles.viewToggle, locationsView === "list" && styles.viewToggleActive]}
                onPress={() => setLocationsView("list")}
              >
                <Rows size={13} weight="bold" color={locationsView === "list" ? colors.brandTerracottaDeep : colors.ink600} />
                <Text style={[styles.viewToggleText, locationsView === "list" && styles.viewToggleTextActive]}>List</Text>
              </Pressable>
              <Pressable
                style={[styles.viewToggle, locationsView === "map" && styles.viewToggleActive]}
                onPress={() => setLocationsView("map")}
              >
                <MapTrifold size={13} weight="bold" color={locationsView === "map" ? colors.brandTerracottaDeep : colors.ink600} />
                <Text style={[styles.viewToggleText, locationsView === "map" && styles.viewToggleTextActive]}>Map</Text>
              </Pressable>
            </View>
          )}

          {loading ? (
            <ActivityIndicator color={colors.brandTerracotta} style={styles.loading} />
          ) : tab === "locations" ? (
            locationsView === "list" ? (
              <ScrollView style={styles.list}>
                {(review?.listings.length ?? 0) === 0 && <Text style={styles.meta}>No locations yet.</Text>}
                {review?.listings.map((l) => (
                  <View key={l.id} style={styles.row}>
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowTitle}>{l.location.name}</Text>
                      {l.location.address && (
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {l.location.address}
                        </Text>
                      )}
                      <Text style={styles.rowMeta}>
                        Score {l.score} · added by {l.createdBy.displayName}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeListing(l.id)} hitSlop={8}>
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            ) : (
              <View style={styles.mapWrap}>
                <MapView listings={mapListings} initialRegion={mapCenter} onMarkerPress={(l) => setSelectedListingId(l.id)} />
                {selectedListing && (
                  <View style={styles.mapCard}>
                    <View style={styles.rowInfo}>
                      <Text style={styles.rowTitle}>{selectedListing.location.name}</Text>
                      {selectedListing.location.address && (
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          {selectedListing.location.address}
                        </Text>
                      )}
                      <Text style={styles.rowMeta}>
                        Score {selectedListing.score} · added by {selectedListing.createdBy.displayName}
                      </Text>
                    </View>
                    <Pressable onPress={() => removeListing(selectedListing.id)} hitSlop={8}>
                      <Text style={styles.removeText}>Remove</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )
          ) : (
            <ScrollView style={styles.list}>
              {(review?.comments.length ?? 0) === 0 && <Text style={styles.meta}>No comments yet.</Text>}
              {review?.comments.map((c) => (
                <View key={c.id} style={styles.row}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle} numberOfLines={2}>
                      {c.body}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {c.user.displayName} on {c.listing.location.name}
                    </Text>
                  </View>
                  <Pressable onPress={() => removeComment(c.id)} hitSlop={8}>
                    <Text style={styles.removeText}>Remove</Text>
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: SIDEBAR_WIDTH,
    maxWidth: "100%",
    backgroundColor: colors.surfaceCard,
    borderLeftWidth: 1,
    borderLeftColor: colors.surfaceBorder,
    paddingTop: HEADER_CLEARANCE,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: -4, height: 0 },
    elevation: 6,
    gap: spacing.sm + 2,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 20,
    color: colors.ink900,
    flexShrink: 1,
  },
  renameRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  renameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
    outlineWidth: 0,
  },
  saveButton: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.4,
  },
  saveButtonText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 14,
  },
  tabRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  tab: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    marginBottom: -1,
  },
  tabActive: {
    borderBottomColor: colors.brandTerracotta,
  },
  tabText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink600,
  },
  tabTextActive: {
    color: colors.brandTerracottaDeep,
  },
  viewToggleRow: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  viewToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
  },
  viewToggleActive: {
    borderColor: colors.brandTerracotta,
    backgroundColor: `${colors.brandTerracotta}1A`,
  },
  viewToggleText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: colors.ink600,
  },
  viewToggleTextActive: {
    color: colors.brandTerracottaDeep,
  },
  loading: {
    marginTop: spacing.lg,
  },
  list: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  rowSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  rowMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.ink300,
  },
  removeText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: colors.voteDown,
  },
  mapWrap: {
    flex: 1,
    borderRadius: radius.card,
    overflow: "hidden",
    position: "relative",
  },
  mapCard: {
    position: "absolute",
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.input,
    padding: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 13,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
});
