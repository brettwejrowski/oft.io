import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import type { GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing, tracking } from "./theme";

// Matches ListingDetail's own sidebar chrome (same clearance/width) so the
// two read as one "info box" that just has two states, not two different
// UI languages - see [slug].tsx's handleMarkerPress for which one a given
// search-result pin click opens.
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 380;

export interface SearchResultDetailProps {
  // null when nothing's open - same convention as ListingDetail's
  // `listing` prop.
  result: GooglePlaceResult | null;
  communityId: string;
  communityName: string;
  user: PublicUser | null;
  onClose: () => void;
  // Fires once the place is actually saved - the page swaps straight into
  // ListingDetail for the new Listing so voting/commenting is immediately
  // available, same as if the pin had already been a saved match.
  onAdded: (listing: ListingWithLocation) => void;
}

// Opens for a search-result pin that ISN'T already a saved Listing here
// (see Map.types.ts's `isSavedMatch`) - the "easily add this" half of the
// info box; the "already saved, vote/comment" half is just ListingDetail
// itself, reused as-is once a match is found.
export default function SearchResultDetail({ result, communityId, communityName, user, onClose, onAdded }: SearchResultDetailProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSubmitting(false);
    setError(null);
  }, [result]);

  if (!result) return null;

  const add = () => {
    if (!user) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: result.id,
        name: result.name,
        address: result.address,
        lat: result.lat,
        lng: result.lng,
        communityIds: [communityId],
      })
      .then(({ location, listings }) => onAdded({ ...listings[0], location }))
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  };

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{result.name}</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      {result.address && <Text style={styles.address}>{result.address}</Text>}

      <Text style={styles.meta}>Not yet on oft.io.</Text>

      {error && <Text style={styles.error}>{error}</Text>}

      {user ? (
        <Pressable style={[styles.submit, submitting && styles.submitDisabled]} onPress={add} disabled={submitting}>
          {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add to {communityName}</Text>}
        </Pressable>
      ) : (
        <Text style={styles.loginHint}>Log in to add it</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: SIDEBAR_WIDTH,
    maxWidth: "100%",
    backgroundColor: colors.surfaceCard,
    borderLeftWidth: 1,
    borderLeftColor: colors.surfaceBorder,
    paddingTop: HEADER_CLEARANCE,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: -4, height: 0 },
    elevation: 6,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  title: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 20,
    color: colors.ink900,
    flexShrink: 1,
  },
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
    marginTop: spacing.md,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    marginTop: spacing.sm,
  },
  submit: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    marginTop: spacing.lg,
  },
  submitDisabled: {
    opacity: 0.6,
  },
  submitText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 15,
  },
  loginHint: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
    marginTop: spacing.lg,
  },
});
