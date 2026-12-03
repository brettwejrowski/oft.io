import { useCallback, useEffect } from "react";
import { Stack } from "expo-router";
import { useFonts, Fraunces_600SemiBold } from "@expo-google-fonts/fraunces";
import { Figtree_400Regular, Figtree_600SemiBold } from "@expo-google-fonts/figtree";
import * as SplashScreen from "expo-splash-screen";

SplashScreen.preventAutoHideAsync();

// react-native-web's own per-TextInput outlineWidth:0 doesn't reliably beat
// the browser's native focus ring everywhere (it still showed up on some
// inputs) - a single global rule is the one fix that actually covers every
// <input>, present and future, instead of chasing it field by field.
if (typeof document !== "undefined" && !document.getElementById("global-focus-reset")) {
  const style = document.createElement("style");
  style.id = "global-focus-reset";
  // !important: react-native-web inserts its own atomic classes into a
  // dynamic stylesheet as components mount, which can land after this tag
  // in source order - plain specificity wouldn't reliably win against it.
  style.textContent = "input:focus { outline: none; }\n.r-marginBottom-1peese0 { margin-bottom: 0 !important; }";
  document.head.appendChild(style);
}

// Every screen builds its own floating header (see app/index.tsx,
// app/[slug].tsx) rather than using Stack's native header bar.
export default function RootLayout() {
  const [fontsLoaded] = useFonts({ Fraunces_600SemiBold, Figtree_400Regular, Figtree_600SemiBold });

  const onLayout = useCallback(() => {
    if (fontsLoaded) SplashScreen.hideAsync();
  }, [fontsLoaded]);

  useEffect(() => {
    onLayout();
  }, [onLayout]);

  if (!fontsLoaded) return null;

  return <Stack screenOptions={{ headerShown: false }} />;
}
