import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MagnifyingGlass, MapPin, Plus } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import { searchPlacesByText, type GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing } from "./theme";

export interface AddLocationModalProps {
  communityId: string;
  communityName: string;
  center: { lat: number; lng: number };
  user: PublicUser | null;
  onAdded: () => void;
  // Coordinates from a map tap while this component had the user "pick a
  // spot on the map" (see onRequestPickOnMap) - a fresh object each time so
  // the effect below naturally re-fires on every pick, even to the same
  // location. Owned by the parent since the map lives there, not in here.
  pickedCoords?: { lat: number; lng: number } | null;
  // Fired when the user chooses "Pick a spot on the map" from the search
  // view - the parent puts the map into pick mode and is expected to feed
  // the result back via pickedCoords. This component closes itself so the
  // real map underneath is tappable.
  onRequestPickOnMap?: () => void;
}

const DEBOUNCE_MS = 300;

type Mode = "search" | "manual";

// The "+" button (per the community-page sketch) - a single flow for
// adding a place, two paths: search Google Places by text, or pick a spot
// on the map and enter it manually. Absorbs what used to be the separate
// always-visible PlaceSearchBar.
export default function AddLocationModal({
  communityId,
  communityName,
  center,
  user,
  onAdded,
  pickedCoords,
  onRequestPickOnMap,
}: AddLocationModalProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("search");

  // Search path state.
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<GooglePlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState<GooglePlaceResult | null>(null);

  // Manual-entry path state (also used, pre-filled, after a map pick).
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetAll = useCallback(() => {
    setMode("search");
    setQuery("");
    setSuggestions([]);
    setConfirming(null);
    setName("");
    setAddress("");
    setLat("");
    setLng("");
    setError(null);
  }, []);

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

  // Reopen in manual mode, pre-filled, whenever the parent reports a fresh
  // map tap from "pick a spot on the map".
  useEffect(() => {
    if (!pickedCoords) return;
    resetAll();
    setMode("manual");
    setLat(String(pickedCoords.lat));
    setLng(String(pickedCoords.lng));
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedCoords]);

  const useMyLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(String(pos.coords.latitude));
        setLng(String(pos.coords.longitude));
      },
      () => {
        /* geolocation is a convenience, not required */
      },
    );
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    resetAll();
  }, [resetAll]);

  const pickOnMap = useCallback(() => {
    setOpen(false);
    onRequestPickOnMap?.();
  }, [onRequestPickOnMap]);

  const confirmSearchResult = useCallback(() => {
    if (!confirming) return;
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: confirming.id,
        name: confirming.name,
        address: confirming.address,
        lat: confirming.lat,
        lng: confirming.lng,
        communityIds: [communityId],
      })
      .then(() => {
        close();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [confirming, communityId, close, onAdded]);

  const canSubmitManual = name.trim() !== "" && lat.trim() !== "" && lng.trim() !== "";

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
        communityIds: [communityId],
      })
      .then(() => {
        close();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [name, address, lat, lng, communityId, close, onAdded]);

  return (
    <>
      <Pressable style={styles.fab} onPress={() => setOpen(true)}>
        <Plus size={20} weight="bold" color={colors.surfaceCard} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
            {!user ? (
              <Text style={styles.title}>Log in to add a place.</Text>
            ) : mode === "search" ? (
              confirming ? (
                <>
                  <Text style={styles.title}>Add "{confirming.name}" to {communityName}?</Text>
                  {confirming.address && <Text style={styles.address}>{confirming.address}</Text>}
                  {error && <Text style={styles.error}>{error}</Text>}
                  <View style={styles.confirmRow}>
                    <Pressable onPress={() => setConfirming(null)}>
                      <Text style={styles.link}>Cancel</Text>
                    </Pressable>
                    <Pressable style={styles.submit} disabled={submitting} onPress={confirmSearchResult}>
                      {submitting ? <ActivityIndicator color={colors.surfaceCard} /> : <Text style={styles.submitText}>Add</Text>}
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.title}>Add a place to {communityName}</Text>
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
                        <Pressable key={s.id} style={styles.suggestionRow} onPress={() => setConfirming(s)}>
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
                    <Pressable onPress={pickOnMap} style={styles.modeLink}>
                      <MapPin size={14} weight="bold" color={colors.brandTerracottaDeep} />
                      <Text style={styles.link}>Pick a spot on the map</Text>
                    </Pressable>
                    <Pressable onPress={() => setMode("manual")}>
                      <Text style={styles.link}>Enter it manually</Text>
                    </Pressable>
                  </View>
                </>
              )
            ) : (
              <>
                <Text style={styles.title}>Add a place to {communityName}</Text>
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
                <View style={styles.row}>
                  <TextInput
                    style={[styles.input, styles.half]}
                    placeholder="Latitude"
                    placeholderTextColor={colors.ink300}
                    value={lat}
                    onChangeText={setLat}
                    keyboardType="numeric"
                  />
                  <TextInput
                    style={[styles.input, styles.half]}
                    placeholder="Longitude"
                    placeholderTextColor={colors.ink300}
                    value={lng}
                    onChangeText={setLng}
                    keyboardType="numeric"
                  />
                </View>
                <Pressable onPress={useMyLocation}>
                  <Text style={styles.link}>Use my current location</Text>
                </Pressable>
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
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTerracotta,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.ink900,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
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
  row: {
    flexDirection: "row",
    gap: spacing.sm + 2,
  },
  half: {
    flex: 1,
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
