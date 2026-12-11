import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CaretDown, CaretUp, ChatCircle, X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { fetchPlaceDetails } from "./places";
import LoginPrompt from "./LoginPrompt";
import type { MapPreviewTarget } from "./Map.types";
import { colors, fonts, radius, spacing } from "./theme";

export interface MapPreviewOverlayProps {
  target: MapPreviewTarget;
  user: PublicUser | null;
  // Opens the full info box for this target - for a saved Listing, the
  // dedicated /location/[locationId] page (wired to the name, photo/
  // address, and comment count); for an "unsaved" result, SearchResultDetail
  // (wired to the name only, unchanged).
  onOpenDetail: () => void;
  // Our own in-content close button - replaces Google's own InfoWindow
  // close chrome (see Map.web.tsx's headerDisabled), routed straight to
  // the same close behavior that chrome used to trigger.
  onClose: () => void;
  // Opens LoginPrompt from the "Log in to add it" hint below.
  onAuthChange: (user: PublicUser | null) => void;
  // Only used by the "unsaved" branch's quick-add - which community it adds to.
  communityId?: string;
  // Only used by the "unsaved" branch's quick-add - the "Add to {communityName}" label.
  communityName?: string;
  // Only used by the "unsaved" branch's quick-add - fires once the place is saved.
  onAdded?: (listing: ListingWithLocation) => void;
  // True when Map.web.tsx is rendering this as its mobile-width sibling
  // overlay instead of inside a desktop InfoWindow bubble (see that file's
  // own isMobile check) - widens this card to fill whatever container that
  // overlay gives it instead of this component's fixed desktop bubble
  // width. Defaults to the desktop bubble sizing so nothing changes for
  // existing (desktop) callers.
  mobile?: boolean;
}

