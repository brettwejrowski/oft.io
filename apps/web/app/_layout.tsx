import { Stack } from "expo-router";

// Every screen builds its own floating header (see app/index.tsx,
// app/[slug].tsx) rather than using Stack's native header bar.
export default function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
