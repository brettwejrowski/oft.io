import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput } from "react-native";
import type { Community, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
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

  // Re-seed from initialName each time the modal opens, rather than once -
  // the same modal instance gets reused across entry points that seed
  // different (or no) starting text.
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setDescription("");
      setError(null);
    }
  }, [visible, initialName]);

  const close = useCallback(() => {
    setSubmitting(false);
    setError(null);
    onClose();
  }, [onClose]);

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
