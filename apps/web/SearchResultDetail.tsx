import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { ArrowSquareOut, X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { fetchPlaceDetails, type GooglePlaceResult } from "./places";
import LoginPrompt from "./LoginPrompt";
import CommunityPill from "./CommunityPill";
import type { AddLocationModalCommunity } from "./AddLocationModal";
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
  communities: AddLocationModalCommunity[];
  initialCommunityId: string;
  user: PublicUser | null;
  onClose: () => void;
  // Fires once the place is actually saved - the page swaps straight into
  // ListingDetail for the new Listing so voting/commenting is immediately
  // available, same as if the pin had already been a saved match.
  onAdded: (listing: ListingWithLocation) => void;
  // Opens LoginPrompt (via the "Log in to add it" hint below) - threaded
  // in from the page, same as NavSidebar's own onAuthChange.
  onAuthChange: (user: PublicUser | null) => void;
}

// Opens for a search-result pin that ISN'T already a saved Listing here
// (see Map.types.ts's `isSavedMatch`) - the "easily add this" half of the
// info box; the "already saved, vote/comment" half is just ListingDetail
// itself, reused as-is once a match is found.
export default function SearchResultDetail({
  result,
  communities,
  initialCommunityId,
  user,
  onClose,
  onAdded,
  onAuthChange,
}: SearchResultDetailProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [googleMapsUri, setGoogleMapsUri] = useState<string | null>(null);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([initialCommunityId]);

  // Lazy-fetched only for this one clicked result, not for every search
  // suggestion - mirrors fetchPlaceDetails's existing use in AddLocationModal.
  // Fails quietly: a broken photo/Maps-link fetch shouldn't block adding
  // the place.
  useEffect(() => {
    setSubmitting(false);
    setError(null);
    setPhotoUrl(null);
    setGoogleMapsUri(null);
    setSelectedIds([initialCommunityId]);

    if (!result) return;
    let stale = false;
    fetchPlaceDetails(result.id)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrl(details.photoUrl);
        setGoogleMapsUri(details.googleMapsUri);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const toggleCommunity = useCallback((id: string) => {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }, []);

  if (!result) return null;

  const add = () => {
    if (!user || selectedIds.length === 0) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: result.id,
        name: result.name,
        address: result.address,
        lat: result.lat,
        lng: result.lng,
        communityIds: selectedIds,
      })
      .then(({ location, listings }) => {
        const matching = listings.find((l) => l.communityId === initialCommunityId) ?? listings[0];
        onAdded({ ...matching, location });
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  };

  const communityPicker = (
    <View style={styles.communityRow}>
      {communities.map((c) => (
        <CommunityPill key={c.id} name={c.name} selected={selectedIds.includes(c.id)} onPress={() => toggleCommunity(c.id)} />
      ))}
    </View>
  );

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{result.name}</Text>
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      {photoUrl && <Image source={{ uri: photoUrl }} style={styles.photo} />}
      {result.address && <Text style={styles.address}>{result.address}</Text>}
      {googleMapsUri && (
        <Pressable style={styles.mapsLink} onPress={() => Linking.openURL(googleMapsUri)}>
          <ArrowSquareOut size={13} weight="bold" color={colors.brandTerracottaDeep} />
          <Text style={styles.mapsLinkText}>View on Google Maps</Text>
        </Pressable>
      )}

      <Text style={styles.meta}>Not yet on oft.io.</Text>

      {communityPicker}

      {error && <Text style={styles.error}>{error}</Text>}

      {user ? (
        <Pressable
          style={[styles.submit, (submitting || selectedIds.length === 0) && styles.submitDisabled]}
          onPress={add}
          disabled={submitting || selectedIds.length === 0}
        >
          {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add</Text>}
        </Pressable>
      ) : (
        <View style={styles.loginAnchor}>
          <Pressable onPress={() => setLoginPromptVisible(true)}>
            <Text style={styles.loginHint}>Log in to add it</Text>
          </Pressable>
          <LoginPrompt visible={loginPromptVisible} onClose={() => setLoginPromptVisible(false)} onAuthChange={onAuthChange} />
        </View>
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
  photo: {
    width: "100%",
    height: 160,
    borderRadius: radius.card,
    marginTop: spacing.md,
  },
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
    marginTop: spacing.xs,
  },
  mapsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  mapsLinkText: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    fontSize: 13,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
    marginTop: spacing.md,
  },
  communityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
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
  loginAnchor: {
    position: "relative",
    alignSelf: "flex-start",
  },
});
