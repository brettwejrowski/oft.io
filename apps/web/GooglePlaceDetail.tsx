import { useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text } from "react-native";
import { ArrowSquareOut, Plus, X } from "phosphor-react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";
import type { GooglePlaceResult } from "./places";
import { colors, fonts, radius, spacing, tracking } from "./theme";

export interface GooglePlaceDetailProps {
  place: GooglePlaceResult | null;
  communityId: string;
  communityName: string;
  user: PublicUser | null;
  onClose: () => void;
  onAdded: () => void;
}

// Opens when a "google" kind marker is tapped - a live Places search result,
// not one of our own Listings, so no votes/comments (see ListingDetail.tsx
// for that richer pattern). Just enough to identify the place and offer to
// add it to the community.
export default function GooglePlaceDetail({ place, communityId, communityName, user, onClose, onAdded }: GooglePlaceDetailProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!place) return null;

  const mapsUrl = `https://www.google.com/maps/place/?q=place_id:${place.id}`;

  const addToCommunity = () => {
    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({
        placeId: place.id,
        name: place.name,
        address: place.address,
        lat: place.lat,
        lng: place.lng,
        communityIds: [communityId],
      })
      .then(() => {
        onClose();
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.panel} onPress={() => {}}>
          <Pressable style={styles.closeButton} onPress={onClose} hitSlop={8}>
            <X size={18} weight="bold" color={colors.ink600} />
          </Pressable>
          <Text style={styles.title}>{place.name}</Text>
          {place.address && <Text style={styles.address}>{place.address}</Text>}
          <Pressable onPress={() => Linking.openURL(mapsUrl)} style={styles.mapsLink}>
            <Text style={styles.mapsLinkText}>View on Google Maps</Text>
            <ArrowSquareOut size={14} weight="bold" color={colors.brandTerracottaDeep} />
          </Pressable>

          {error && <Text style={styles.error}>{error}</Text>}

          {user ? (
            <Pressable style={styles.addButton} onPress={addToCommunity} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color={colors.surfaceCard} />
              ) : (
                <>
                  <Plus size={16} weight="bold" color={colors.surfaceCard} />
                  <Text style={styles.addButtonText}>Add to {communityName}</Text>
                </>
              )}
            </Pressable>
          ) : (
            <Text style={styles.loginHint}>Log in to add this place</Text>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(51,44,38,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  panel: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surfaceCard,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.ink900,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  closeButton: {
    position: "absolute",
    top: spacing.lg,
    right: spacing.lg,
  },
  title: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 20,
    color: colors.ink900,
    paddingRight: spacing.lg,
  },
  address: {
    fontFamily: fonts.body,
    color: colors.ink600,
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
  addButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    backgroundColor: colors.brandTerracotta,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  addButtonText: {
    fontFamily: fonts.bodySemibold,
    color: colors.surfaceCard,
    fontSize: 15,
  },
  loginHint: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
  },
});
