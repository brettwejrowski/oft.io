import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import type { Community, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import CommunityPill from "./CommunityPill";
import { colors, fonts, radius, spacing } from "./theme";

export interface CreateCommunityModalProps {
  visible: boolean;
  // Pre-fills the name from whatever the user already typed (a failed
  // search, an unmatched add-a-community fragment) - blank for the
  // context-free entry points (the home chip, the global "+").
  initialName: string;
  user: PublicUser | null;
  onClose: () => void;
  onCreated: (community: Community) => void;
}

const DEBOUNCE_MS = 300;

// One modal shared by every "create a community" entry point (home
// search, home chip row, the global "+" next to the account icon, the
// community/search header's add-input, and the /search empty state) -
// same backdrop/panel pattern as AddLocationModal. Open creation, no
// approval queue (GLOSSARY.md) - the backend already auto-promotes the
// creator to moderator.
export default function CreateCommunityModal({ visible, initialName, user, onClose, onCreated }: CreateCommunityModalProps) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Community[]>([]);

  // Re-seed from initialName each time the modal opens, rather than once -
  // the same modal instance gets reused across entry points that seed
  // different (or no) starting text.
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setDescription("");
      setError(null);
      setSuggestions([]);
    }
  }, [visible, initialName]);

  // "Did you mean?" - debounced, name-only similarity check (suggestSimilar,
  // not the Jaccard `related` query) so a likely duplicate surfaces before
  // anyone bothers filling in a description. Purely optional: it never
  // blocks typing or submitting a genuinely new community.
  useEffect(() => {
    if (!visible || !name.trim()) {
      setSuggestions([]);
      return;
    }
    const timeout = setTimeout(() => {
      trpc.community.suggestSimilar.query({ name: name.trim() }).then(setSuggestions).catch(() => setSuggestions([]));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [visible, name]);

  const close = useCallback(() => {
    setSubmitting(false);
    setError(null);
    onClose();
  }, [onClose]);

  const goToSuggestion = useCallback(
    (suggestion: Community) => {
      close();
      router.push(`/${suggestion.slug}`);
    },
    [close],
  );

  const submit = useCallback(() => {
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);
    trpc.community.create
      .mutate({ name: name.trim(), description: description.trim() || null })
      .then((created) => {
        onCreated(created);
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [name, description, onCreated]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          {!user ? (
            <Text style={styles.title}>Log in to create a community.</Text>
          ) : (
            <>
              <Text style={styles.title}>Create a community</Text>
              <TextInput
                autoFocus
                style={styles.input}
                placeholder="Name (e.g. Dive Bars)"
                placeholderTextColor={colors.ink300}
                value={name}
                onChangeText={setName}
                onSubmitEditing={submit}
              />
              {suggestions.length > 0 && (
                <>
                  <Text style={styles.suggestLabel}>Did you mean one of these?</Text>
                  <View style={styles.suggestRow}>
                    {suggestions.map((s) => (
                      <CommunityPill key={s.id} name={s.name} onPress={() => goToSuggestion(s)} />
                    ))}
                  </View>
                </>
              )}
              <TextInput
                style={styles.input}
                placeholder="Description (optional)"
                placeholderTextColor={colors.ink300}
                value={description}
                onChangeText={setDescription}
                onSubmitEditing={submit}
              />
              {error && <Text style={styles.error}>{error}</Text>}
              <Pressable style={[styles.submit, !name.trim() && styles.submitDisabled]} disabled={!name.trim() || submitting} onPress={submit}>
                {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Create</Text>}
              </Pressable>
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
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
  suggestLabel: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  suggestRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  submit: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  submitDisabled: {
    opacity: 0.5,
  },
  submitText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 15,
  },
});
