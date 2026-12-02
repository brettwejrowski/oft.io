import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { trpc } from "./trpc";

// Smoke test: proves the tRPC client is correctly typed end-to-end against
// the running @oft/api dev server, not a real feature screen. `communities`
// is inferred entirely from trpc.community.search.query - no hand-written
// type here.
export default function App() {
  const [communities, setCommunities] = useState<Awaited<ReturnType<typeof trpc.community.search.query>>>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trpc.community.search.query({ query: "" }).then(setCommunities).catch((err) => setError(String(err)));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Communities (live from @oft/api)</Text>
      {error && <Text style={styles.error}>{error}</Text>}
      <FlatList
        data={communities}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name}>{item.name}</Text>
            {item.description && <Text>{item.description}</Text>}
          </View>
        )}
      />
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
    paddingTop: 60,
    paddingHorizontal: 16,
  },
  heading: {
    fontSize: 18,
    fontWeight: "600",
    marginBottom: 12,
  },
  row: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  name: {
    fontWeight: "600",
  },
  error: {
    color: "red",
    marginBottom: 12,
  },
});
