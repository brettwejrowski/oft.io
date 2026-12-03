import { useCallback, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";

export interface AddLocationModalProps {
  communityId: string;
  communityName: string;
  user: PublicUser | null;
  onAdded: () => void;
}

// The "+" button (per the community-page sketch): manual entry for when a
// place doesn't turn up in PlaceSearchBar's Google search. Generates a
// synthetic placeId (manual:<uuid>) since there's no real Google place_id
// for a hand-entered place - same stand-in ADR-0001/Q8 already documents.
export default function AddLocationModal({ communityId, communityName, user, onAdded }: AddLocationModalProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setName("");
    setAddress("");
    setLat("");
    setLng("");
    setError(null);
  }, []);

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

  const canSubmit = name.trim() !== "" && lat.trim() !== "" && lng.trim() !== "";

  const submit = useCallback(() => {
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
        reset();
        setOpen(false);
        onAdded();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [name, address, lat, lng, communityId, reset, onAdded]);

  return (
    <>
      <Pressable style={styles.fab} onPress={() => setOpen(true)}>
        <Text style={styles.fabIcon}>+</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.panel} onPress={(e) => e.stopPropagation()}>
            {user ? (
              <>
                <Text style={styles.title}>Add a place to {communityName}</Text>
                <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} />
                <TextInput style={styles.input} placeholder="Address (optional)" value={address} onChangeText={setAddress} />
                <View style={styles.row}>
                  <TextInput
                    style={[styles.input, styles.half]}
                    placeholder="Latitude"
                    value={lat}
                    onChangeText={setLat}
                    keyboardType="numeric"
                  />
                  <TextInput
                    style={[styles.input, styles.half]}
                    placeholder="Longitude"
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
                  style={[styles.submit, !canSubmit && styles.submitDisabled]}
                  disabled={!canSubmit || submitting}
                  onPress={submit}
                >
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>Add</Text>}
                </Pressable>
              </>
            ) : (
              <Text style={styles.title}>Log in to add a place.</Text>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  fab: {
    width: 52,
    height: 52,
    borderRadius: 999,
    backgroundColor: "#222",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  fabIcon: {
    color: "#fff",
    fontSize: 26,
    fontWeight: "600",
    lineHeight: 28,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.3)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  panel: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  half: {
    flex: 1,
  },
  link: {
    color: "#0a66c2",
    fontWeight: "600",
    fontSize: 13,
  },
  error: {
    color: "red",
    fontSize: 13,
  },
  submit: {
    backgroundColor: "#222",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  submitDisabled: {
    opacity: 0.5,
  },
  submitText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 15,
  },
});
