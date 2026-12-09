import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { UserCircle } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { colors, fonts, radius, spacing } from "./theme";
import { NativeGoogleSignInButton, setStoredToken } from "./nativeAuth";

export interface AuthButtonProps {
  user: PublicUser | null;
  onAuthChange: (user: PublicUser | null) => void;
  // "icon" (default) is the small header avatar + floating dropdown this
  // was originally built for. "inline" drops the dropdown entirely and
  // renders the name/log-out directly in place - for NavSidebar, where
  // the dropdown's own fixed top-right positioning (built assuming it's
  // always anchored to a header's corner) would float in the wrong place
  // entirely now that this button can sit inside a full-height panel.
  variant?: "icon" | "inline";
}

// Same fallback pattern as trpc.ts, duplicated locally rather than
// imported - trpc.ts is off-limits while SaveSpotFlow.tsx/ListingDetail.tsx
// are being built in parallel, to avoid colliding on shared files.
const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";
const GOOGLE_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
// Native's own client id lives in nativeAuth.ts, which owns the rest of
// the native sign-in flow (its component already no-ops when this is unset).
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

// Minimal ambient typing for the one Google Identity Services surface we
// use - there's no @types package for this API (it's distinct from the
// Maps JS API that @types/google.maps covers).
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }) => void;
          renderButton: (parent: HTMLElement, options: { theme?: string; size?: string }) => void;
        };
      };
    };
  }
}

type AuthResponse = { user: PublicUser; token: string };

async function postAuth(path: string, body: unknown): Promise<PublicUser> {
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Request failed: ${res.status}`);
  }
  const data = (await res.json()) as AuthResponse;
  return data.user;
}

let gsiScriptPromise: Promise<void> | null = null;
function loadGoogleIdentityScript(): Promise<void> {
  if (gsiScriptPromise) return gsiScriptPromise;
  gsiScriptPromise = new Promise((resolve, reject) => {
    if (typeof document === "undefined") return reject(new Error("Google Identity Services requires a DOM (web only)"));
    if (document.getElementById("google-identity-script")) return resolve();
    const script = document.createElement("script");
    script.id = "google-identity-script";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Failed to load Google Identity Services"));
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

// Real "Sign in with Google" button, rendered only when
// EXPO_PUBLIC_GOOGLE_CLIENT_ID is configured. Web only - native Google
// Sign-In (e.g. expo-auth-session) is out of scope for now.
function GoogleSignInButton({
  onSignedIn,
  onError,
}: {
  onSignedIn: (user: PublicUser) => void;
  onError: (message: string) => void;
}) {
  // A plain RefObject<View> doesn't satisfy View's ref prop type on this
  // RN version; a callback ref sidesteps that while still letting us reach
  // the underlying DOM node react-native-web hands back on web.
  const containerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || !GOOGLE_CLIENT_ID) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled) return;
        // On web, react-native-web forwards a View's ref to its underlying
        // DOM node - this is the one place we reach past RN's abstraction
        // to hand that node to Google's own (DOM-based) render call.
        const node = containerRef.current;
        if (!node || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => {
            postAuth("/auth/google", { idToken: response.credential })
              .then(onSignedIn)
              .catch((err) => onError(String(err)));
          },
        });
        window.google.accounts.id.renderButton(node, { theme: "outline", size: "medium" });
      })
      .catch((err) => onError(String(err)));

    return () => {
      cancelled = true;
    };
  }, [onSignedIn, onError]);

  return (
    <View
      ref={(instance) => {
        containerRef.current = instance as unknown as HTMLElement | null;
      }}
    />
  );
}

export default function AuthButton({ user, onAuthChange, variant = "icon" }: AuthButtonProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const logOut = (onDone: () => void) => {
    fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" })
      .then(() => (Platform.OS === "web" ? Promise.resolve() : setStoredToken(null)))
      .then(() => {
        onDone();
        onAuthChange(null);
      })
      .catch((err) => setError(String(err)));
  };

  if (user) {
    if (variant === "inline") {
      return (
        <View style={styles.inlineAccount}>
          <Text style={styles.inlineName}>{user.displayName}</Text>
          <Pressable onPress={() => logOut(() => {})}>
            <Text style={styles.menuLogout}>Log out</Text>
          </Pressable>
          {error && <Text style={styles.error}>{error}</Text>}
        </View>
      );
    }
    return (
      <>
        <Pressable style={styles.avatarButton} onPress={() => setMenuOpen(true)}>
          <UserCircle size={26} weight="bold" color={colors.ink900} />
        </Pressable>
        <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
          <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
            <View style={styles.menu}>
              <Text style={styles.menuName}>{user.displayName}</Text>
              <Pressable onPress={() => logOut(() => setMenuOpen(false))}>
                <Text style={styles.menuLogout}>Log out</Text>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      </>
    );
  }

  if (Platform.OS === "web" && GOOGLE_CLIENT_ID) {
    return (
      <View>
        <GoogleSignInButton onSignedIn={onAuthChange} onError={setError} />
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  if (Platform.OS !== "web" && GOOGLE_IOS_CLIENT_ID) {
    return (
      <View>
        <NativeGoogleSignInButton onSignedIn={onAuthChange} onError={setError} />
        {error && <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  // Dev-only fallback - no Google Client ID configured yet. Mirrors the
  // server's own devMintUser escape hatch (disabled when NODE_ENV=production).
  return (
    <View style={styles.devForm}>
      <TextInput style={styles.devInput} placeholder="name" value={name} onChangeText={setName} autoCapitalize="none" />
      <TextInput style={styles.devInput} placeholder="email" value={email} onChangeText={setEmail} autoCapitalize="none" />
      <Pressable
        style={[styles.devButton, (submitting || !email.trim() || !name.trim()) && styles.devButtonDisabled]}
        disabled={submitting || !email.trim() || !name.trim()}
        onPress={() => {
          setSubmitting(true);
          setError(null);
          postAuth("/auth/dev", { email, name })
            .then(onAuthChange)
            .catch((err) => setError(String(err)))
            .finally(() => setSubmitting(false));
        }}
      >
        {submitting ? <ActivityIndicator size="small" color={colors.surfaceCard} /> : <Text style={styles.devButtonText}>Dev log in</Text>}
      </Pressable>
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  menuBackdrop: {
    flex: 1,
  },
  menu: {
    position: "absolute",
    top: 56,
    right: spacing.lg,
    minWidth: 160,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card - 4,
    padding: spacing.md,
    gap: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  menuName: {
    fontFamily: fonts.body,
    fontSize: 14,
    color: colors.ink900,
  },
  menuLogout: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.brandTerracottaDeep,
  },
  inlineAccount: {
    gap: spacing.xs,
  },
  inlineName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  devForm: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
  },
  devInput: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink900,
    width: 100,
    outlineWidth: 0,
  },
  devButton: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm - 1,
  },
  devButtonDisabled: {
    opacity: 0.5,
  },
  devButtonText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 13,
  },
  error: {
    color: colors.voteDown,
    fontFamily: fonts.body,
    fontSize: 12,
  },
});
