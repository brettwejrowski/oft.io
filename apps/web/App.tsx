import { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { trpc } from "./trpc";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;
type SearchResult = Awaited<ReturnType<typeof trpc.search.combine.query>>;

const DEBOUNCE_MS = 300;

// The "I'm looking for..." flagship feature (Q5/GLOSSARY): free text like
// "dive bars with smash burgers" resolves to an intersection of those two
// Communities' Listings; "x or y" resolves to a union. Below the search
// box, an empty query falls back to browsing all Communities.
export default function App() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [communities, setCommunities] = useState<Communities>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trpc.community.search.query({ query: "" }).then(setCommunities).catch((err) => setError(String(err)));
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResult(null);
      setError(null);
      return;
    }
    setLoading(true);
    const timeout = setTimeout(() => {
      trpc.search.combine
        .query({ query })
        .then((r) => {
          setResult(r);
          setError(null);
        })
        .catch((err) => setError(String(err)))
        .finally(() => setLoading(false));
    }, DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [query]);

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>oft.io</Text>
      <TextInput
        style={styles.input}
        placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {loading && <ActivityIndicator style={styles.spinner} />}
      {error && <Text style={styles.error}>{error}</Text>}

      {result ? (
        <>
          <Text style={styles.subheading}>
            {result.op === "intersection" ? "Intersection" : "Union"} of{" "}
            {result.communities.map((c) => c.name).join(result.op === "intersection" ? " + " : " or ") || "(no match)"}
          </Text>
          <FlatList
            data={result.listings}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={styles.row}>
                <Text style={styles.name}>{item.location.name}</Text>
                {item.location.address && <Text>{item.location.address}</Text>}
                <Text style={styles.meta}>score: {item.score}</Text>
              </View>
            )}
            ListEmptyComponent={<Text style={styles.meta}>No places match yet.</Text>}
          />
        </>
      ) : (
        <>
          <Text style={styles.subheading}>Browse communities</Text>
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
        </>
      )}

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
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 16,
  },
  subheading: {
    fontSize: 14,
    fontWeight: "600",
    color: "#555",
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  spinner: {
    marginTop: 12,
  },
  row: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  name: {
    fontWeight: "600",
  },
  meta: {
    color: "#888",
    fontSize: 12,
  },
  error: {
    color: "red",
    marginTop: 12,
  },
});
