import { useState } from "react";
import { Modal, Pressable, StyleSheet, Switch, Text, View } from "react-native";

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
        <Text style={styles.fabIcon}>{"⚙"}</Text>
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
              />
            </View>

            <View style={[styles.row, styles.rowDisabled]}>
              <Text style={styles.rowLabelDisabled}>Minimum votes (coming soon)</Text>
              <Switch value={false} disabled />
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
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ccc",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  fabIcon: {
    fontSize: 20,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  panel: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    gap: 16,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowLabelDisabled: {
    flex: 1,
    fontSize: 14,
  },
  close: {
    color: "#0a66c2",
    fontWeight: "600",
    textAlign: "right",
  },
});
