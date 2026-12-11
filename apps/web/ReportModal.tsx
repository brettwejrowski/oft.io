import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser, ReportReason, ReportTargetType } from "@oft/api";
import { trpc } from "./trpc";
import CommunityPill from "./CommunityPill";
import { colors, fonts, radius, spacing } from "./theme";

export interface ReportModalProps {
  visible: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  user: PublicUser | null;
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: "SPAM", label: "Spam" },
  { value: "INAPPROPRIATE", label: "Inappropriate" },
  { value: "VIOLENCE", label: "Violence" },
  { value: "OTHER", label: "Other" },
];

// Standalone and not yet wired into any page (see
// docs/design/MODERATION_AND_ADMIN.md) - its eventual home is a
// not-yet-built dedicated location page. Same backdrop/panel pattern as
// CreateCommunityModal/AddLocationModal.
export default function ReportModal({ visible, onClose, targetType, targetId, user }: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Re-seed each time this opens - the same instance gets reused across
  // whatever's being reported.
  useEffect(() => {
    if (visible) {
      setReason(null);
      setDetails("");
      setError(null);
      setSubmitted(false);
    }
  }, [visible]);

  const close = useCallback(() => {
    setSubmitting(false);
    onClose();
  }, [onClose]);

  const submit = useCallback(() => {
    if (!reason) return;
    setSubmitting(true);
    setError(null);
    trpc.report.create
      .mutate({ targetType, targetId, reason, details: details.trim() || undefined })
      .then(() => setSubmitted(true))
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [targetType, targetId, reason, details]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          {!user ? (
            <Text style={styles.title}>Log in to report.</Text>
          ) : submitted ? (
            <>
              <Text style={styles.title}>Report submitted</Text>
              <Text style={styles.subtitle}>Thanks for letting us know - we'll take a look.</Text>
              <Pressable style={styles.submit} onPress={close}>
                <Text style={styles.submitText}>Close</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.title}>Report this {targetType === "LOCATION" ? "place" : "community"}</Text>
              <View style={styles.reasonRow}>
                {REASONS.map((r) => (
                  <CommunityPill key={r.value} name={r.label} selected={reason === r.value} onPress={() => setReason(r.value)} />
                ))}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Additional details (optional)"
                placeholderTextColor={colors.ink300}
                value={details}
                onChangeText={setDetails}
                multiline
                numberOfLines={3}
              />
              {error && <Text style={styles.error}>{error}</Text>}
              <Pressable style={[styles.submit, !reason && styles.submitDisabled]} disabled={!reason || submitting} onPress={submit}>
                {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Submit report</Text>}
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
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink600,
  },
  reasonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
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
    minHeight: 72,
    textAlignVertical: "top",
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
