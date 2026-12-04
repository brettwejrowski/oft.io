import { Text } from "react-native";
import { colors, fonts, tracking } from "./theme";

export interface WordmarkProps {
  size?: number;
  color?: string;
  accentColor?: string;
}

// The single source of truth for the "oft.io" brand mark - used on the home
// page hero, and as the "back home" link on the search and community pages.
// Every usage shares this exact font/tracking/accent-color treatment so the
// logo reads as the same mark everywhere, just at different sizes.
export default function Wordmark({ size = 20, color = colors.ink900, accentColor = colors.brandTerracottaDeep }: WordmarkProps) {
  return (
    <Text style={{ fontFamily: fonts.display, letterSpacing: tracking.display, fontSize: size, lineHeight: size, color }}>
      oft<Text style={{ color: accentColor }}>.io</Text>
    </Text>
  );
}
