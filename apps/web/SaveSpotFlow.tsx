import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import type { PublicUser } from "@oft/api";
import { trpc } from "./trpc";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;
type PlaceSuggestion = Awaited<ReturnType<typeof trpc.location.search.query>>[number];

export interface SaveSpotFlowProps {
  user: PublicUser | null;
  communities: Communities;
  onSaved?: () => void;
}

const DEBOUNCE_MS = 300;

// "Save this spot" (GLOSSARY.md / ADR-0001): find-or-add a Location, tag
// it into 1+ Communities. Renders as a "+ Save this spot" entry point
// below the main search bar (App.tsx).
export default function SaveSpotFlow({ user, communities, onSaved }: SaveSpotFlowProps) {
  const [open, setOpen] = useState(false);
  const [placeQuery, setPlaceQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);

  // The place actually being saved - either picked from a suggestion, or
  // built manually when nothing matches (location.search is currently
  // backed only by existing seeded Locations, not real Google Places
  // Autocomplete - see ADR-0001/Q8).
  const [selected, setSelected] = useState<PlaceSuggestion | null>(null);
  const [manualName, setManualName] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [manualLat, setManualLat] = useState("");
  const [manualLng, setManualLng] = useState("");

  const [communityIds, setCommunityIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setOpen(false);
    setPlaceQuery("");
    setSuggestions([]);
    setSelected(null);
    setManualName("");
    setManualAddress("");
    setManualLat("");
    setManualLng("");
    setCommunityIds(new Set());
    setError(null);
  }, []);

  const handlePlaceQueryChange = useCallback((text: string) => {
    setPlaceQuery(text);
    setSelected(null);
    if (!text.trim()) {
      setSuggestions([]);
      return;
    }
    setSearching(true);
    const timeout = setTimeout(() => {
      trpc.location.search
        .query({ query: text })
        .then(setSuggestions)
        .catch(() => setSuggestions([]))
        .finally(() => setSearching(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, []);

  const toggleCommunity = useCallback((id: string) => {
    setCommunityIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const useMyLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setManualLat(String(pos.coords.latitude));
        setManualLng(String(pos.coords.longitude));
      },
      () => {
        /* ignore - geolocation is a convenience, not required */
      },
    );
  }, []);

  const canSubmit =
    communityIds.size > 0 &&
    (selected !== null || (manualName.trim() !== "" && manualLat.trim() !== "" && manualLng.trim() !== ""));

  const handleSubmit = useCallback(() => {
    if (!canSubmit) return;

    let place: { placeId: string; name: string; address: string | null; lat: number; lng: number };
    if (selected) {
      place = selected;
    } else {
      const lat = Number(manualLat);
      const lng = Number(manualLng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) {
        setError("Latitude/longitude must be numbers");
        return;
      }
      // Synthetic stand-in placeId for manually-entered places - real
      // Google Places integration (ADR-0001/Q8) will supply a real one.
      place = { placeId: `manual:${crypto.randomUUID()}`, name: manualName.trim(), address: manualAddress.trim() || null, lat, lng };
    }

    setSubmitting(true);
    setError(null);
    trpc.location.create
      .mutate({ ...place, communityIds: [...communityIds] })
      .then(() => {
        reset();
        onSaved?.();
      })
      .catch((err) => setError(String(err)))
      .finally(() => setSubmitting(false));
  }, [canSubmit, selected, manualName, manualAddress, manualLat, manualLng, communityIds, reset, onSaved]);

  if (!open) {
    return (
      <Pressable style={styles.openButton} onPress={() => setOpen(true)}>
        <Text style={styles.openButtonText}>+ Save this spot</Text>
      </Pressable>
    );
  }

  if (!user) {
    return (
      <View style={styles.panel}>
        <Text style={styles.muted}>Log in to save a spot.</Text>
        <Pressable onPress={() => setOpen(false)}>
          <Text style={styles.link}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.panel}>
      <TextInput
        style={styles.input}
        placeholder="Search for a place..."
        value={placeQuery}
        onChangeText={handlePlaceQueryChange}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {searching && <ActivityIndicator style={styles.spinner} />}

      {suggestions.length > 0 && !selected && (
        <View style={styles.suggestions}>
          {suggestions.map((s) => (
            <Pressable key={s.placeId} style={styles.suggestionRow} onPress={() => setSelected(s)}>
              <Text style={styles.name}>{s.name}</Text>
              {s.address && <Text style={styles.muted}>{s.address}</Text>}
            </Pressable>
          ))}
        </View>
      )}

      {selected ? (
        <View style={styles.selectedRow}>
          <Text style={styles.name}>Selected: {selected.name}</Text>
          <Pressable onPress={() => setSelected(null)}>
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.manualForm}>
          <Text style={styles.muted}>No match? Add it manually:</Text>
          <TextInput style={styles.input} placeholder="Name" value={manualName} onChangeText={setManualName} />
          <TextInput style={styles.input} placeholder="Address (optional)" value={manualAddress} onChangeText={setManualAddress} />
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.half]}
              placeholder="Latitude"
              value={manualLat}
              onChangeText={setManualLat}
              keyboardType="numeric"
            />
            <TextInput
              style={[styles.input, styles.half]}
              placeholder="Longitude"
              value={manualLng}
              onChangeText={setManualLng}
              keyboardType="numeric"
            />
          </View>
          <Pressable onPress={useMyLocation}>
            <Text style={styles.link}>Use my current location</Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.subheading}>Add to communities</Text>
      {communities.map((c) => {
        const checked = communityIds.has(c.id);
        return (
          <Pressable key={c.id} style={styles.checkboxRow} onPress={() => toggleCommunity(c.id)}>
            <View style={[styles.checkbox, checked && styles.checkboxChecked]} />
            <Text>{c.name}</Text>
          </Pressable>
        );
      })}

      {error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.actions}>
        <Pressable onPress={reset}>
          <Text style={styles.link}>Cancel</Text>
        </Pressable>
        <Pressable
          style={[styles.submitButton, (!canSubmit || submitting) && styles.submitButtonDisabled]}
          onPress={handleSubmit}
          disabled={!canSubmit || submitting}
        >
          <Text style={styles.submitButtonText}>{submitting ? "Saving..." : "Save"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  openButton: {
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
  },
  openButtonText: {
    fontWeight: "600",
  },
  panel: {
    marginTop: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 8,
    gap: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  half: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  spinner: {
    marginVertical: 4,
  },
  suggestions: {
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 8,
  },
  suggestionRow: {
    padding: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  selectedRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  manualForm: {
    gap: 8,
  },
  subheading: {
    fontSize: 13,
    fontWeight: "600",
    color: "#555",
    marginTop: 4,
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
  },
  checkbox: {
    width: 16,
    height: 16,
    borderWidth: 1,
    borderColor: "#999",
    borderRadius: 3,
  },
  checkboxChecked: {
    backgroundColor: "#333",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 8,
  },
  submitButton: {
    backgroundColor: "#333",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  submitButtonDisabled: {
    opacity: 0.4,
  },
  submitButtonText: {
    color: "#fff",
    fontWeight: "600",
  },
  name: {
    fontWeight: "600",
  },
  muted: {
    color: "#888",
    fontSize: 12,
  },
  link: {
    color: "#06c",
  },
  error: {
    color: "red",
  },
});
