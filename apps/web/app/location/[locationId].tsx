import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../../trpc";
import { fetchPlaceDetails } from "../../places";
import ReportModal from "../../ReportModal";
import { colors, fonts, radius, spacing, tracking } from "../../theme";

type LocationDetail = Awaited<ReturnType<typeof trpc.location.detail.query>>;
type LocationDetailListing = LocationDetail["listings"][number];

// A dedicated, standalone page for one Location (keyed on its own internal
// id, not Google's placeId - same identity location.update already uses),
// reachable directly at /location/<id> rather than only as a map-anchored
// sidebar (ListingDetail.tsx) - e.g. the destination for this Location's
// own shareable link, or ListingDetail's new "View full details" link. No
// map, no voting/commenting - just the place itself and its per-community
// breakdown.
export default function LocationScreen() {
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const [detail, setDetail] = useState<LocationDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [reportVisible, setReportVisible] = useState(false);

  // Header edit (shared name/address, via location.update) - follows
  // ListingDetail.tsx's own editing-state pattern exactly.
  const [editingHeader, setEditingHeader] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingHeader, setSavingHeader] = useState(false);

  // Per-Listing description edit (via listing.updateDescription) - a
  // viewer owning more than one Listing for this Location (submitted the
  // same place to multiple communities) edits each one separately, so this
  // tracks which single listing's row is currently in edit mode rather
  // than one shared field.
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [savingListingId, setSavingListingId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  useEffect(() => {
    if (!locationId) return;
    setNotFound(false);
    trpc.location.detail
      .query({ locationId })
      .then(setDetail)
      .catch(() => setNotFound(true));
  }, [locationId]);

  const placeId = detail?.placeId ?? null;
  useEffect(() => {
    setPhotoUrls([]);
    if (!placeId) return;
    let stale = false;
    fetchPlaceDetails(placeId)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrls(details.photoUrls);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [placeId]);

  if (notFound) {
    return (
      <View style={styles.centered}>
        <Text style={styles.notFoundText}>No location found.</Text>
        <Pressable onPress={() => router.replace("/")}>
          <Text style={styles.link}>Back home</Text>
        </Pressable>
      </View>
    );
  }

  if (!detail) return null;

  const isOwner = detail.listings.some((l) => l.createdById === user?.id);

  const startEditHeader = () => {
    setEditName(detail.name);
    setEditAddress(detail.address ?? "");
    setEditingHeader(true);
  };

  const saveHeader = () => {
    const trimmedName = editName.trim();
    if (!trimmedName) return;
    setSavingHeader(true);
    setError(null);
    trpc.location.update
      .mutate({ locationId: detail.id, name: trimmedName, address: editAddress.trim() || null })
      .then((updated) => {
        setDetail((d) => (d ? { ...d, name: updated.name, address: updated.address } : d));
        setEditingHeader(false);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSavingHeader(false));
  };

  const startEditListing = (listing: LocationDetailListing) => {
    setEditingListingId(listing.id);
    setEditDescription(listing.description ?? "");
  };

  const saveListingDescription = (listingId: string) => {
    setSavingListingId(listingId);
    setError(null);
    trpc.listing.updateDescription
      .mutate({ listingId, description: editDescription.trim() || null })
      .then((updated) => {
        setDetail((d) =>
          d
            ? { ...d, listings: d.listings.map((l) => (l.id === listingId ? { ...l, description: updated.description } : l)) }
            : d,
        );
        setEditingListingId(null);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSavingListingId(null));
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          {editingHeader ? (
            <TextInput style={styles.editTitleInput} value={editName} onChangeText={setEditName} placeholder="Name" placeholderTextColor={colors.ink300} />
          ) : (
            <Text style={styles.title}>{detail.name}</Text>
          )}
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={styles.link}>Close</Text>
          </Pressable>
        </View>
        {editingHeader ? (
          <TextInput
            style={[styles.editInput, styles.editInputSpacing]}
            value={editAddress}
            onChangeText={setEditAddress}
            placeholder="Address (optional)"
            placeholderTextColor={colors.ink300}
          />
        ) : (
          detail.address && <Text style={styles.address}>{detail.address}</Text>
        )}

        {isOwner &&
          (editingHeader ? (
            <View style={styles.editActionsRow}>
              <Pressable onPress={() => setEditingHeader(false)}>
                <Text style={styles.link}>Cancel</Text>
              </Pressable>
              <Pressable onPress={saveHeader} disabled={savingHeader || !editName.trim()}>
                <Text style={styles.link}>{savingHeader ? "Saving..." : "Save"}</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.editActionsRow}>
              <Pressable onPress={startEditHeader}>
                <Text style={styles.link}>Edit</Text>
              </Pressable>
            </View>
          ))}

        {photoUrls.length === 1 && <Image source={{ uri: photoUrls[0] }} style={styles.photo} />}
        {photoUrls.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll} contentContainerStyle={styles.photoScrollContent}>
            {photoUrls.map((uri, index) => (
              <Image key={index} source={{ uri }} style={styles.photoScrollImage} />
            ))}
          </ScrollView>
        )}

        <Pressable onPress={() => setReportVisible(true)} style={styles.reportRow}>
          <Text style={styles.deleteLink}>Report</Text>
        </Pressable>

        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.sectionHeading}>Communities</Text>
        {detail.listings.length === 0 && <Text style={styles.meta}>Not listed in any community yet.</Text>}
        {detail.listings.map((listing) => {
          const isOwnListing = listing.createdById === user?.id;
          const isEditingThis = editingListingId === listing.id;
          return (
            <View key={listing.id} style={styles.communityRow}>
              <View style={styles.communityRowHeader}>
                <Pressable onPress={() => router.push(`/${listing.communitySlug}`)}>
                  <Text style={styles.communityName}>{listing.communityName}</Text>
                </Pressable>
                <Text style={styles.score}>{listing.score}</Text>
              </View>
              {isEditingThis ? (
                <>
                  <TextInput
                    style={[styles.editInput, styles.editInputSpacing, styles.descriptionInput]}
                    value={editDescription}
                    onChangeText={setEditDescription}
                    placeholder="Description for this community (optional)"
                    placeholderTextColor={colors.ink300}
                    multiline
                  />
                  <View style={styles.editActionsRow}>
                    <Pressable onPress={() => setEditingListingId(null)}>
                      <Text style={styles.link}>Cancel</Text>
                    </Pressable>
                    <Pressable onPress={() => saveListingDescription(listing.id)} disabled={savingListingId === listing.id}>
                      <Text style={styles.link}>{savingListingId === listing.id ? "Saving..." : "Save"}</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  {listing.description && <Text style={styles.description}>{listing.description}</Text>}
                  {isOwnListing && (
                    <Pressable onPress={() => startEditListing(listing)}>
                      <Text style={styles.link}>Edit description</Text>
                    </Pressable>
                  )}
                </>
              )}
            </View>
          );
        })}
      </ScrollView>

      <ReportModal visible={reportVisible} onClose={() => setReportVisible(false)} targetType="LOCATION" targetId={detail.id} user={user} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  content: {
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
    padding: spacing.xl,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  notFoundText: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink900,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 28,
    color: colors.ink900,
    flexShrink: 1,
  },
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  editTitleInput: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 24,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
    flexShrink: 1,
  },
  editInput: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
  },
  editInputSpacing: {
    marginTop: spacing.xs,
  },
  descriptionInput: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  editActionsRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  link: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    fontSize: 13,
  },
  deleteLink: {
    fontFamily: fonts.bodySemibold,
    color: colors.voteDown,
    fontSize: 13,
  },
  photo: {
    width: "100%",
    height: 280,
    borderRadius: radius.card,
    marginTop: spacing.md,
  },
  photoScroll: {
    marginTop: spacing.md,
  },
  photoScrollContent: {
    gap: spacing.sm,
  },
  photoScrollImage: {
    width: 400,
    height: 280,
    borderRadius: radius.card,
  },
  reportRow: {
    marginTop: spacing.md,
    alignSelf: "flex-start",
  },
  sectionHeading: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    letterSpacing: tracking.caption,
    color: colors.ink600,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    textTransform: "uppercase",
  },
  communityRow: {
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  communityRowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  communityName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.brandTerracottaDeep,
  },
  score: {
    fontFamily: fonts.bodySemibold,
    color: colors.ink900,
  },
  description: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    marginTop: spacing.sm,
  },
});
