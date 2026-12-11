import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ArrowSquareOut, CaretDown, CaretUp, ChatCircle } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "../../trpc";
import { fetchPlaceDetails } from "../../places";
import ReportModal from "../../ReportModal";
import LoginPrompt from "../../LoginPrompt";
import CommunityPill from "../../CommunityPill";
import type { AddLocationModalCommunity } from "../../AddLocationModal";
import { getRecentCommunityIds } from "../../recentHistory";
import { colors, fonts, radius, spacing, tracking } from "../../theme";

type LocationDetail = Awaited<ReturnType<typeof trpc.location.detail.query>>;
type LocationDetailListing = LocationDetail["listings"][number];
type Comments = Awaited<ReturnType<typeof trpc.comment.listByListing.query>>;
type AllCommunities = Awaited<ReturnType<typeof trpc.community.search.query>>;

// A dedicated, standalone page for one Location (keyed on its own internal
// id, not Google's placeId - same identity location.update already uses),
// reachable directly at /location/<id> - the tier-2 "fully expanded" view
// a tier-1 MapPreviewOverlay click-through promotes to (see Map.web.tsx/
// app/[slug].tsx/app/search.tsx), replacing the old docked-sidebar
// ListingDetail.tsx entirely. Voting and commenting are per-community (a
// per-Listing concept, GLOSSARY.md), so each row in the "Communities"
// breakdown below owns its own vote stepper and its own comment thread
// (CommunityListingRow) rather than one shared section at the top of the
// page.
export default function LocationScreen() {
  const { locationId } = useLocalSearchParams<{ locationId: string }>();
  const [detail, setDetail] = useState<LocationDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [googleMapsUri, setGoogleMapsUri] = useState<string | null>(null);
  const [reportVisible, setReportVisible] = useState(false);

  // Header edit (shared name/address, via location.update) - follows
  // ListingDetail.tsx's own editing-state pattern exactly.
  const [editingHeader, setEditingHeader] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingHeader, setSavingHeader] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // "+ Add to communities" (migrated from ListingDetail.tsx, see this
  // page's own doc comment) - header-level, not per-row, since it adds
  // this whole Location to a community it isn't in yet. Already-added
  // communities are just `detail.listings.map(l => l.communityId)` - no
  // separate location.communityIds fetch needed, unlike ListingDetail.tsx's
  // version (that component had no `detail` of its own to read it off of).
  const [allCommunities, setAllCommunities] = useState<AllCommunities>([]);
  const [addCommunitiesOpen, setAddCommunitiesOpen] = useState(false);
  const [communitiesLoginPromptVisible, setCommunitiesLoginPromptVisible] = useState(false);
  const [communitySearch, setCommunitySearch] = useState("");
  const [pendingAddIds, setPendingAddIds] = useState<string[]>([]);
  const [moderatedCommunityIds, setModeratedCommunityIds] = useState<string[]>([]);
  const [savingCommunities, setSavingCommunities] = useState(false);
  const [communitiesError, setCommunitiesError] = useState<string | null>(null);

  useEffect(() => {
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
    trpc.community.search.query({ query: "" }).then(setAllCommunities).catch(() => {});
  }, []);

  // Which communities the current user moderates - feeds the pill sort's
  // tier (b) below. Only fetchable while logged in (protectedProcedure);
  // logged out just means that tier is empty.
  useEffect(() => {
    if (!user) {
      setModeratedCommunityIds([]);
      return;
    }
    trpc.community.myModeratedIds
      .query()
      .then(setModeratedCommunityIds)
      .catch(() => setModeratedCommunityIds([]));
  }, [user]);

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
    setGoogleMapsUri(null);
    if (!placeId) return;
    let stale = false;
    fetchPlaceDetails(placeId)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrls(details.photoUrls);
        setGoogleMapsUri(details.googleMapsUri);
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

  const handleDescriptionSaved = (listingId: string, description: string | null) => {
    setDetail((d) => (d ? { ...d, listings: d.listings.map((l) => (l.id === listingId ? { ...l, description } : l)) } : d));
  };

  // Delete has no confirmation step (this codebase has no
  // destructive-confirmation pattern anywhere) - on success just drop the
  // row from local state.
  const handleListingDeleted = (listingId: string) => {
    setDetail((d) => (d ? { ...d, listings: d.listings.filter((l) => l.id !== listingId) } : d));
  };

  const addedCommunityIds = detail.listings.map((l) => l.communityId);

  const toggleCommunity = (communityId: string) => {
    if (!user) {
      setCommunitiesLoginPromptVisible(true);
      return;
    }
    setPendingAddIds((ids) => (ids.includes(communityId) ? ids.filter((id) => id !== communityId) : [...ids, communityId]));
  };

  const saveCommunities = () => {
    if (pendingAddIds.length === 0) return;
    setSavingCommunities(true);
    setCommunitiesError(null);
    Promise.all(pendingAddIds.map((communityId) => trpc.listing.addToCommunity.mutate({ locationId: detail.id, communityId })))
      .then((newListings) => {
        setDetail((d) => {
          if (!d) return d;
          const added: LocationDetailListing[] = newListings.map((listing) => {
            const community = allCommunities.find((c) => c.id === listing.communityId);
            return {
              id: listing.id,
              communityId: listing.communityId,
              communityName: community?.name ?? "",
              communitySlug: community?.slug ?? "",
              score: listing.score,
              description: listing.description,
              createdById: listing.createdById,
            };
          });
          return { ...d, listings: [...d.listings, ...added] };
        });
        setPendingAddIds([]);
        setAddCommunitiesOpen(false);
      })
      .catch((err) => setCommunitiesError(String(err)))
      .finally(() => setSavingCommunities(false));
  };

  // Three stable tiers, each in its own pass over the full `communities`
  // list so later tiers naturally skip anything an earlier tier already
  // claimed - same sort ListingDetail.tsx's own popover used. (a) is
  // ordered by recency itself (getRecentCommunityIds() is already
  // most-recent-first), not by `allCommunities`' own order.
  const recentCommunityIds = getRecentCommunityIds();
  const recentTier = recentCommunityIds
    .map((id) => allCommunities.find((c) => c.id === id))
    .filter((c): c is AllCommunities[number] => Boolean(c));
  const recentTierIds = new Set(recentTier.map((c) => c.id));
  const moderatedTier = allCommunities.filter((c) => !recentTierIds.has(c.id) && moderatedCommunityIds.includes(c.id));
  const moderatedTierIds = new Set(moderatedTier.map((c) => c.id));
  const restTier = allCommunities.filter((c) => !recentTierIds.has(c.id) && !moderatedTierIds.has(c.id));
  const sortedCommunities: AddLocationModalCommunity[] = [...recentTier, ...moderatedTier, ...restTier];

  const communitySearchQuery = communitySearch.trim().toLowerCase();
  const filteredCommunities = communitySearchQuery
    ? sortedCommunities.filter((c) => c.name.toLowerCase().includes(communitySearchQuery))
    : sortedCommunities;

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
        {googleMapsUri && (
          <Pressable style={styles.mapsLink} onPress={() => Linking.openURL(googleMapsUri)}>
            <ArrowSquareOut size={13} weight="bold" color={colors.brandTerracottaDeep} />
            <Text style={styles.mapsLinkText}>View on Google Maps</Text>
          </Pressable>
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

        <View style={styles.actionsRow}>
          <View style={styles.communitiesAnchor}>
            <Pressable
              onPress={() => {
                if (!user) {
                  setCommunitiesLoginPromptVisible(true);
                  return;
                }
                setAddCommunitiesOpen((open) => !open);
              }}
            >
              <Text style={styles.link}>+ Add to communities</Text>
            </Pressable>
            {addCommunitiesOpen && (
              <>
                <Pressable style={styles.backdrop} onPress={() => setAddCommunitiesOpen(false)} />
                <View style={styles.communitiesPopover}>
                  <TextInput
                    style={styles.communitiesSearchInput}
                    placeholder="Search communities..."
                    placeholderTextColor={colors.ink300}
                    value={communitySearch}
                    onChangeText={setCommunitySearch}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <ScrollView style={styles.communitiesPillScroll}>
                    <View style={styles.communityPillRow}>
                      {filteredCommunities.map((c) => {
                        const alreadyAdded = addedCommunityIds.includes(c.id);
                        const pending = pendingAddIds.includes(c.id);
                        return (
                          <CommunityPill
                            key={c.id}
                            name={c.name}
                            selected={alreadyAdded || pending}
                            onPress={alreadyAdded ? undefined : () => toggleCommunity(c.id)}
                          />
                        );
                      })}
                    </View>
                  </ScrollView>
                  {communitiesError && <Text style={styles.error}>{communitiesError}</Text>}
                  <Pressable
                    style={[
                      styles.communitiesSubmitButton,
                      (pendingAddIds.length === 0 || savingCommunities) && styles.communitiesSubmitButtonDisabled,
                    ]}
                    onPress={saveCommunities}
                    disabled={pendingAddIds.length === 0 || savingCommunities}
                  >
                    <Text style={styles.submitButtonText}>{savingCommunities ? "..." : "Add"}</Text>
                  </Pressable>
                </View>
              </>
            )}
            <LoginPrompt
              visible={communitiesLoginPromptVisible}
              onClose={() => setCommunitiesLoginPromptVisible(false)}
              onAuthChange={setUser}
            />
          </View>

          <Pressable onPress={() => setReportVisible(true)}>
            <Text style={styles.deleteLink}>Report</Text>
          </Pressable>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <Text style={styles.sectionHeading}>Communities</Text>
        {detail.listings.length === 0 && <Text style={styles.meta}>Not listed in any community yet.</Text>}
        {detail.listings.map((listing) => (
          <CommunityListingRow
            key={listing.id}
            listing={listing}
            user={user}
            onAuthChange={setUser}
            onDescriptionSaved={handleDescriptionSaved}
            onDeleted={handleListingDeleted}
          />
        ))}
      </ScrollView>

      <ReportModal visible={reportVisible} onClose={() => setReportVisible(false)} targetType="LOCATION" targetId={detail.id} user={user} />
    </View>
  );
}

