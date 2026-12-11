import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ArrowSquareOut, X } from "phosphor-react-native";
import type { ListingWithLocation, PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { fetchPlaceDetails, type GooglePlaceResult } from "./places";
import LoginPrompt from "./LoginPrompt";
import CommunityPill from "./CommunityPill";
import type { AddLocationModalCommunity } from "./AddLocationModal";
import { useIsMobileWidth } from "./responsive";
import { colors, fonts, radius, spacing, tracking } from "./theme";

// Matches ListingDetail's own sidebar chrome (same clearance/width) so the
// two read as one "info box" that just has two states, not two different
// UI languages - see [slug].tsx's handleMarkerPress for which one a given
// search-result pin click opens.
const HEADER_CLEARANCE = 84;
const SIDEBAR_WIDTH = 380;
// Matches ListingDetail's own mobile-width override - see its comment.
const MOBILE_MARGIN = 20;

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
  const isMobile = useIsMobileWidth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [googleMapsUri, setGoogleMapsUri] = useState<string | null>(null);
  const [loginPromptVisible, setLoginPromptVisible] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([initialCommunityId]);
  // Editable, seeded from the picked result's name - mirrors
  // AddLocationModal's own confirmName for its search-confirm step, so the
  // name can be tweaked before saving instead of being locked to whatever
  // Google called it.
  const [name, setName] = useState(result?.name ?? "");
  // Optional, secondary to `name` - threaded into location.create as the
  // new Listing's starting per-community description (see
  // listing.updateDescription for editing it afterward).
  const [description, setDescription] = useState("");

  // Lazy-fetched only for this one clicked result, not for every search
  // suggestion - mirrors fetchPlaceDetails's existing use in AddLocationModal.
  // Fails quietly: a broken photo/Maps-link fetch shouldn't block adding
  // the place.
  useEffect(() => {
    setSubmitting(false);
    setError(null);
    setPhotoUrls([]);
    setGoogleMapsUri(null);
    setSelectedIds([initialCommunityId]);
    setName(result?.name ?? "");
    setDescription("");

    if (!result) return;
    let stale = false;
    fetchPlaceDetails(result.id)
      .then((details) => {
        if (stale || !details) return;
        setPhotoUrls(details.photoUrls);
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

  const trimmedName = name.trim();

  const add = () => {
    if (!user || selectedIds.length === 0 || !trimmedName) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: result.id,
        name: trimmedName,
        address: result.address,
        lat: result.lat,
        lng: result.lng,
        communityIds: selectedIds,
        description: description.trim() || undefined,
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
    <View style={[styles.panel, isMobile && styles.panelMobile]}>
      <View style={styles.headerRow}>
        <TextInput
          style={styles.titleInput}
          value={name}
          onChangeText={setName}
          placeholder="Name"
          placeholderTextColor={colors.ink300}
        />
        <Pressable onPress={onClose} hitSlop={8}>
          <X size={18} weight="bold" color={colors.ink600} />
        </Pressable>
      </View>
      {photoUrls.length === 1 && <Image source={{ uri: photoUrls[0] }} style={styles.photo} />}
      {photoUrls.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll} contentContainerStyle={styles.photoScrollContent}>
          {photoUrls.map((uri, index) => (
            <Image key={index} source={{ uri }} style={styles.photoScrollImage} />
          ))}
        </ScrollView>
      )}
      {result.address && <Text style={styles.address}>{result.address}</Text>}
      {googleMapsUri && (
        <Pressable style={styles.mapsLink} onPress={() => Linking.openURL(googleMapsUri)}>
          <ArrowSquareOut size={13} weight="bold" color={colors.brandTerracottaDeep} />
          <Text style={styles.mapsLinkText}>View on Google Maps</Text>
        </Pressable>
      )}

      <Text style={styles.meta}>Not yet on oft.io.</Text>

      <TextInput
        style={styles.descriptionInput}
        placeholder="Description (optional)"
        placeholderTextColor={colors.ink300}
        value={description}
        onChangeText={setDescription}
        multiline
      />

      {communityPicker}

      {error && <Text style={styles.error}>{error}</Text>}

      {user ? (
        <Pressable
          style={[styles.submit, (submitting || selectedIds.length === 0 || !trimmedName) && styles.submitDisabled]}
          onPress={add}
          disabled={submitting || selectedIds.length === 0 || !trimmedName}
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
  // Mobile-width override - see ListingDetail's identical panelMobile for
  // the full reasoning (this panel shares its sidebar chrome, see
  // HEADER_CLEARANCE/SIDEBAR_WIDTH above).
  panelMobile: {
    top: MOBILE_MARGIN,
    left: MOBILE_MARGIN,
    right: MOBILE_MARGIN,
    bottom: MOBILE_MARGIN,
    width: undefined,
    maxWidth: undefined,
    borderLeftWidth: 0,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.card,
    shadowOffset: { width: 0, height: 4 },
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
  // Styled close to `title` (the display heading it replaces here, since
  // this panel's name is always editable) rather than the generic form
  // `input` convention elsewhere - same approach as ListingDetail's own
  // editTitleInput for its name-edit field.
  titleInput: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 18,
    color: colors.ink900,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.sm,
    outlineWidth: 0,
    flexShrink: 1,
  },
  photo: {
    width: "100%",
    height: 160,
    borderRadius: radius.card,
    marginTop: spacing.md,
  },
  // Same footprint as `photo` above, just scrollable - only used once
  // there's more than one photo (see the render logic above).
  photoScroll: {
    marginTop: spacing.md,
  },
  photoScrollContent: {
    gap: spacing.sm,
  },
  photoScrollImage: {
    width: SIDEBAR_WIDTH - spacing.lg * 2,
    height: 160,
    borderRadius: radius.card,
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
  // A secondary, optional field - plain, no border styling beyond the
  // standard input look, matching AddLocationModal's own descriptionInput.
  descriptionInput: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
    minHeight: 60,
    textAlignVertical: "top",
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
