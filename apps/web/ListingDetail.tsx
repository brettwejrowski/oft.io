import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";

export interface ListingDetailProps {
  listing: ListingWithLocation | null;
  user: PublicUser | null;
  onClose: () => void;
}

type Comments = Awaited<ReturnType<typeof trpc.comment.listByListing.query>>;

// Opens when a map marker is tapped (see App.tsx). Comments are flat, no
// threading (GLOSSARY.md). Voting/commenting require `user` - there's no
// dedicated "get one listing" endpoint, so the score shown is whatever
// App.tsx already had in its search results; a cast vote updates local
// state only (not propagated back up to the map/list for this pass).
export default function ListingDetail({ listing, user, onClose }: ListingDetailProps) {
  const [comments, setComments] = useState<Comments>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [myVote, setMyVote] = useState<1 | -1 | 0>(0);
  const [localScore, setLocalScore] = useState(0);
  const [error, setError] = useState<string | null>(null);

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
    setError(null);
    refreshComments(listingId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  if (!listing) return null;

  const castVote = (value: 1 | -1) => {
    if (!user) return;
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
    if (!user || !commentBody.trim()) return;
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
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.panel} onPress={() => {}}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{listing.location.name}</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Text style={styles.close}>✕</Text>
            </Pressable>
          </View>
          {listing.location.address && <Text style={styles.address}>{listing.location.address}</Text>}

          <View style={styles.voteRow}>
            <Pressable
              style={[styles.voteButton, myVote === 1 && styles.voteButtonActive]}
              onPress={() => castVote(1)}
              disabled={!user}
            >
              <Text style={styles.voteButtonText}>▲</Text>
            </Pressable>
            <Text style={styles.score}>{localScore}</Text>
            <Pressable
              style={[styles.voteButton, myVote === -1 && styles.voteButtonActive]}
              onPress={() => castVote(-1)}
              disabled={!user}
            >
              <Text style={styles.voteButtonText}>▼</Text>
            </Pressable>
            {!user && <Text style={styles.loginHint}>Log in to vote</Text>}
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          <Text style={styles.sectionHeading}>Comments</Text>
          {commentsLoading ? (
            <ActivityIndicator />
          ) : (
            <ScrollView style={styles.commentsList}>
              {comments.length === 0 && <Text style={styles.meta}>No comments yet.</Text>}
              {comments.map((c) => (
                <View key={c.id} style={styles.commentRow}>
                  <Text>{c.body}</Text>
                </View>
              ))}
            </ScrollView>
          )}

          {user ? (
            <View style={styles.commentForm}>
              <TextInput
                style={styles.commentInput}
                placeholder="Add a comment..."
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
          ) : (
            <Text style={styles.loginHint}>Log in to comment</Text>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  panel: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "80%",
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    flexShrink: 1,
  },
  close: {
    fontSize: 16,
    color: "#888",
    paddingLeft: 12,
  },
  address: {
    color: "#666",
    marginTop: 4,
  },
  voteRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 8,
  },
  voteButton: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  voteButtonActive: {
    backgroundColor: "#222",
    borderColor: "#222",
  },
  voteButtonText: {
    fontSize: 14,
  },
  score: {
    fontWeight: "600",
    minWidth: 24,
    textAlign: "center",
  },
  loginHint: {
    color: "#888",
    fontSize: 12,
    marginLeft: 8,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: "600",
    color: "#555",
    marginTop: 16,
    marginBottom: 6,
  },
  commentsList: {
    maxHeight: 180,
  },
  commentRow: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  commentForm: {
    flexDirection: "row",
    marginTop: 10,
    gap: 8,
  },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  submitButton: {
    backgroundColor: "#222",
    borderRadius: 8,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  submitButtonDisabled: {
    opacity: 0.4,
  },
  submitButtonText: {
    color: "#fff",
    fontWeight: "600",
  },
  meta: {
    color: "#888",
    fontSize: 12,
  },
  error: {
    color: "red",
    marginTop: 8,
  },
});
