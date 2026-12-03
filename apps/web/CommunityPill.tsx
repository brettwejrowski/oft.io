import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { X } from "phosphor-react-native";
import { colors, fonts, radius, spacing } from "./theme";

export interface CommunityPillProps {
  name: string;
  onPress?: () => void;
  onRemove?: () => void;
}

// Shared sage pill used for: the home page's browse-communities cloud, the
// home search box's "this matches a real community" state, and the
// /search results page's resolved-community row. One component so hover/
// press feedback stays consistent everywhere it shows up.
export default function CommunityPill({ name, onPress, onRemove }: CommunityPillProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[styles.pill, hovered && styles.pillHovered]}
    >
      <Text style={styles.text}>{name}</Text>
      {onRemove && (
        <Pressable onPress={onRemove} hitSlop={8} style={styles.removeButton}>
          <X size={11} weight="bold" color={colors.sage700} />
        </Pressable>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: `${colors.sage500}2E`,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pillHovered: {
    backgroundColor: `${colors.sage500}45`,
  },
  text: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.sage700,
  },
  removeButton: {
    marginLeft: spacing.xs,
  },
});
