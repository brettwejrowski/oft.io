import { Pressable, StyleSheet, Text, View } from "react-native";
import { X } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import { colors, fonts, radius, spacing } from "./theme";

export interface LoginPromptProps {
  visible: boolean;
  onClose: () => void;
  onAuthChange: (user: PublicUser | null) => void;
  // "right" aligns the popover's right edge with its anchor's right edge
  // instead of the default left-alignment - needed for triggers that sit
  // near the right edge of the screen (the header's "Log in" link), where
  // left-alignment would push the popover off-screen.
  align?: "left" | "right";
  // "above" opens the popover above its anchor instead of the default
  // below - needed for triggers that sit near the bottom of the screen
  // (the community page's bottom-pinned "+" FAB), where opening below
  // would push the popover off-screen.
  placement?: "below" | "above";
}

// Shared sign-in prompt for every "you need to log in" entry point (the
// overlay/sidebar "Log in to add it" hints, CreateMenu's "+" while logged
// out, the header's "Log in" link). A small popover anchored next to
// whichever trigger opened it (each call site wraps its trigger in a
// `position: "relative"` container with this as a sibling) rather than a
// centered full-screen modal - no backdrop, so the map and everything else
// behind it stays fully interactive while this is open. Wraps AuthButton's
// existing "inline" variant as-is rather than its own sign-in logic.
export default function LoginPrompt({
  visible,
  onClose,
  onAuthChange,
  align = "left",
  placement = "below",
}: LoginPromptProps) {
  if (!visible) return null;

  return (
    <View
      style={[
        styles.popover,
        align === "right" ? styles.popoverRight : styles.popoverLeft,
        placement === "above" ? styles.popoverAbove : styles.popoverBelow,
      ]}
    >
      <View style={styles.headerRow}>
        <Text style={styles.title}>Log in to continue</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      <AuthButton
        user={null}
        onAuthChange={(u) => {
          onAuthChange(u);
          onClose();
        }}
        variant="inline"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  popover: {
    position: "absolute",
    zIndex: 30,
    minWidth: 240,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    padding: spacing.lg,
    gap: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  popoverLeft: {
    left: 0,
  },
  popoverRight: {
    right: 0,
  },
  popoverBelow: {
    top: "100%",
    marginTop: spacing.xs,
  },
  popoverAbove: {
    bottom: "100%",
    marginBottom: spacing.xs,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 18,
    color: colors.ink900,
  },
});