// The compact "Reddit post preview" card an InfoWindow wraps on desktop, or
// Map.web.tsx's own mobile sibling overlay wraps on mobile (see the `mobile`
// prop) - a first look before clicking through to the full info box.
// Voting/comment count here are this component's own small optimistic copy
// of the per-community vote/comment UI on /location/[locationId], not
// shared - same known limitation (a cast vote only updates this card's own
// local score, not the page's listings state or the map's marker sizing).
export default function MapPreviewOverlay({
  target,
  user,
  onOpenDetail,
  onClose,
  onAuthChange,
  communityId,
  communityName,
  onAdded,
  mobile = false,
}: MapPreviewOverlayProps) {
  const listing = target.kind === "listing" ? target.listing : null;
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(listing?.score ?? 0);
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  useEffect(() => {
    setMyVote(0);
    setLocalScore(listing?.score ?? 0);
    setCommentCount(null);
    if (!listing) return;
    trpc.comment.listByListing
      .query({ listingId: listing.id })
      .then((comments) => setCommentCount(comments.length))
      .catch(() => setCommentCount(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id]);

  // Quick-add state for the "unsaved" branch only.
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lazy-fetched only for this one clicked result - mirrors
  // SearchResultDetail's own photo fetch. Fails quietly: a broken photo
  // fetch shouldn't block adding the place.
  const unsavedResultId = target.kind === "unsaved" ? target.result.id : null;
  useEffect(() => {
    setPhotoUrls([]);
    setSubmitting(false);
    setError(null);
    if (!unsavedResultId) return;
    let stale = false;
    fetchPlaceDetails(unsavedResultId)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrls(details.photoUrls);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [unsavedResultId]);

  // Same idea, for an already-saved Listing - a Listing's own
  // location.placeId is the same kind of Google placeId used above.
  const listingPlaceId = target.kind === "listing" ? target.listing.location.placeId : null;
  const [listingPhotoUrls, setListingPhotoUrls] = useState<string[]>([]);
  useEffect(() => {
    setListingPhotoUrls([]);
    if (!listingPlaceId) return;
    let stale = false;
    fetchPlaceDetails(listingPlaceId)
      .then((details) => {
        if (stale || !details) return;
        setListingPhotoUrls(details.photoUrls);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [listingPlaceId]);

  if (target.kind === "unsaved") {
    const { result } = target;

    const add = () => {
      if (!user || !communityId || !target || target.kind !== "unsaved") return;
      setSubmitting(true);
      setError(null);
      trpc.location.create
        .mutate({
          placeId: result.id,
          name: result.name,
          address: result.address,
          lat: result.lat,
          lng: result.lng,
          communityIds: [communityId],
        })
        .then(({ location, listings }) => onAdded?.({ ...listings[0], location }))
        .catch((err) => setError(String(err)))
        .finally(() => setSubmitting(false));
    };

    return (
      <View style={[styles.card, mobile && styles.cardMobile]}>
        <View style={styles.headerRow}>
          <Pressable onPress={onOpenDetail} style={styles.nameWrap}>
            <Text style={styles.name}>{result.name}</Text>
          </Pressable>
          <Pressable onPress={onClose} hitSlop={8}>
            <X size={18} weight="bold" color={colors.ink600} />
          </Pressable>
        </View>
        {photoUrls.length === 1 && <Image source={{ uri: photoUrls[0] }} style={styles.photo} />}
        {photoUrls.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll} contentContainerStyle={styles.photoScrollContent}>
            {photoUrls.map((uri, index) => (
              <Image key={index} source={{ uri }} style={[styles.photoScrollImage, mobile && styles.photoScrollImageMobile]} />
            ))}
          </ScrollView>
        )}
        {result.address && <Text style={styles.address}>{result.address}</Text>}
        {error && <Text style={styles.error}>{error}</Text>}
        {communityId &&
          (user ? (
            <Pressable style={[styles.submit, submitting && styles.submitDisabled]} onPress={add} disabled={submitting}>
              {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add to {communityName}</Text>}
            </Pressable>
          ) : (
            <View style={styles.loginAnchor}>
              <Pressable onPress={() => setLoginPromptVisible(true)}>
                <Text style={styles.loginHint}>Log in to add it</Text>
              </Pressable>
              <LoginPrompt
                visible={loginPromptVisible}
                onClose={() => setLoginPromptVisible(false)}
                onAuthChange={onAuthChange}
                escapeClipping
              />
            </View>
          ))}
      </View>
    );
  }

  const castVote = (value: 1 | -1) => {
    if (!listing) return;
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
      .catch(() => {});
  };

  return (
    <View style={[styles.card, mobile && styles.cardMobile]}>
      <View style={styles.headerRow}>
        <Pressable onPress={onOpenDetail} style={styles.nameWrap}>
          <Text style={styles.name}>{listing!.location.name}</Text>
        </Pressable>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      {/* The photo/address region is its own tappable target too (not just
          the name/comment-count below) - "if you click on anything, it
          expands" per the wireframe. Kept as a sibling Pressable rather than
          wrapping the whole card so the vote stepper and close button below
          stay their own, separate, non-navigating targets. */}
      <Pressable onPress={onOpenDetail}>
        {listingPhotoUrls.length === 1 && <Image source={{ uri: listingPhotoUrls[0] }} style={styles.photo} />}
        {listingPhotoUrls.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll} contentContainerStyle={styles.photoScrollContent}>
            {listingPhotoUrls.map((uri, index) => (
              <Image key={index} source={{ uri }} style={[styles.photoScrollImage, mobile && styles.photoScrollImageMobile]} />
            ))}
          </ScrollView>
        )}
        {listing!.location.address && <Text style={styles.address}>{listing!.location.address}</Text>}
      </Pressable>
      <View style={styles.row}>
        <View style={styles.voteStepperAnchor}>
          <View style={styles.voteStepper}>
            <Pressable style={styles.voteButton} onPress={() => castVote(1)}>
              <CaretUp size={14} weight="bold" color={myVote === 1 ? colors.voteUp : colors.ink300} />
            </Pressable>
            <Text style={styles.score}>{localScore}</Text>
            <Pressable style={styles.voteButton} onPress={() => castVote(-1)}>
              <CaretDown size={14} weight="bold" color={myVote === -1 ? colors.voteDown : colors.ink300} />
            </Pressable>
          </View>
          <LoginPrompt
            visible={loginPromptVisible}
            onClose={() => setLoginPromptVisible(false)}
            onAuthChange={onAuthChange}
            escapeClipping
          />
        </View>
        <Pressable style={styles.commentCount} onPress={onOpenDetail}>
          <ChatCircle size={14} weight="bold" color={colors.ink600} />
          <Text style={styles.commentCountText}>{commentCount ?? "…"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Deliberately narrow - this sits inside the InfoWindow (Map.web.tsx),
  // which still supplies the bubble/tail shape and its own content
  // padding, but no longer any header/close chrome of its own (see
  // headerDisabled there) - this card now owns its own close button
  // instead.
  card: {
    width: 220,
    paddingVertical: spacing.xs,
  },
  // Mobile-width override (Map.web.tsx renders this card as a plain sibling
  // view there, not inside an InfoWindow bubble - see its own
  // mobilePreviewCard style) - fills that wrapper's own width instead of
  // this component's fixed desktop bubble width.
  cardMobile: {
    width: "100%",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  nameWrap: {
    flex: 1,
    marginRight: spacing.sm,
  },
  name: {
    fontFamily: fonts.bodySemibold,
    fontSize: 15,
    color: colors.brandTerracottaDeep,
  },
  address: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
    marginTop: spacing.xs / 2,
  },
  photo: {
    width: "100%",
    height: 110,
    borderRadius: radius.card,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  // Same footprint as `photo` above, just scrollable - only used once
  // there's more than one photo (see the render logic above). `card` has
  // no horizontal padding, so each image can just take its full width.
  photoScroll: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  photoScrollContent: {
    gap: spacing.sm,
  },
  photoScrollImage: {
    width: 220,
    height: 110,
    borderRadius: radius.card,
  },
  // Mobile-width override, matching cardMobile's wider footprint above.
  photoScrollImageMobile: {
    width: 320,
  },
  error: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.voteDown,
    marginTop: spacing.xs,
  },
  submit: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    marginTop: spacing.sm,
  },
  submitDisabled: {
    opacity: 0.6,
  },
  submitText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 13,
  },
  loginHint: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  loginAnchor: {
    position: "relative",
    alignSelf: "flex-start",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
  },
  voteStepperAnchor: {
    position: "relative",
  },
  voteStepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs / 2,
  },
  voteButton: {
    paddingHorizontal: 2,
  },
  score: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink900,
    minWidth: 16,
    textAlign: "center",
  },
  commentCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs / 2,
  },
  commentCountText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink600,
  },
});
