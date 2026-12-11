import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ArrowSquareOut, MagnifyingGlass, MapPin } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { fetchPlaceDetails, reverseGeocodePlace, searchPlacesByText, type GooglePlaceResult } from "./places";
import CommunityPill from "./CommunityPill";
import { colors, fonts, radius, spacing } from "./theme";

export interface AddLocationModalCommunity {
  id: string;
  name: string;
}

export interface AddLocationModalProps {
  visible: boolean;
  onClose: () => void;
  // The full catalog to choose from - which ones start checked depends on
  // where "Add a location" was opened from (CreateMenu decides that), but
  // the selection itself is always editable here.
  communities: AddLocationModalCommunity[];
  initialCommunityIds: string[];
  center: { lat: number; lng: number };
  user: PublicUser | null;
  onAdded: () => void;
  // Coordinates (and, if the tap landed on a Google POI icon, its
  // placeId) from a map tap while this component had the user "pick a
  // spot on the map" (see onRequestPickOnMap) - a fresh object each time so
  // the effect below naturally re-fires on every pick, even to the same
  // location. Owned by the parent since the map lives there, not in here.
  pickedCoords?: { lat: number; lng: number; placeId?: string } | null;
  // Fired when the user chooses "Pick a spot on the map" from the search
  // view - the parent puts the map into pick mode and is expected to feed
  // the result back via pickedCoords. This component closes itself so the
  // real map underneath is tappable. Omitted entirely where no map is
  // close enough at hand to make picking on it sensible (e.g. a second
  // "+" that shares a page with another one that already owns picking) -
  // the option is hidden rather than left as a dead link.
  onRequestPickOnMap?: () => void;
}

const DEBOUNCE_MS = 300;

type Mode = "search" | "manual";

