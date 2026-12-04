import { useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { X } from "phosphor-react-native";
import { colors, fonts, radius, spacing } from "./theme";

export interface CommunityPillProps {
  name: string;
  onPress?: () => void;
  onRemove?: () => void;
  // A solid-filled state for toggleable multi-select chips (AddLocationModal's
  // community picker) - distinct from the hover tint, which still applies on
  // top of either state.
  selected?: boolean;
}

// Shared terracotta-tinted pill used for: the home page's browse-
// communities cloud, the /search results page's resolved-community row,
// and AddLocationModal's multi-select community picker. One component so
// hover/press feedback stays consistent everywhere it shows up.
export default function CommunityPill({ name, onPress, onRemove, selected }: CommunityPillProps) {
  const [hovered, setHovered] = useState(false);

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={[styles.pill, hovered && styles.pillHovered, selected && styles.pillSelected]}
    >
      <Text style={[styles.text, selected && styles.textSelected]}>{name}</Text>
      {onRemove && (
        <Pressable onPress={onRemove} hitSlop={8} style={styles.removeButton}>
          <X size={11} weight="bold" color={selected ? colors.surfaceCard : colors.terracotta700} />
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
    backgroundColor: `${colors.brandTerracotta}2E`,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pillHovered: {
    backgroundColor: `${colors.brandTerracotta}45`,
  },
  pillSelected: {
    backgroundColor: colors.brandTerracotta,
  },
  text: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.terracotta700,
  },
  textSelected: {
    color: colors.surfaceCard,
  },
  removeButton: {
    marginLeft: spacing.xs,
  },
});