// One row of the "Communities" breakdown - its own component (rather than
// inlined in the parent's .map()) since each row needs its own hooks for
// vote state, its own comment thread, and its own description-edit state,
// none of which is shared across rows - votes and comments are per
// Listing (per-community), not per Location (GLOSSARY.md).
function CommunityListingRow({
  listing,
  user,
  onAuthChange,
  onDescriptionSaved,
  onDeleted,
}: {
  listing: LocationDetailListing;
  user: PublicUser | null;
  onAuthChange: (user: PublicUser | null) => void;
  onDescriptionSaved: (listingId: string, description: string | null) => void;
  onDeleted: (listingId: string) => void;
}) {
  const isOwnListing = listing.createdById === user?.id;

  // Voting - local-only (myVote defaults to 0/not fetched from the server -
  // this codebase has never fetched a user's prior vote anywhere, see
  // MapPreviewOverlay.tsx's identical pattern).
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(listing.score);
  const [voteLoginPromptVisible, setVoteLoginPromptVisible] = useState(false);

  const castVote = (value: 1 | -1) => {
    if (!user) {
      setVoteLoginPromptVisible(true);
      return;
    }
    const nextValue = myVote === value ? 0 : value;
    const delta = nextValue - myVote;
    trpc.vote.cast
      .mutate({ listingId: listing.id, value: nextValue })
      .then(() => {
        setMyVote(nextValue);
        setLocalScore((s) => s + delta);
      })
      .catch(() => {});
  };

  // Comments - fetched once per row on mount (not lazily on expand) so the
  // "N comments" toggle always has a real count to show; `commentsOpen`
  // just gates whether the full thread actually renders.
  const [comments, setComments] = useState<Comments>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [commentLoginPromptVisible, setCommentLoginPromptVisible] = useState(false);

  const refreshComments = () => {
    trpc.comment.listByListing
      .query({ listingId: listing.id })
      .then(setComments)
      .catch(() => setComments([]))
      .finally(() => setCommentsLoading(false));
  };

  useEffect(() => {
    refreshComments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing.id]);

  const submitComment = () => {
    if (!user) {
      setCommentLoginPromptVisible(true);
      return;
    }
    if (!commentBody.trim()) return;
    setPosting(true);
    trpc.comment.create
      .mutate({ listingId: listing.id, body: commentBody.trim() })
      .then(() => {
        setCommentBody("");
        setCommentsOpen(true);
        refreshComments();
      })
      .catch(() => {})
      .finally(() => setPosting(false));
  };

  // Description edit - same pattern the page header's name/address edit
  // uses, just scoped to this one row's own Listing (listing.updateDescription,
  // not location.update).
  const [editing, setEditing] = useState(false);
  const [editDescription, setEditDescription] = useState(listing.description ?? "");
  const [savingDescription, setSavingDescription] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setEditDescription(listing.description ?? "");
    setEditing(true);
  };

  const saveDescription = () => {
    setSavingDescription(true);
    setError(null);
    trpc.listing.updateDescription
      .mutate({ listingId: listing.id, description: editDescription.trim() || null })
      .then((updated) => {
        onDescriptionSaved(listing.id, updated.description);
        setEditing(false);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSavingDescription(false));
  };

  // No confirmation step (this codebase has no destructive-confirmation
  // pattern anywhere) - the parent just drops this row from its list on
  // success.
  const deleteListing = () => {
    setDeleting(true);
    trpc.listing.remove
      .mutate({ listingId: listing.id })
      .then(() => onDeleted(listing.id))
      .catch((err) => {
        setError(String(err));
        setDeleting(false);
      });
  };

  return (
    <View style={styles.communityRow}>
      <Pressable onPress={() => router.push(`/${listing.communitySlug}`)}>
        <Text style={styles.communityName}>{listing.communityName}</Text>
      </Pressable>

      {editing ? (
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
            <Pressable onPress={() => setEditing(false)}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
            <Pressable onPress={saveDescription} disabled={savingDescription}>
              <Text style={styles.link}>{savingDescription ? "Saving..." : "Save"}</Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          {listing.description && <Text style={styles.description}>{listing.description}</Text>}
          {isOwnListing && (
            <Pressable onPress={startEdit}>
              <Text style={styles.link}>Edit description</Text>
            </Pressable>
          )}
        </>
      )}

      <View style={styles.rowActionsRow}>
        <View style={styles.voteStepperAnchor}>
          <View style={styles.voteStepper}>
            <Pressable style={styles.voteButton} onPress={() => castVote(1)}>
              <CaretUp size={16} weight="bold" color={myVote === 1 ? colors.voteUp : colors.ink300} />
            </Pressable>
            <Text style={styles.voteScore}>{localScore}</Text>
            <Pressable style={styles.voteButton} onPress={() => castVote(-1)}>
              <CaretDown size={16} weight="bold" color={myVote === -1 ? colors.voteDown : colors.ink300} />
            </Pressable>
          </View>
          <LoginPrompt visible={voteLoginPromptVisible} onClose={() => setVoteLoginPromptVisible(false)} onAuthChange={onAuthChange} />
        </View>

        <Pressable style={styles.commentToggle} onPress={() => setCommentsOpen((open) => !open)}>
          <ChatCircle size={14} weight="bold" color={colors.ink600} />
          <Text style={styles.commentToggleText}>
            {commentsLoading ? "…" : `${comments.length} comment${comments.length === 1 ? "" : "s"}`}
          </Text>
        </Pressable>

        {isOwnListing && (
          <Pressable onPress={deleteListing} disabled={deleting}>
            <Text style={styles.deleteLink}>{deleting ? "Deleting..." : "Delete"}</Text>
          </Pressable>
        )}
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {commentsOpen && (
        <View style={styles.commentsBlock}>
          {comments.length === 0 && !commentsLoading && <Text style={styles.meta}>No comments yet.</Text>}
          {comments.map((c) => (
            <View key={c.id} style={styles.commentRow}>
              <Text style={styles.commentText}>{c.body}</Text>
            </View>
          ))}
          <View style={styles.commentForm}>
            <TextInput
              style={styles.commentInput}
              placeholder="Add a comment..."
              placeholderTextColor={colors.ink300}
              value={commentBody}
              onChangeText={setCommentBody}
            />
            <Pressable
              style={[styles.submitButton, (!commentBody.trim() || posting) && styles.submitButtonDisabled]}
              onPress={submitComment}
              disabled={!commentBody.trim() || posting}
            >
              <Text style={styles.submitButtonText}>{posting ? "..." : "Post"}</Text>
            </Pressable>
          </View>
          <LoginPrompt visible={commentLoginPromptVisible} onClose={() => setCommentLoginPromptVisible(false)} onAuthChange={onAuthChange} />
        </View>
      )}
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
  mapsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  mapsLinkText: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    fontSize: 13,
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
  // Holds "+ Add to communities" (its own popover anchor) and "Report" -
  // sits right below the photo gallery, above the per-community breakdown.
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.lg,
  },
  // Same position:"relative" + absolute popover convention as
  // LoginPrompt/CreateMenu - alignSelf keeps the anchor only as wide as the
  // trigger text.
  communitiesAnchor: {
    position: "relative",
    alignSelf: "flex-start",
    zIndex: 20,
  },
  // `fixed` (web-only; falls back to absolute on native) covers the whole
  // viewport so a click anywhere outside the popover closes it - same
  // reasoning as CreateMenu's own backdrop.
  backdrop: {
    ...Platform.select({
      web: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0 },
      default: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
    }),
    zIndex: 10,
  },
  communitiesPopover: {
    position: "absolute",
    top: "100%",
    left: 0,
    marginTop: spacing.xs,
    zIndex: 20,
    width: 300,
    maxHeight: 280,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.md,
    gap: spacing.sm,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  communitiesSearchInput: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
  },
  communitiesPillScroll: {
    maxHeight: 160,
  },
  communityPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  communitiesSubmitButton: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  communitiesSubmitButtonDisabled: {
    opacity: 0.4,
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
  communityName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 16,
    color: colors.brandTerracottaDeep,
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
  // Vote stepper + comment toggle + (owner-only) Delete, all in one row -
  // CommunityListingRow's own equivalent of the old ListingDetail.tsx's
  // voteRow, just with the comment toggle and Delete folded in alongside
  // it instead of living elsewhere.
  rowActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    marginTop: spacing.sm + 2,
  },
  voteStepperAnchor: {
    position: "relative",
  },
  voteStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
  },
  voteButton: {
    paddingHorizontal: spacing.xs,
  },
  voteScore: {
    fontFamily: fonts.bodySemibold,
    color: colors.ink900,
    minWidth: 20,
    textAlign: "center",
  },
  commentToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs / 2,
  },
  commentToggleText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink600,
  },
  // Collapsed-by-default behind the comment toggle above - only rendered
  // once commentsOpen is true.
  commentsBlock: {
    marginTop: spacing.sm + 2,
    gap: spacing.sm - 2,
  },
  commentRow: {
    paddingVertical: spacing.sm - 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  commentText: {
    fontFamily: fonts.body,
    color: colors.ink900,
  },
  commentForm: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  commentInput: {
    flex: 1,
    fontFamily: fonts.body,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
  },
  submitButton: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    justifyContent: "center",
  },
  submitButtonDisabled: {
    opacity: 0.4,
  },
  submitButtonText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
  },
});
