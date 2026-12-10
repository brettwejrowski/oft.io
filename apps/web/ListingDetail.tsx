import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { CaretDown, CaretUp, X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import LoginPrompt from "./LoginPrompt";
import { colors, fonts, radius, spacing, tracking } from "./theme";

// Clears the floating QueryHeader, plus a bit of breathing room - the
// header itself grew a bit taller since this was first picked (its own
// padding is no longer asymmetric), and the title still read as cramped
// against it even accounting for that (same clearance used elsewhere for
// "sits below the header").
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 380;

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
// copy, not propagated back up either. A delete is the one exception: it
// really does need to disappear from the parent's list/map, so that goes
// through onListingDeleted instead.
export default function ListingDetail({ listing, user, onClose, onAuthChange, onListingDeleted }: ListingDetailProps) {
  const [comments, setComments] = useState<Comments>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(0);
  const [displayName, setDisplayName] = useState("");
  const [displayAddress, setDisplayAddress] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  const listingId = listing?.id ?? null;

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
    setEditing(false);
    setError(null);
    refreshComments(listingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  if (!listing) return null;

  const isOwner = user?.id === listing.createdById;

  const startEdit = () => {
    setEditName(displayName);
    setEditAddress(displayAddress ?? "");
    setEditing(true);
  };

  const saveEdit = () => {
    const trimmedName = editName.trim();
    if (!trimmedName) return;
    setSavingEdit(true);
    setError(null);
    trpc.location.update
      .mutate({ locationId: listing.location.id, name: trimmedName, address: editAddress.trim() || null })
      .then((updated) => {
        setDisplayName(updated.name);
        setDisplayAddress(updated.address);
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
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        {editing ? (
          <TextInput style={styles.editInput} value={editName} onChangeText={setEditName} placeholder="Name" placeholderTextColor={colors.ink300} />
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
