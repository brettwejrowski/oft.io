import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CaretDown, CaretUp, X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { fetchPlaceDetails } from "./places";
import LoginPrompt from "./LoginPrompt";
import CommunityPill from "./CommunityPill";
import type { AddLocationModalCommunity } from "./AddLocationModal";
import { getRecentCommunityIds } from "./recentHistory";
import { useIsMobileWidth } from "./responsive";
import { colors, fonts, radius, spacing, tracking } from "./theme";

// Clears the floating QueryHeader, plus a bit of breathing room - the
// header itself grew a bit taller since this was first picked (its own
// padding is no longer asymmetric), and the title still read as cramped
// against it even accounting for that (same clearance used elsewhere for
// "sits below the header").
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 380;
// Mobile-width layout only (see useIsMobileWidth/panelMobile below): how
// much map stays visible around the overlay's outside edges - a small
// padding, not full-bleed.
const MOBILE_MARGIN = 20;

export interface ListingDetailProps {
  listing: ListingWithLocation | null;
  user: PublicUser | null;
  onClose: () => void;
  onAuthChange: (user: PublicUser | null) => void;
  // A real delete needs to drop the marker from whatever list/map state the
  // parent page owns (unlike the name/address edit below, which is a
  // deliberately local-only cosmetic change - see this component's own
  // doc comment) - called after a successful delete, alongside onClose.
  onListingDeleted: () => void;
  // The full catalog for "Add to communities" below - same list, same
  // shape, as what's already threaded into CreateMenu/AddLocationModal as
  // `communities` from app/[slug].tsx and app/search.tsx.
  communities: AddLocationModalCommunity[];
}

type Comments = Awaited<ReturnType<typeof trpc.comment.listByListing.query>>;

