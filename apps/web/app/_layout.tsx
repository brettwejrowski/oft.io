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

  // app.json's web.favicon only gets applied to a production `expo export`
  // - `expo start`'s dev server sets its own generic placeholder favicon
  // regardless of that config. A +html.tsx root template has the same
  // dev-mode gap, so this has to happen client-side. Confirmed by testing:
  // something in Expo's own web dev-client resets the icon <link>'s href
  // back to its placeholder shortly *after* this effect's first run (the
  // set takes, then silently reverts a moment later) - a MutationObserver
  // that re-applies on any further change is what actually wins, since a
  // fixed delay would just be racing an unknown timing. The file itself
  // lives in apps/web/public/ (served as-is at the site root).
  useEffect(() => {
    if (typeof document === "undefined") return;
    const FAVICON_URL = "/favicon.png";

    const applyFavicon = () => {
      let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!favicon) {
        favicon = document.createElement("link");
        favicon.rel = "icon";
        document.head.appendChild(favicon);
      }
      if (favicon.getAttribute("href") !== FAVICON_URL) {
        favicon.setAttribute("href", FAVICON_URL);
        favicon.setAttribute("type", "image/png");
      }
    };

    applyFavicon();
    const observer = new MutationObserver(applyFavicon);
    observer.observe(document.head, { subtree: true, childList: true, attributes: true, attributeFilter: ["href", "rel"] });
    return () => observer.disconnect();
  }, []);

  if (!fontsLoaded) return null;

  return <Stack screenOptions={{ headerShown: false }} />;
}
