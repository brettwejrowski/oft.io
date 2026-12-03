import { useCallback, useEffect } from "react";
import { Stack } from "expo-router";
import { useFonts, Fraunces_600SemiBold } from "@expo-google-fonts/fraunces";
import { Figtree_400Regular, Figtree_600SemiBold } from "@expo-google-fonts/figtree";
import * as SplashScreen from "expo-splash-screen";

SplashScreen.preventAutoHideAsync();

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
