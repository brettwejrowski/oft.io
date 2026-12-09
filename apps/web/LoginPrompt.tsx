import { Modal, Pressable, StyleSheet, Text } from "react-native";
import type { PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import { colors, fonts, radius, spacing } from "./theme";

export interface LoginPromptProps {
  visible: boolean;
  onClose: () => void;
  onAuthChange: (user: PublicUser | null) => void;
}

// Shared sign-in prompt for every "you need to log in" entry point (the
// overlay/sidebar "Log in to add it" hints, CreateMenu's "+" while logged
// out, the header's "Log in" link) - same backdrop/panel convention as
// AddLocationModal/CreateCommunityModal. Wraps AuthButton's existing
// "inline" variant as-is rather than its own sign-in logic.
export default function LoginPrompt({ visible, onClose, onAuthChange }: LoginPromptProps) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.title}>Log in to continue</Text>
          <AuthButton
            user={null}
            onAuthChange={(u) => {
              onAuthChange(u);
              onClose();
            }}
            variant="inline"
          />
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
});
