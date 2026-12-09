import { createTRPCClient, httpBatchLink } from "@trpc/client";
import { Platform } from "react-native";
import type { AppRouter } from "@oft/api";
import { getStoredToken } from "./nativeAuth";

// EXPO_PUBLIC_-prefixed vars are inlined into the client bundle by Expo;
// falls back to the API package's own dev server default (see
// packages/api/src/server.ts) when unset. The fallback is platform-aware:
// "localhost" doesn't mean the same thing on every target.
function defaultApiUrl(): string {
  if (Platform.OS === "android") {
    // The Android emulator runs its own virtual network - "localhost"
    // there resolves to the emulator itself, not the host machine. Google
    // documents 10.0.2.2 as the fixed alias that reaches the host's
    // loopback interface from inside the emulator.
    return "http://10.0.2.2:4000";
  }
  // Web (the browser) and the iOS Simulator (which shares the host
  // machine's network namespace, unlike Android's emulator) both reach
  // the dev server via the host's own "localhost" directly.
  return "http://localhost:4000";
}

const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? defaultApiUrl();

export const trpc = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: apiUrl,
      async fetch(url, options) {
        if (Platform.OS === "web") {
          // Sessions are an httpOnly cookie (see packages/api/src/auth.ts) -
          // without this, the browser never sends it cross-origin and every
          // protectedProcedure call looks logged out even after a real login.
          return fetch(url, { ...options, credentials: "include" });
        }
        // Native has no shared cookie jar across app launches - send the
        // session token (stored at sign-in, see nativeAuth.ts) as a bearer
        // header instead. packages/api/src/auth.ts's getSessionToken
        // already falls back to this header when no cookie is present.
        const token = await getStoredToken();
        const headers = new Headers(options?.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return fetch(url, { ...options, headers });
      },
    }),
  ],
});
