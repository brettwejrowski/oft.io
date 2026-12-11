import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, fonts, spacing } from "../theme";

// Placeholder stub only - NOT real legal content. Real Terms of Service
// copy will replace this before launch; see NavSidebar.tsx for the link
// that reaches this page.
export default function Terms() {
  return (
    <View style={styles.container}>
      <Pressable style={styles.back} onPress={() => router.push("/")}>
        <Text style={styles.backText}>Back to home</Text>
      </Pressable>
      <Text style={styles.title}>Terms of Service</Text>
      <Text style={styles.body}>
        This page is a placeholder. Our full Terms of Service will be published here before launch.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
    paddingTop: 72,
    paddingHorizontal: spacing.xl,
    maxWidth: 600,
    width: "100%",
    alignSelf: "center",
  },
  back: {
    marginBottom: spacing.xl,
  },
  backText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracotta,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 28,
    color: colors.ink900,
    marginBottom: spacing.md,
  },
  body: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink600,
  },
});