// Opens when a map marker is tapped (see App.tsx), as a sidebar docked to
// the right edge rather than a centered modal - exploring the map is the
// point of these screens, and a modal backdrop froze it. Comments are flat, no
// threading (GLOSSARY.md). Voting/commenting require `user` - there's no
// dedicated "get one listing" endpoint, so the score shown is whatever
// App.tsx already had in its search results; a cast vote updates local
// state only (not propagated back up to the map/list for this pass). An
// edited name/address (submitter-only, see location.update) follows the
// same pattern - displayName/displayAddress are this component's own local
// copy, not propagated back up either. "Add to communities" follows the
// same local-only pattern too: once a pending add actually saves (via the
// existing listing.addToCommunity mutation), it's just folded into this
// component's own addedCommunityIds, not propagated up into the parent's
// map/listing state. A delete is the one exception: it really does need
// to disappear from the parent's list/map, so that goes through
// onListingDeleted instead.
export default function ListingDetail({ listing, user, onClose, onAuthChange, onListingDeleted, communities }: ListingDetailProps) {
  const isMobile = useIsMobileWidth();
  const [comments, setComments] = useState<Comments>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(0);
  const [displayName, setDisplayName] = useState("");
  const [displayAddress, setDisplayAddress] = useState<string | null>(null);
  // Per-Listing, not per-Location (see Listing's own doc comment in
  // schema.prisma) - saved separately from name/address below via its own
  // mutation, listing.updateDescription, since it's a different model.
  const [displayDescription, setDisplayDescription] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  // "Add to communities" (see this component's own doc comment above).
  // addedCommunityIds is this Location's current live memberships
  // (location.communityIds, refetched per listing below); pendingAddIds is
  // the local, not-yet-saved toggle selection, cleared once saveCommunities
  // resolves and folded into addedCommunityIds instead.
  const [addCommunitiesOpen, setAddCommunitiesOpen] = useState(false);
  const [communitiesLoginPromptVisible, setCommunitiesLoginPromptVisible] = useState(false);
  const [communitySearch, setCommunitySearch] = useState("");
  const [addedCommunityIds, setAddedCommunityIds] = useState<string[]>([]);
  const [pendingAddIds, setPendingAddIds] = useState<string[]>([]);
  const [moderatedCommunityIds, setModeratedCommunityIds] = useState<string[]>([]);
  const [savingCommunities, setSavingCommunities] = useState(false);
  const [communitiesError, setCommunitiesError] = useState<string | null>(null);

  const listingId = listing?.id ?? null;

  // Lazy-fetched only for the listing actually open - mirrors
  // MapPreviewOverlay's own fetch of a saved Listing's photos via its
  // location.placeId. Fails quietly: a broken photo fetch shouldn't block
  // viewing/voting/commenting.
  const listingPlaceId = listing?.location.placeId ?? null;
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  useEffect(() => {
    setPhotoUrls([]);
    if (!listingPlaceId) return;
    let stale = false;
    fetchPlaceDetails(listingPlaceId)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrls(details.photoUrls);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [listingPlaceId]);

  const refreshComments = (id: string) => {
    setCommentsLoading(true);
    trpc.comment.listByListing
      .query({ listingId: id })
      .then(setComments)
      .catch((err) => setError(String(err)))
      .finally(() => setCommentsLoading(false));
  };

  useEffect(() => {
    if (!listingId || !listing) return;
    setComments([]);
    setCommentBody("");
    setMyVote(0);
    setLocalScore(listing.score);
    setDisplayName(listing.location.name);
    setDisplayAddress(listing.location.address);
    setDisplayDescription(listing.description);
    setEditing(false);
    setError(null);
    refreshComments(listingId);
    setAddCommunitiesOpen(false);
    setCommunitySearch("");
    setPendingAddIds([]);
    setCommunitiesError(null);
    setAddedCommunityIds([]);
    trpc.location.communityIds
      .query({ locationId: listing.location.id })
      .then(setAddedCommunityIds)
      .catch(() => setAddedCommunityIds([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  // Which communities the current user moderates - feeds the pill sort's
  // tier (b) (see the sort below). Only fetchable while logged in
  // (protectedProcedure); logged out just means that tier is empty.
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

  if (!listing) return null;

  const isOwner = user?.id === listing.createdById;

  const startEdit = () => {
    setEditName(displayName);
    setEditAddress(displayAddress ?? "");
    setEditDescription(displayDescription ?? "");
    setEditing(true);
  };

  // Fires both mutations together (location.update for name/address,
  // listing.updateDescription for the per-Listing description - different
  // mutations hitting different models) and only exits edit mode once
  // both resolve.
  const saveEdit = () => {
    const trimmedName = editName.trim();
    if (!trimmedName) return;
    setSavingEdit(true);
    setError(null);
    Promise.all([
      trpc.location.update.mutate({ locationId: listing.location.id, name: trimmedName, address: editAddress.trim() || null }),
      trpc.listing.updateDescription.mutate({ listingId: listing.id, description: editDescription.trim() || null }),
    ])
      .then(([updatedLocation, updatedListing]) => {
        setDisplayName(updatedLocation.name);
        setDisplayAddress(updatedLocation.address);
        setDisplayDescription(updatedListing.description);
        setEditing(false);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSavingEdit(false));
  };

  const deleteListing = () => {
    trpc.listing.remove
      .mutate({ listingId: listing.id })
      .then(() => {
        onListingDeleted();
        onClose();
      })
      .catch((err) => setError(String(err)));
  };

  const castVote = (value: 1 | -1) => {
    if (!user) {
      setLoginPromptVisible(true);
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
      .catch((err) => setError(String(err)));
  };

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
    Promise.all(
      pendingAddIds.map((communityId) => trpc.listing.addToCommunity.mutate({ locationId: listing.location.id, communityId })),
    )
      .then(() => {
        setAddedCommunityIds((ids) => [...ids, ...pendingAddIds]);
        setPendingAddIds([]);
      })
      .catch((err) => setCommunitiesError(String(err)))
      .finally(() => setSavingCommunities(false));
  };

  // Three stable tiers, each in its own pass over the full `communities`
  // list so later tiers naturally skip anything an earlier tier already
  // claimed (see this feature's own spec: no community in more than one
  // tier, order preserved within each). (a) is ordered by recency itself
  // (getRecentCommunityIds() is already most-recent-first), not by
  // `communities`' own order.
  const recentCommunityIds = getRecentCommunityIds();
  const recentTier = recentCommunityIds
    .map((id) => communities.find((c) => c.id === id))
    .filter((c): c is AddLocationModalCommunity => Boolean(c));
  const recentTierIds = new Set(recentTier.map((c) => c.id));
  const moderatedTier = communities.filter((c) => !recentTierIds.has(c.id) && moderatedCommunityIds.includes(c.id));
  const moderatedTierIds = new Set(moderatedTier.map((c) => c.id));
  const restTier = communities.filter((c) => !recentTierIds.has(c.id) && !moderatedTierIds.has(c.id));
  const sortedCommunities = [...recentTier, ...moderatedTier, ...restTier];

  const communitySearchQuery = communitySearch.trim().toLowerCase();
  const filteredCommunities = communitySearchQuery
    ? sortedCommunities.filter((c) => c.name.toLowerCase().includes(communitySearchQuery))
    : sortedCommunities;

  const submitComment = () => {
    if (!user) {
      setLoginPromptVisible(true);
      return;
    }
    if (!commentBody.trim()) return;
    setPosting(true);
    trpc.comment.create
      .mutate({ listingId: listing.id, body: commentBody.trim() })
      .then(() => {
        setCommentBody("");
        refreshComments(listing.id);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setPosting(false));
  };

  return (
    <View style={[styles.panel, isMobile && styles.panelMobile]}>
      <View style={styles.headerRow}>
        {editing ? (
          <TextInput style={styles.editTitleInput} value={editName} onChangeText={setEditName} placeholder="Name" placeholderTextColor={colors.ink300} />
        ) : (
          <Text style={styles.title}>{displayName}</Text>
        )}
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      {editing ? (
        <TextInput
          style={[styles.editInput, styles.editInputSpacing]}
          value={editAddress}
          onChangeText={setEditAddress}
          placeholder="Address (optional)"
          placeholderTextColor={colors.ink300}
        />
      ) : (
        displayAddress && <Text style={styles.address}>{displayAddress}</Text>
      )}
      {editing ? (
        <TextInput
          style={[styles.editInput, styles.editInputSpacing, styles.descriptionInput]}
          value={editDescription}
          onChangeText={setEditDescription}
          placeholder="Description for this community (optional)"
          placeholderTextColor={colors.ink300}
          multiline
        />
      ) : (
        displayDescription && <Text style={styles.description}>{displayDescription}</Text>
      )}

      {photoUrls.length === 1 && <Image source={{ uri: photoUrls[0] }} style={styles.photo} />}
      {photoUrls.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll} contentContainerStyle={styles.photoScrollContent}>
          {photoUrls.map((uri, index) => (
            <Image key={index} source={{ uri }} style={styles.photoScrollImage} />
          ))}
        </ScrollView>
      )}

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
                <View style={styles.communityRow}>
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
          onAuthChange={onAuthChange}
        />
      </View>

      <Pressable style={styles.viewDetailsRow} onPress={() => router.push(`/location/${listing.location.id}`)}>
        <Text style={styles.link}>View full details</Text>
      </Pressable>

      {isOwner &&
        (editing ? (
          <View style={styles.editActionsRow}>
            <Pressable onPress={() => setEditing(false)}>
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
            <Pressable onPress={saveEdit} disabled={savingEdit || !editName.trim()}>
              <Text style={styles.link}>{savingEdit ? "Saving..." : "Save"}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.editActionsRow}>
            <Pressable onPress={startEdit}>
              <Text style={styles.link}>Edit</Text>
            </Pressable>
            <Pressable onPress={deleteListing}>
              <Text style={styles.deleteLink}>Delete</Text>
            </Pressable>
          </View>
        ))}

      <View style={styles.voteRow}>
        <View style={styles.voteStepperAnchor}>
          <View style={styles.voteStepper}>
            <Pressable
              style={[styles.voteButton, myVote === 1 && styles.voteButtonUpActive]}
              onPress={() => castVote(1)}
            >
              <CaretUp size={16} weight="bold" color={myVote === 1 ? colors.voteUp : colors.ink300} />
            </Pressable>
            <Text style={styles.score}>{localScore}</Text>
            <Pressable
              style={[styles.voteButton, myVote === -1 && styles.voteButtonDownActive]}
              onPress={() => castVote(-1)}
            >
              <CaretDown size={16} weight="bold" color={myVote === -1 ? colors.voteDown : colors.ink300} />
            </Pressable>
          </View>
          <LoginPrompt visible={loginPromptVisible} onClose={() => setLoginPromptVisible(false)} onAuthChange={onAuthChange} />
        </View>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {/* Sits right after the vote row, not below the comments list below
          it - adding a comment shouldn't require scrolling past the whole
          list first. */}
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

      <Text style={styles.sectionHeading}>Comments</Text>
      {commentsLoading ? (
        <ActivityIndicator color={colors.brandTerracotta} />
      ) : (
        <ScrollView style={styles.commentsList}>
          {comments.length === 0 && <Text style={styles.meta}>No comments yet.</Text>}
          {comments.map((c) => (
            <View key={c.id} style={styles.commentRow}>
              <Text style={styles.commentText}>{c.body}</Text>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // A docked sidebar rather than a centered modal: the map behind it stays
  // pannable and its markers stay clickable while a listing is open, which
  // a dimmed full-screen backdrop made impossible. It runs the full height
  // (top: 0), behind the floating QueryHeader (which paints over it - see
  // the JSX order in search.tsx/[slug].tsx) rather than stopping short of
  // it with its own rounded corner, which read as a separate floating card
  // rather than a flush panel. paddingTop clears the header for the actual
  // content instead.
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
  },
  // Mobile-width override (see useIsMobileWidth above) - a large overlay
  // with a thin sliver of map visible on every side (MOBILE_MARGIN),
  // rather than the desktop-only right-docked sidebar above. `width`/
  // `maxWidth`/the left border are all cleared so left/right do the
  // sizing instead, and the border becomes a full rounded one now that
  // this reads as a floating card rather than a flush-docked panel.
  panelMobile: {
    top: MOBILE_MARGIN,
    left: MOBILE_MARGIN,
    right: MOBILE_MARGIN,
    bottom: MOBILE_MARGIN,
    width: undefined,
    maxWidth: undefined,
    borderLeftWidth: 0,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.card,
    shadowOffset: { width: 0, height: 4 },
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
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  // Same dimensions as SearchResultDetail's own single `photo` style -
  // this panel shares its sidebar chrome (see HEADER_CLEARANCE/
  // SIDEBAR_WIDTH above).
  photo: {
    width: "100%",
    height: 160,
    borderRadius: radius.card,
    marginTop: spacing.md,
  },
  // Same footprint as `photo` above, just scrollable - only used once
  // there's more than one photo (see the render logic above).
  photoScroll: {
    marginTop: spacing.md,
  },
  photoScrollContent: {
    gap: spacing.sm,
  },
  photoScrollImage: {
    width: SIDEBAR_WIDTH - spacing.lg * 2,
    height: 160,
    borderRadius: radius.card,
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
  // Sized/weighted close to `title` (the 20px display heading it
  // temporarily replaces while editing), rather than the small generic
  // `editInput` below (still used as-is for the address edit, which
  // replaces the smaller `address` text).
  editTitleInput: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 18,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
    flexShrink: 1,
  },
  editInputSpacing: {
    marginTop: spacing.xs,
  },
  // Taller than the single-line address input above it, since this is a
  // multiline field.
  descriptionInput: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  // Plain-text display for displayDescription (editing's `off` state) -
  // only rendered when a description exists (see the render logic above).
  description: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  editActionsRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.xs,
  },
  // Sits right after "Add to communities" and before the owner-only
  // Edit/Delete row - its own line since it's available to every viewer,
  // not just the owner.
  viewDetailsRow: {
    marginTop: spacing.sm,
    alignSelf: "flex-start",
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
  // Anchors "Add to communities" (same position:"relative" + absolute
  // popover convention as LoginPrompt/CreateMenu) - alignSelf keeps the
  // anchor only as wide as the trigger text, same as those two.
  communitiesAnchor: {
    position: "relative",
    alignSelf: "flex-start",
    marginTop: spacing.sm,
    // Without its own zIndex, this box's later siblings (the vote row,
    // the comment form - now immediately below it) paint over its
    // absolutely-positioned popover despite the popover's own zIndex:20:
    // that 20 only wins locally among communitiesAnchor's own children,
    // since position:"relative" alone doesn't lift this whole box above
    // later DOM siblings at the panel level - confirmed live (the popover
    // was visible but its pills were unclickable, intercepted by the
    // comment input painted on top of them).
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
  communityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  // Dedicated from submitButton (used standalone here, not as a flex-row
  // sibling of a TextInput that would otherwise give it height) so it
  // doesn't collapse into a squished bar - same convention as
  // AddLocationModal's own `submit` style.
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
  voteRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.md,
    gap: spacing.sm,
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
  voteButtonUpActive: {
    backgroundColor: `${colors.voteUp}1F`,
    borderRadius: radius.pill,
  },
  voteButtonDownActive: {
    backgroundColor: `${colors.voteDown}1F`,
    borderRadius: radius.pill,
  },
  score: {
    fontFamily: fonts.bodySemibold,
    color: colors.ink900,
    minWidth: 20,
    textAlign: "center",
  },
  sectionHeading: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    letterSpacing: tracking.caption,
    color: colors.ink600,
    marginTop: spacing.lg,
    marginBottom: spacing.sm - 2,
    textTransform: "uppercase",
  },
  // Fills whatever height is left between the vote row and the comment
  // form - the sidebar is full-height, so a fixed 180px list left a big
  // dead gap under it.
  commentsList: {
    flex: 1,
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
    marginTop: spacing.sm + 2,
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
