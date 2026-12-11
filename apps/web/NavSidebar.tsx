import { ShieldCheck, X } from "phosphor-react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import type { Me, PublicUser } from "@oft/api";
import AuthButton from "./AuthButton";
import { getRecents } from "./recentHistory";
import { colors, fonts, spacing, tracking } from "./theme";

// Same clearance as ListingDetail.tsx/ModeratePanel.tsx's docked sidebars.
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 300;

export interface NavSidebarProps {
  visible: boolean;
  onClose: () => void;
  // Me, not PublicUser - this is the one place the signed-in user's own
  // email/isAdmin (user.me's extra fields, see schemas.ts) actually get
  // used, to show the Admin link only to admins and the user their own
  // email. onAuthChange stays PublicUser - it's just forwarded straight
  // into AuthButton below, which only ever hands back a PublicUser
  // (login/logout never return the richer Me shape).
  user: Me | null;
  onAuthChange: (user: PublicUser | null) => void;
  // Omitted entirely on /search (which spans multiple communities, each
  // possibly moderated by someone different - there's no single sensible
  // "moderate this" target there) and on a community page when the
  // signed-in user isn't a moderator of it.
  moderator?: {
    communityName: string;
    onOpenModerate: () => void;
  };
}

// The single entry point replacing what used to be scattered across a
// header account icon and a column of floating fab buttons (view
// settings, moderate, merge) - opened by QueryHeader's hamburger. Docked
// to the LEFT (the other docked panels - ListingDetail, ModeratePanel -
// are both right-docked), so this never fights them for the same edge.
export default function NavSidebar({ visible, onClose, user, onAuthChange, moderator }: NavSidebarProps) {
  if (!visible) return null;

  const recents = getRecents();

  const goTo = (href: string) => {
    onClose();
    // expo-router's typed routes only narrow template-literal expressions,
    // not a plain `string` read back out of localStorage - there's no
    // static route to check this dynamic, user-generated href against.
    router.push(href as never);
  };

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Menu</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>

      <Text style={styles.sectionHeading}>Account</Text>
      <AuthButton user={user} onAuthChange={onAuthChange} variant="inline" />
      {user?.email && <Text style={styles.email}>{user.email}</Text>}

      {moderator && (
        <>
          <Text style={styles.sectionHeading}>Moderator tools</Text>
          <Pressable
            style={styles.row}
            onPress={() => {
              onClose();
              moderator.onOpenModerate();
            }}
          >
            <ShieldCheck size={16} weight="bold" color={colors.ink600} />
            <Text style={styles.rowText}>Moderate {moderator.communityName}</Text>
          </Pressable>
        </>
      )}

      <Text style={styles.sectionHeading}>Recent</Text>
      {recents.length === 0 ? (
        <Text style={styles.meta}>Nothing here yet.</Text>
      ) : (
        <ScrollView style={styles.recentList}>
          {recents.map((entry) => (
            <Pressable key={entry.href} style={styles.row} onPress={() => goTo(entry.href)}>
              <Text style={styles.rowText} numberOfLines={1}>
                {entry.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {user?.isAdmin && (
        <Pressable style={styles.row} onPress={() => goTo("/admin")}>
          <Text style={styles.rowText}>Admin</Text>
        </Pressable>
      )}

      <Pressable style={styles.row} onPress={() => goTo("/terms")}>
        <Text style={styles.rowText}>Terms of Service</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    width: SIDEBAR_WIDTH,
    maxWidth: "100%",
    backgroundColor: colors.surfaceCard,
    borderRightWidth: 1,
    borderRightColor: colors.surfaceBorder,
    paddingTop: HEADER_CLEARANCE,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 4, height: 0 },
    elevation: 6,
    gap: spacing.sm,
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
  },
  sectionHeading: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    letterSpacing: tracking.caption,
    color: colors.ink600,
    marginTop: spacing.md,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  rowText: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
  },
  // Sits right under AuthButton's own name line - secondary color/size so
  // it reads as metadata, not another name.
  email: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  recentList: {
    flexGrow: 0,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 13,
  },
});
