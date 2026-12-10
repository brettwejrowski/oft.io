import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { MapPin, Plus } from "phosphor-react-native";
import type { Community, PublicUser } from "@oft/api";
import AddLocationModal, { type AddLocationModalCommunity } from "./AddLocationModal";
import CreateCommunityModal from "./CreateCommunityModal";
import LoginPrompt from "./LoginPrompt";
import { colors, fonts, radius, spacing } from "./theme";

export interface CreateMenuProps {
  communities: AddLocationModalCommunity[];
  // Which communities "Add a location" starts with checked - empty on the
  // home page (no community/search context to default to), the single
  // current community on a community page, or every community currently
  // shown on a search page. Always editable from there either way.
  defaultCommunityIds: string[];
  center: { lat: number; lng: number };
  user: PublicUser | null;
  // Opens LoginPrompt directly when "+" is pressed while logged out,
  // skipping the normal popover entirely.
  onAuthChange: (user: PublicUser | null) => void;
  onCommunityCreated: (community: Community) => void;
  onLocationAdded: () => void;
  pickedCoords?: { lat: number; lng: number; placeId?: string } | null;
  onRequestPickOnMap?: () => void;
  // The header's inline circle is smaller than a FAB meant to stand alone
  // near the map; the popover opens upward from a FAB pinned near the
  // bottom of the screen instead of downward like the header's.
  size?: "small" | "large";
  menuPlacement?: "below" | "above";
  // Which edge the popover hangs off of - "right" (the header buttons,
  // which sit near the screen's right edge) expands leftward; "left" (the
  // community page's FAB, which sits near the left edge) expands
  // rightward instead, so it doesn't render off-screen.
  menuAlign?: "left" | "right";
}

// The single "+" entry point, wherever it appears (home page, the search/
// community header, the community page's FAB) - one button, one popover
// with the same two choices every time, per the user's request to make
// every "+" do the same thing rather than some being create-only and
// others add-location-only.
export default function CreateMenu({
  communities,
  defaultCommunityIds,
  center,
  user,
  onAuthChange,
  onCommunityCreated,
  onLocationAdded,
  pickedCoords,
  onRequestPickOnMap,
  size = "small",
  menuPlacement = "below",
  menuAlign = "right",
}: CreateMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [createVisible, setCreateVisible] = useState(false);
  const [addLocationVisible, setAddLocationVisible] = useState(false);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);

  // A fresh map pick always means "show the add-a-place flow" for
  // whichever CreateMenu instance is the one listening for it (see
  // onRequestPickOnMap - only one instance per page gets wired up to
  // picking, so there's no risk of two popping open on the same pick).
  useEffect(() => {
    if (pickedCoords) setAddLocationVisible(true);
  }, [pickedCoords]);

  return (
    <View style={styles.anchor}>
      <Pressable
        onPress={() => {
          // Logged-out: skip the normal popover entirely - neither "Create
          // a community" nor "Add a location" is reachable without an
          // account, so there's nothing useful to show behind it.
          if (!user) {
            setLoginPromptVisible(true);
            return;
          }
          setMenuOpen((o) => !o);
        }}
        hitSlop={8}
        style={[styles.button, size === "large" && styles.buttonLarge]}
      >
        <Plus size={size === "large" ? 20 : 14} weight="bold" color={colors.surfaceCard} />
      </Pressable>
      {menuOpen && (
        <>
          <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)} />
          <View
            style={[
              styles.menu,
              menuPlacement === "above" ? styles.menuAbove : styles.menuBelow,
              menuAlign === "left" ? styles.menuAlignLeft : styles.menuAlignRight,
            ]}
          >
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setCreateVisible(true);
              }}
            >
              <Plus size={14} weight="bold" color={colors.brandTerracottaDeep} />
              <Text style={styles.menuItemText}>Create a community</Text>
            </Pressable>
            <Pressable
              style={styles.menuItem}
              onPress={() => {
                setMenuOpen(false);
                setAddLocationVisible(true);
              }}
            >
              <MapPin size={14} weight="bold" color={colors.brandTerracottaDeep} />
              <Text style={styles.menuItemText}>Add a location</Text>
            </Pressable>
          </View>
        </>
      )}
      <CreateCommunityModal
        visible={createVisible}
        initialName=""
        user={user}
        onClose={() => setCreateVisible(false)}
        onCreated={(c) => {
          setCreateVisible(false);
          onCommunityCreated(c);
        }}
      />
      <AddLocationModal
        visible={addLocationVisible}
        onClose={() => setAddLocationVisible(false)}
        communities={communities}
        initialCommunityIds={defaultCommunityIds}
        center={center}
        user={user}
        onAdded={onLocationAdded}
        pickedCoords={pickedCoords}
        onRequestPickOnMap={onRequestPickOnMap}
      />
      <LoginPrompt
        visible={loginPromptVisible}
        onClose={() => setLoginPromptVisible(false)}
        onAuthChange={onAuthChange}
        align={menuAlign}
        placement={menuPlacement}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: "relative",
  },
  button: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTerracotta,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLarge: {
    width: 44,
    height: 44,
    shadowColor: colors.ink900,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  // `fixed` (web-only; falls back to absolute on native) covers the whole
  // viewport regardless of how deep this button is nested, so a click
  // anywhere outside the popover closes it - an ancestor-relative
  // absoluteFill would only ever cover this component's own small bounds.
  backdrop: {
    ...Platform.select({
      web: { position: "fixed", top: 0, left: 0, right: 0, bottom: 0 },
      default: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
    }),
    zIndex: 10,
  },
  menu: {
    position: "absolute",
    zIndex: 20,
    minWidth: 180,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    paddingVertical: spacing.xs,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  menuBelow: {
    top: "100%",
    marginTop: spacing.xs,
  },
  menuAbove: {
    bottom: "100%",
    marginBottom: spacing.xs,
  },
  menuAlignRight: {
    right: 0,
  },
  menuAlignLeft: {
    left: 0,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  menuItemText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
});
