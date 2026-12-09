import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CaretDown, CaretUp, ChatCircle } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import type { MapPreviewTarget } from "./Map.types";
import { colors, fonts, radius, spacing } from "./theme";

export interface MapPreviewOverlayProps {
  target: MapPreviewTarget;
  user: PublicUser | null;
  // Opens the full info box for this target (ListingDetail or
  // SearchResultDetail) - wired to the name and, for a saved Listing, the
  // comment count too.
  onOpenDetail: () => void;
}

// The compact "Reddit post preview" card an InfoWindow wraps (Map.web.tsx) -
// a first look before promoting to the full docked info box. Voting/comment
// count here are this component's own small optimistic copy of
// ListingDetail's castVote/refreshComments, not shared - same known
// limitation (a cast vote only updates this card's own local score, not the
// page's listings state or the map's marker sizing).
export default function MapPreviewOverlay({ target, user, onOpenDetail }: MapPreviewOverlayProps) {
  const listing = target.kind === "listing" ? target.listing : null;
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(listing?.score ?? 0);
  const [commentCount, setCommentCount] = useState<number | null>(null);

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

  if (target.kind === "unsaved") {
    const { result } = target;
    return (
      <View style={styles.card}>
        <Pressable onPress={onOpenDetail}>
          <Text style={styles.name}>{result.name}</Text>
        </Pressable>
        {result.address && <Text style={styles.address}>{result.address}</Text>}
      </View>
    );
  }

  const castVote = (value: 1 | -1) => {
    if (!user || !listing) return;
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
    <View style={styles.card}>
      <Pressable onPress={onOpenDetail}>
        <Text style={styles.name}>{listing!.location.name}</Text>
      </Pressable>
      {listing!.location.address && <Text style={styles.address}>{listing!.location.address}</Text>}
      <View style={styles.row}>
        <View style={styles.voteStepper}>
          <Pressable style={styles.voteButton} onPress={() => castVote(1)} disabled={!user}>
            <CaretUp size={14} weight="bold" color={myVote === 1 ? colors.voteUp : colors.ink300} />
          </Pressable>
          <Text style={styles.score}>{localScore}</Text>
          <Pressable style={styles.voteButton} onPress={() => castVote(-1)} disabled={!user}>
            <CaretDown size={14} weight="bold" color={myVote === -1 ? colors.voteDown : colors.ink300} />
          </Pressable>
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
  // Deliberately narrow - this sits inside Google's own InfoWindow chrome
  // (which already supplies the close "x" and the bubble/tail shape), so
  // it only needs to size its own content, not a full card frame.
  card: {
    width: 220,
    paddingVertical: spacing.xs,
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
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
