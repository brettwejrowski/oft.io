import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { Community, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { colors, fonts, radius, spacing } from "./theme";

export interface MergeCommunityModalProps {
  communityId: string;
  communityName: string;
  visible: boolean;
  onClose: () => void;
  onMerged: (survivingSlug: string) => void;
  user: PublicUser | null;
}

const DEBOUNCE_MS = 300;

// One-directional by design: this community (communityId/communityName) is
// always the "from" side being folded away - a moderator browsing to a
// button on this page can only sensibly reach that direction, so there's
// no reverse-direction picker here.
export default function MergeCommunityModal({ communityId, communityName, visible, onClose, onMerged, user }: MergeCommunityModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Community[]>([]);
  const [searching, setSearching] = useState(false);
  const [target, setTarget] = useState<Community | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setQuery("");
    setResults([]);
    setTarget(null);
    setSubmitting(false);
    setError(null);
  }, []);

  useEffect(() => {
    if (visible) reset();
  }, [visible, reset]);

  useEffect(() => {
    if (!query.trim() || target) {
      setResults([]);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(() => {
      trpc.community.search
        .query({ query })
        .then((found) => setResults(found.filter((c) => c.id !== communityId)))
        .catch(() => setResults([]))
        .finally(() => setSearching(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query, target, communityId]);

  const close = useCallback(() => {
    onClose();
    reset();
  }, [onClose, reset]);

  const confirm = useCallback(() => {
    if (!target) return;
    setSubmitting(true);
    setError(null);
    trpc.community.merge
      .mutate({ fromCommunityId: communityId, toCommunityId: target.id })
      .then((result) => {
        onMerged(result.slug);
        onClose();
        reset();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [communityId, target, onMerged, onClose, reset]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          {!user ? (
            <Text style={styles.title}>Log in to merge communities.</Text>
          ) : target ? (
            <>
              <Text style={styles.title}>Merge "{communityName}" into "{target.name}"?</Text>
              <Text style={styles.body}>
                All of its locations and comments move into "{target.name}", and "{communityName}" will no longer exist. This can't be
                undone.
              </Text>
              {error && <Text style={styles.error}>{error}</Text>}
              <View style={styles.confirmRow}>
                <Pressable onPress={() => setTarget(null)} disabled={submitting}>
                  <Text style={styles.link}>Cancel</Text>
                </Pressable>
                <Pressable style={styles.submit} disabled={submitting} onPress={confirm}>
                  {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Confirm merge</Text>}
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.title}>Merge "{communityName}" into...</Text>
              <TextInput
                autoFocus
                style={styles.input}
                placeholder="Search for a community"
                placeholderTextColor={colors.ink300}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {searching && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
              {results.length > 0 && (
                <View style={styles.results}>
                  {results.map((c) => (
                    <Pressable key={c.id} style={styles.resultRow} onPress={() => setTarget(c)}>
                      <Text style={styles.resultName}>{c.name}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {error && <Text style={styles.error}>{error}</Text>}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(51,44,38,0.3)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  panel: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    padding: spacing.lg + 4,
    gap: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 18,
    color: colors.ink900,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink600,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  results: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    overflow: "hidden",
  },
  resultRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  resultName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
  confirmRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  link: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    fontSize: 13,
  },
  submit: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
  },
  submitText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 15,
  },
});
