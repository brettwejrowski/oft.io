import { useEffect, useRef, useState, type ReactNode, type ReactPortal } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { X } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import { colors, fonts, radius, spacing } from "./theme";

// Web-only - `escapeClipping` below is itself a web-only Google Maps JS API
// issue, so `react-dom` is only ever actually invoked on web; the
// Platform.OS check keeps the require from running on native. Typed by
// hand (rather than `typeof import("react-dom")`) since this monorepo has
// no @types/react-dom installed, and react-dom itself ships no types.
const createPortal: ((children: ReactNode, container: Element) => ReactPortal) | null =
  Platform.OS === "web" ? require("react-dom").createPortal : null;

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
  // Web-only escape hatch for anchors that sit inside Google Maps'
  // InfoWindow DOM (MapPreviewOverlay, rendered via Map.web.tsx) - the
  // InfoWindow's own wrapper elements (.gm-style-iw/.gm-style-iw-d) set
  // overflow:hidden/scroll, which clips this popover's normal
  // absolutely-positioned rendering so it's invisible and unclickable.
  // When true, LoginPrompt measures where its anchor corner actually sits
  // on screen and portals the popover - position:"fixed" - straight into
  // document.body, outside the InfoWindow's clipping ancestors entirely.
  // Known, acceptable limitation: if the map is panned/zoomed while this
  // is open, the portaled popover won't follow (it's a one-time
  // measurement, not a tracked position) - not worth solving here.
  escapeClipping?: boolean;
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
  escapeClipping = false,
}: LoginPromptProps) {
  // Only used by escapeClipping - see its own prop comment above. Ref onto
  // the zero-size marker below, which sits at the exact corner this
  // popover would otherwise hang off of; its getBoundingClientRect() is
  // unaffected by an overflow:hidden/scroll ancestor (that only clips
  // painting, not layout geometry), so it's a reliable stand-in for where
  // the real popover should land once portaled out of that ancestor.
  const markerRef = useRef<HTMLElement | null>(null);
  const [fixedPos, setFixedPos] = useState<{ top?: number; bottom?: number; left?: number; right?: number } | null>(null);

  useEffect(() => {
    if (!visible || !escapeClipping || Platform.OS !== "web") {
      setFixedPos(null);
      return;
    }
    const rect = markerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setFixedPos({
      ...(placement === "above" ? { bottom: window.innerHeight - rect.top } : { top: rect.top }),
      ...(align === "right" ? { right: window.innerWidth - rect.left } : { left: rect.left }),
    });
  }, [visible, escapeClipping, align, placement]);

  if (!visible) return null;

  const content = (
    <>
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
    </>
  );

  if (escapeClipping && Platform.OS === "web") {
    return (
      <>
        <View
          ref={(instance) => {
            markerRef.current = instance as unknown as HTMLElement | null;
          }}
          style={[styles.marker, align === "right" ? styles.popoverRight : styles.popoverLeft, placement === "above" ? styles.popoverAbove : styles.popoverBelow]}
          pointerEvents="none"
        />
        {fixedPos && createPortal && createPortal(<View style={[styles.popover, styles.popoverFixed, fixedPos]}>{content}</View>, document.body)}
      </>
    );
  }

  return (
    <View
      style={[
        styles.popover,
        align === "right" ? styles.popoverRight : styles.popoverLeft,
        placement === "above" ? styles.popoverAbove : styles.popoverBelow,
      ]}
    >
      {content}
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
  // escapeClipping only - zero-size, so it only ever exists to be measured
  // (see markerRef above), never painted.
  marker: {
    position: "absolute",
    width: 0,
    height: 0,
  },
  // escapeClipping only - position:"fixed" so the portaled popover sits
  // relative to the viewport (via the top/left/bottom/right computed from
  // the marker's measured rect) instead of its portaled-to parent.
  popoverFixed: {
    ...Platform.select({
      web: { position: "fixed" },
      default: { position: "absolute" },
    }),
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
