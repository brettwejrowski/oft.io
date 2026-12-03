import { useState } from "react";
import { Modal, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Gear } from "phosphor-react-native";
import { colors, fonts, radius, spacing } from "./theme";

export interface ViewSettings {
  showGoogleResults: boolean;
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
  showGoogleResults: false,
};

export interface ViewSettingsButtonProps {
  settings: ViewSettings;
  onChange: (settings: ViewSettings) => void;
  communityName: string;
}

// The gear button: toggles the live Google Places marker layer (off by
// default - see Map.web.tsx/[slug].tsx) and reserves room for filters that
// don't exist yet (e.g. minimum votes), shown disabled rather than omitted
// so the panel's eventual shape is visible now.
export default function ViewSettingsButton({ settings, onChange, communityName }: ViewSettingsButtonProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable style={styles.fab} onPress={() => setOpen(true)}>
        <Gear size={20} weight="bold" color={colors.ink900} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>View settings</Text>

            <View style={styles.row}>
              <Text style={styles.rowLabel}>Show Google results for "{communityName}"</Text>
              <Switch
                value={settings.showGoogleResults}
                onValueChange={(value) => onChange({ ...settings, showGoogleResults: value })}
                trackColor={{ true: colors.brandTerracotta, false: colors.surfaceBorder }}
                thumbColor={colors.surfaceCard}
              />
            </View>

            <View style={[styles.row, styles.rowDisabled]}>
              <Text style={styles.rowLabelDisabled}>Minimum votes (coming soon)</Text>
              <Switch value={false} disabled trackColor={{ true: colors.brandTerracotta, false: colors.surfaceBorder }} />
            </View>

            <Pressable onPress={() => setOpen(false)}>
              <Text style={styles.close}>Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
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
    gap: spacing.lg,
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  rowLabel: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowLabelDisabled: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
  },
  close: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    textAlign: "right",
  },
});