// Fully controlled (visibility and all) rather than owning its own FAB -
// CreateMenu is what decides when this opens, since "Add a location" is
// one of two options behind a single "+" now, not a dedicated button.
export default function AddLocationModal({
  visible,
  onClose,
  communities,
  initialCommunityIds,
  center,
  user,
  onAdded,
  pickedCoords,
  onRequestPickOnMap,
}: AddLocationModalProps) {
  const [mode, setMode] = useState<Mode>("search");
  const [selectedIds, setSelectedIds] = useState<string[]>(initialCommunityIds);

  // Search path state.
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState<GooglePlaceResult | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [confirmDescription, setConfirmDescription] = useState("");

  // Manual-entry path state (also used, pre-filled, after a map pick). Lat/
  // lng are never shown as fields - they're always either the tapped map
  // coordinates or (when entering manually with no pin) the map's current
  // center, recorded silently.
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [googleMapsUri, setGoogleMapsUri] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetSearchAndManual = useCallback(() => {
    setMode("search");
    setQuery("");
    setSuggestions([]);
    setConfirming(null);
    setConfirmName("");
    setConfirmDescription("");
    setName("");
    setAddress("");
    setDescription("");
    setLat("");
    setLng("");
    setGoogleMapsUri(null);
    setResolving(false);
    setError(null);
  }, []);

  // Re-seed the selection (and, unless a map pick is already in flight,
  // the search/manual fields) every time this opens - the same instance
  // gets reused across opens with different contextual defaults.
  useEffect(() => {
    if (!visible) return;
    setSelectedIds(initialCommunityIds);
    if (!pickedCoords) resetSearchAndManual();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!query.trim() || confirming) {
      setSuggestions([]);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(() => {
      searchPlacesByText(query, center)
        .then(setSuggestions)
        .catch((err) => setError(String(err)))
        .finally(() => setSearching(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query, center, confirming]);

  // Switches into manual mode, pre-filled, whenever the parent reports a
  // fresh map tap from "pick a spot on the map" (CreateMenu is what
  // re-opens this modal for it) - then resolve what's actually there: a
  // POI click carries a placeId, so fetch its real name/address/Google
  // Maps link directly; a blank-map tap only has coordinates, so
  // reverse-geocode an address and take a best guess at a name.
  useEffect(() => {
    if (!pickedCoords) return;
    setMode("manual");
    setQuery("");
    setSuggestions([]);
    setConfirming(null);
    setConfirmName("");
    setConfirmDescription("");
    setName("");
    setAddress("");
    setDescription("");
    setGoogleMapsUri(null);
    setError(null);
    setLat(String(pickedCoords.lat));
    setLng(String(pickedCoords.lng));
    setResolving(true);

    const resolved = pickedCoords.placeId
      ? fetchPlaceDetails(pickedCoords.placeId).then((details) => {
          if (!details) return;
          setName(details.name);
          setAddress(details.address ?? "");
          setGoogleMapsUri(details.googleMapsUri);
        })
      : reverseGeocodePlace(pickedCoords.lat, pickedCoords.lng).then(({ name: guessedName, address: guessedAddress }) => {
          if (guessedAddress) setAddress(guessedAddress);
          if (guessedName) setName(guessedName);
        });
    resolved.finally(() => setResolving(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedCoords]);

  const close = useCallback(() => {
    onClose();
    resetSearchAndManual();
  }, [onClose, resetSearchAndManual]);

  const pickOnMap = useCallback(() => {
    onClose();
    onRequestPickOnMap?.();
  }, [onClose, onRequestPickOnMap]);

  const toggleCommunity = useCallback((id: string) => {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }, []);

  // Entering manual mode without a map pick (straight from "Enter it
  // manually") still needs some coordinates to record silently - the
  // map's current center is the best guess available.
  const enterManual = useCallback(() => {
    setLat(String(center.lat));
    setLng(String(center.lng));
    setMode("manual");
  }, [center]);

  const confirmSearchResult = useCallback(() => {
    const trimmedName = confirmName.trim();
    if (!confirming || selectedIds.length === 0 || !trimmedName) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: confirming.id,
        name: trimmedName,
        address: confirming.address,
        lat: confirming.lat,
        lng: confirming.lng,
        communityIds: selectedIds,
        description: confirmDescription.trim() || undefined,
      })
      .then(() => {
        close();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [confirming, confirmName, confirmDescription, selectedIds, close, onAdded]);

  const canSubmitManual = name.trim() !== "" && lat.trim() !== "" && lng.trim() !== "" && selectedIds.length > 0;
  const canSubmitSearch = confirmName.trim() !== "" && selectedIds.length > 0;

  const submitManual = useCallback(() => {
    const latNum = Number(lat);
    const lngNum = Number(lng);
    if (Number.isNaN(latNum) || Number.isNaN(lngNum)) {
      setError("Latitude/longitude must be numbers");
      return;
    }
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: `manual:${crypto.randomUUID()}`,
        name: name.trim(),
        address: address.trim() || null,
        lat: latNum,
        lng: lngNum,
        googleMapsUrl: googleMapsUri ?? undefined,
        communityIds: selectedIds,
        description: description.trim() || undefined,
      })
      .then(() => {
        close();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [name, address, description, lat, lng, googleMapsUri, selectedIds, close, onAdded]);

  const communityPicker = (
    <View style={styles.communityRow}>
      {communities.map((c) => (
        <CommunityPill key={c.id} name={c.name} selected={selectedIds.includes(c.id)} onPress={() => toggleCommunity(c.id)} />
      ))}
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
          {!user ? (
            <Text style={styles.title}>Log in to add a place.</Text>
          ) : mode === "search" ? (
            confirming ? (
              <>
                <Text style={styles.title}>Add a place</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Name"
                  placeholderTextColor={colors.ink300}
                  value={confirmName}
                  onChangeText={setConfirmName}
                />
                {confirming.address && <Text style={styles.address}>{confirming.address}</Text>}
                <TextInput
                  style={styles.descriptionInput}
                  placeholder="Description (optional)"
                  placeholderTextColor={colors.ink300}
                  value={confirmDescription}
                  onChangeText={setConfirmDescription}
                  multiline
                />
                {communityPicker}
                {error && <Text style={styles.error}>{error}</Text>}
                <View style={styles.confirmRow}>
                  <Pressable onPress={() => setConfirming(null)}>
                    <Text style={styles.link}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.submit, !canSubmitSearch && styles.submitDisabled]}
                    disabled={submitting || !canSubmitSearch}
                    onPress={confirmSearchResult}
                  >
                    {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add</Text>}
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.title}>Add a place</Text>
                {communityPicker}
                <View style={styles.searchRow}>
                  <MagnifyingGlass size={16} weight="bold" color={colors.ink300} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Search for a place..."
                    placeholderTextColor={colors.ink300}
                    value={query}
                    onChangeText={setQuery}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  {searching && <ActivityIndicator size="small" color={colors.brandTerracotta} />}
                </View>
                {suggestions.length > 0 && (
                  <View style={styles.suggestions}>
                    {suggestions.map((s) => (
                      <Pressable
                        key={s.id}
                        style={styles.suggestionRow}
                        onPress={() => {
                          setConfirming(s);
                          setConfirmName(s.name);
                        }}
                      >
                        <Text style={styles.suggestionName}>{s.name}</Text>
                        {s.address && (
                          <Text style={styles.suggestionAddress} numberOfLines={1}>
                            {s.address}
                          </Text>
                        )}
                      </Pressable>
                    ))}
                  </View>
                )}
                {error && <Text style={styles.error}>{error}</Text>}
                <View style={styles.modeLinks}>
                  {onRequestPickOnMap && (
                    <Pressable onPress={pickOnMap} style={styles.modeLink}>
                      <MapPin size={14} weight="bold" color={colors.brandTerracottaDeep} />
                      <Text style={styles.link}>Pick a spot on the map</Text>
                    </Pressable>
                  )}
                  <Pressable onPress={enterManual}>
                    <Text style={styles.link}>Enter it manually</Text>
                  </Pressable>
                </View>
              </>
            )
          ) : (
            <>
              <Text style={styles.title}>Add a place</Text>
              {communityPicker}
              {resolving && (
                <View style={styles.resolvingRow}>
                  <ActivityIndicator size="small" color={colors.brandTerracotta} />
                  <Text style={styles.resolvingText}>Looking up this spot...</Text>
                </View>
              )}
              <TextInput
                style={styles.input}
                placeholder="Name"
                placeholderTextColor={colors.ink300}
                value={name}
                onChangeText={setName}
              />
              <TextInput
                style={styles.input}
                placeholder="Address (optional)"
                placeholderTextColor={colors.ink300}
                value={address}
                onChangeText={setAddress}
              />
              <TextInput
                style={styles.descriptionInput}
                placeholder="Description (optional)"
                placeholderTextColor={colors.ink300}
                value={description}
                onChangeText={setDescription}
                multiline
              />
              {googleMapsUri && (
                <Pressable style={styles.mapsLink} onPress={() => Linking.openURL(googleMapsUri)}>
                  <ArrowSquareOut size={13} weight="bold" color={colors.brandTerracottaDeep} />
                  <Text style={styles.link}>View on Google Maps</Text>
                </Pressable>
              )}
              {error && <Text style={styles.error}>{error}</Text>}
              <Pressable
                style={[styles.submit, !canSubmitManual && styles.submitDisabled]}
                disabled={!canSubmitManual || submitting}
                onPress={submitManual}
              >
                {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add</Text>}
              </Pressable>
              <Pressable onPress={() => setMode("search")}>
                <Text style={styles.link}>Search instead</Text>
              </Pressable>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(51,44,38,0.3)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  panel: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    padding: spacing.lg + 4,
    gap: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 18,
    color: colors.ink900,
  },
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
    fontSize: 13,
  },
  communityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  // A secondary, optional field (same base look as `input`) - just taller
  // and top-aligned for its multiline text.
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
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink900,
    outlineWidth: 0,
  },
  suggestions: {
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.input,
    overflow: "hidden",
  },
  suggestionRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  suggestionName: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  suggestionAddress: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  modeLinks: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  modeLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  resolvingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
  },
  resolvingText: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: colors.ink600,
  },
  mapsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  link: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracottaDeep,
    fontSize: 13,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
  confirmRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.xs,
  },
  submit: {
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    marginTop: spacing.xs,
  },
  submitDisabled: {
    opacity: 0.5,
  },
  submitText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 15,
  },
});
