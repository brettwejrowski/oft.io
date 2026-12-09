import * as AuthSession from "expo-auth-session";
import { generateHexStringAsync } from "expo-auth-session/build/PKCE";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { Platform, Pressable, Text } from "react-native";
import type { PublicUser } from "@oft/api";

// Lets the in-app browser opened by promptAsync() properly close and hand
// control back to the app once Google redirects back - expo-auth-session's
// own setup instructions call for this once, at module scope. Supported on
// web too (closes the auth popup there), so no Platform guard needed here.
WebBrowser.maybeCompleteAuthSession();

// Native equivalent of SESSION_COOKIE_NAME (packages/api/src/auth.ts) - kept
// as its own constant rather than reusing that name, since native stores
// the session via expo-secure-store, not a cookie; the two aren't meant to
// literally match.
const TOKEN_KEY = "oft_session_token";

export async function getStoredToken(): Promise<string | null> {
  // expo-secure-store has no web implementation - callers on web should
  // never reach here (trpc.ts only calls this off the native branch), but
  // guard anyway rather than let an accidental call throw.
  if (Platform.OS === "web") return null;
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setStoredToken(token: string | null): Promise<void> {
  if (Platform.OS === "web") return;
  if (token === null) {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } else {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  }
}

// Same fallback pattern AuthButton.tsx's own API_URL already uses,
// duplicated locally for the same reason it gives for its own copy
// (avoids coupling to a shared file).
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";

// Mirrors AuthButton.tsx's GOOGLE_CLIENT_ID naming, for the separate native
// (iOS) OAuth client id Google requires - unset until Phase 0's Google
// Cloud setup lands (see docs/design/NATIVE_MOBILE_ROADMAP.md).
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// Google's OAuth endpoints - expo-auth-session's own Google provider
// (expo-auth-session/providers/google) is deprecated as of this Expo SDK,
// so this goes through the generic AuthSession.useAuthRequest + Google's
// discovery endpoints directly. This is a still-functional fallback, NOT
// Expo's current official guidance for Google specifically: Expo's current
// guide (docs.expo.dev/guides/google-authentication/) has moved to
// @react-native-google-signin/google-signin, a native-module library that
// requires a dev build (not just Expo Go). Worth revisiting once Phase 0's
// real client id lands and live testing actually starts.
const GOOGLE_DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenEndpoint: "https://oauth2.googleapis.com/token",
  revocationEndpoint: "https://oauth2.googleapis.com/revoke",
};

type AuthResponse = { user: PublicUser; token: string };

// Mirrors AuthButton.tsx's postAuth, but captures `token` too - postAuth
// discards it, relying on the web-only session cookie instead. Duplicated
// rather than imported: postAuth's return type (PublicUser only) is relied
// on by its existing web call sites, so reusing it here would mean either
// changing that shared signature or reaching past it for the discarded
// field - a small local duplicate (the same tradeoff AuthButton.tsx itself
// already made for its API_URL constant) is more surgical than either.
async function postGoogleIdToken(idToken: string): Promise<AuthResponse> {
  const res = await fetch(`${API_URL}/auth/google`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Request failed: ${res.status}`);
  }
  return (await res.json()) as AuthResponse;
}

// Native "Sign in with Google" entry point, rendered only when
// EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is configured - unset for now (Phase 0
// hasn't landed a real client id yet), mirroring AuthButton.tsx's
// web-only GoogleSignInButton defensive style exactly.
export function NativeGoogleSignInButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: (user: PublicUser) => void;
  onError: (message: string) => void;
}) {
  // Google's authorization server expects a `nonce` for an id_token
  // response. AuthRequestConfig has no first-class `nonce` field, so it
  // rides in extraParams instead; generated via expo-auth-session's own
  // PKCE helper (generateHexStringAsync), which the library documents as
  // "useful for creating nonces" and already depends on expo-crypto for.
  const [nonce, setNonce] = useState<string>();
  useEffect(() => {
    generateHexStringAsync(16).then(setNonce);
  }, []);

  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId: GOOGLE_IOS_CLIENT_ID ?? "",
      scopes: ["openid", "profile", "email"],
      redirectUri: AuthSession.makeRedirectUri(),
      // Only an ID token is needed (verified server-side the same way the
      // web flow's Google Identity Services credential is - see
      // packages/api/src/auth.ts's verifyGoogleIdToken) - no authorization
      // code to exchange, so PKCE doesn't apply here.
      responseType: AuthSession.ResponseType.IdToken,
      usePKCE: false,
      extraParams: nonce ? { nonce } : undefined,
    },
    GOOGLE_DISCOVERY,
  );

  useEffect(() => {
    if (response?.type !== "success") return;
    const idToken = response.params.id_token;
    if (!idToken) {
      onError("Google sign-in did not return an ID token");
      return;
    }
    postGoogleIdToken(idToken)
      .then((data) => setStoredToken(data.token).then(() => onSignedIn(data.user)))
      .catch((err) => onError(String(err)));
  }, [response, onSignedIn, onError]);

  if (Platform.OS === "web" || !GOOGLE_IOS_CLIENT_ID) return null;

  return (
    <Pressable disabled={!request || !nonce} onPress={() => promptAsync().catch((err) => onError(String(err)))}>
      <Text>Sign in with Google</Text>
    </Pressable>
  );
}
