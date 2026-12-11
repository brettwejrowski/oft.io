import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { List, MagnifyingGlass, PencilSimple, Plus, WarningCircle } from "phosphor-react-native";
import type { Community, Me, PublicUser } from "@oft/api";
import { trpc } from "../trpc";
import MapView from "../Map";
import AuthButton from "../AuthButton";
import CommunityPill from "../CommunityPill";
import CreateCommunityModal from "../CreateCommunityModal";
import CreateMenu from "../CreateMenu";
import NavSidebar from "../NavSidebar";
import Wordmark from "../Wordmark";
import { forwardGeocode, reverseGeocode } from "../geocoding";
import { getLastViewport } from "../mapViewport";
import { buildCommunityNameRegex, computeGhostCompletion, hasConnector, splitIntoOverlaySegments } from "../queryHighlight";
import { colors, fonts, radius, spacing } from "../theme";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;

// Portland fallback - matches the seed data (packages/db/prisma/seed.ts).
const DEFAULT_CENTER = { lat: 45.5152, lng: -122.6784 };

// The landing page: a hero search box over a faint, non-interactive map of
// your (guessed, editable) location, with existing/popular communities
// below as quick links. Submitting the search navigates to /search - the
// combined-intersection/union results view used to live inline here, see
// app/search.tsx.
export default function Home() {
  const [query, setQuery] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const [communities, setCommunities] = useState<Communities>([]);
  const [communitiesLoaded, setCommunitiesLoaded] = useState(false);
  const [user, setUser] = useState<Me | null>(null);
  const [createVisible, setCreateVisible] = useState(false);
  const [createInitialName, setCreateInitialName] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Seeded from wherever the map was last actually looking (see
  // mapViewport.ts), same mechanism [slug].tsx/search.tsx use for their own
  // initial viewport - otherwise a revisit to this page (or a fast
  // click-through before geolocation resolves) briefly shows the Portland
  // fallback instead of a previously-resolved real location, since
  // geolocation itself is async and can't seed this synchronously.
  const [center, setCenter] = useState(() => getLastViewport() ?? DEFAULT_CENTER);
  const [locationLabel, setLocationLabel] = useState("Set your location");
  const [editingLocation, setEditingLocation] = useState(false);
  const [locationInput, setLocationInput] = useState("");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [errorHovered, setErrorHovered] = useState(false);

  useEffect(() => {
    trpc.community.search.query({ query: "" })
      .then(setCommunities)
      .catch(() => {})
      .finally(() => setCommunitiesLoaded(true));
    trpc.user.me.query().then(setUser).catch(() => setUser(null));
  }, []);

  // AuthButton/CreateMenu etc. only ever hand back a PublicUser (login/
  // logout never produce the richer Me shape user.me returns) - this cast
  // is safe for the fields they actually set; email/isAdmin just go back
  // to their defaults until the next me.query() (e.g. a reload) repopulates
  // them.
  const handleAuthChange = useCallback((u: PublicUser | null) => setUser(u as Me | null), []);

  const openCreate = useCallback((initialName: string) => {
    setCreateInitialName(initialName);
    setCreateVisible(true);
  }, []);

  const handleCreated = useCallback((created: Community) => {
    setCreateVisible(false);
    router.push(`/${created.slug}`);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError("Location isn't available in this browser - set it manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCenter({ lat: latitude, lng: longitude });
        reverseGeocode(latitude, longitude).then((result) => {
          if (result) setLocationLabel(result.label);
        });
      },
      () => setLocationError("Location permission denied - set it manually."),
    );
  }, []);

  // Autocomplete against the already-loaded community list (small enough
  // that client-side filtering beats a debounced round-trip per keystroke).
  // An exact match flips the search bar into "pill" styling so the user
  // can see they've found a real community before they even hit enter.
  const matchedCommunity = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return undefined;
    return communities.find((c) => c.name.toLowerCase() === q);
  }, [query, communities]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || matchedCommunity) return [];
    return communities.filter((c) => c.name.toLowerCase().includes(q) || q.includes(c.name.toLowerCase())).slice(0, 5);
  }, [query, communities, matchedCommunity]);

  // Matches a whole, existing community name anywhere in the query (e.g.
  // both "Dive Bars" and "Smash Burgers" in "Dive Bars with Smash
  // Burgers") - word-bounded so a name can't light up as a false match
  // inside some other word, longest names first so one name can't shadow
  // a longer one that contains it.
  const communityNameRegex = useMemo(() => buildCommunityNameRegex(communities), [communities]);

  // Splits the literal query into alternating [plain, matched, plain, ...]
  // pieces so this can render as an exact visual replica of the input's
  // own text, with only the real community names colored.
  const overlaySegments = useMemo(() => splitIntoOverlaySegments(query, communityNameRegex), [query, communityNameRegex]);

  // The inline ghost completion (e.g. the browser address bar) - `completed`
  // is the full query with the in-progress fragment finished out, what Tab
  // accepts.
  const ghostCompletion = useMemo(() => computeGhostCompletion(query, communities), [query, communities]);

  // Only for a single bare term with zero matches, exact or fuzzy - a
  // multi-term query is ambiguous about what the new community's name
  // would even be, so that case just falls through to /search as usual.
  const showCreatePrompt =
    communitiesLoaded && query.trim().length > 0 && !matchedCommunity && suggestions.length === 0 && !hasConnector(query);

  const submitSearch = useCallback(() => {
    if (matchedCommunity) {
      router.push(`/${matchedCommunity.slug}`);
      return;
    }
    if (suggestions.length === 1) {
      router.push(`/${suggestions[0].slug}`);
      return;
    }
    if (!query.trim()) return;
    router.push(`/search?q=${encodeURIComponent(query)}`);
  }, [query, matchedCommunity, suggestions]);

  const startEditingLocation = useCallback(() => {
    setLocationInput(locationLabel === "Set your location" ? "" : locationLabel);
    setEditingLocation(true);
  }, [locationLabel]);

  const submitLocationEdit = useCallback(() => {
    const text = locationInput.trim();
    setEditingLocation(false);
    if (!text) return;
    forwardGeocode(text).then((result) => {
      if (result) {
        setCenter({ lat: result.lat, lng: result.lng });
        setLocationLabel(result.label);
        setLocationError(null);
      } else {
        setLocationError(`Couldn't find "${text}"`);
      }
    });
  }, [locationInput]);

  return (
    <View style={styles.container}>
      <View style={StyleSheet.absoluteFill}>
        <MapView listings={[]} initialRegion={center} interactive={false} faded />
      </View>

      <View style={styles.topBar}>
        <Pressable onPress={() => setSidebarOpen((open) => !open)} hitSlop={8} style={styles.hamburger}>
          <List size={20} weight="bold" color={colors.ink900} />
        </Pressable>
        <View style={styles.topBarRight}>
          <CreateMenu
            communities={communities}
            defaultCommunityIds={[]}
            center={center}
            user={user}
            onAuthChange={handleAuthChange}
            onCommunityCreated={handleCreated}
            onLocationAdded={() => {}}
            size="small"
            menuPlacement="below"
          />
          <AuthButton user={user} onAuthChange={handleAuthChange} />
        </View>
      </View>

      <NavSidebar visible={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} onAuthChange={handleAuthChange} />

      <View style={styles.hero} pointerEvents="box-none">
        <View style={styles.heroLogo}>
          <Wordmark size={100} />
        </View>
        <View style={styles.heroCard}>
          <View style={styles.heroInner}>
            <View style={[styles.searchBar, searchFocused && styles.searchBarFocused]}>
              <MagnifyingGlass size={18} weight="bold" color={colors.ink300} />
              <View style={styles.inputStack}>
                <TextInput
                  style={styles.searchInput}
                  value={query}
                  onChangeText={setQuery}
                  onSubmitEditing={submitSearch}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setSearchFocused(false)}
                  onKeyPress={(e) => {
                    if (e.nativeEvent.key === "Tab" && ghostCompletion) {
                      e.preventDefault();
                      setQuery(ghostCompletion.completed);
                    }
                  }}
                  placeholder="I'm looking for... (e.g. dive bars with smash burgers)"
                  placeholderTextColor={colors.ink300}
                  autoCapitalize="none"
                  autoCorrect={false}
                  // Our own inline ghost completion replaces the browser's
                  // native one (the "odd active state" was the browser's own
                  // inline-selected suggestion, not a styling bug).
                  autoComplete="off"
                  returnKeyType="search"
                />
                {/* A visual replica of the input's own text, drawn on top of
                    it - the only way to color individual recognized
                    community names inline while the rest of the text stays
                    exactly as typed. Painted after (so on top of) the real
                    TextInput, which keeps its own text fully transparent but
                    still focusable/typeable underneath. pointerEvents="none"
                    here, overridden back to "auto" only on a matched name,
                    lets every other click fall through to the input below. */}
                <Text style={styles.overlayText} numberOfLines={1} pointerEvents="none">
                  {overlaySegments.map((seg, i) =>
                    seg.matched ? (
                      <Text
                        key={i}
                        style={styles.overlayMatched}
                        pointerEvents="auto"
                        onPress={() => {
                          const match = communities.find((c) => c.name.toLowerCase() === seg.text.toLowerCase());
                          if (match) router.push(`/${match.slug}`);
                        }}
                      >
                        {seg.text}
                      </Text>
                    ) : (
                      <Text key={i} style={styles.overlayPlain}>
                        {seg.text}
                      </Text>
                    ),
                  )}
                  {ghostCompletion && <Text style={styles.overlayGhost}>{ghostCompletion.remainder}</Text>}
                </Text>
              </View>
            </View>

            {showCreatePrompt && (
              <Pressable onPress={() => openCreate(query.trim())} hitSlop={8} style={styles.createPromptRow}>
                <Plus size={13} weight="bold" color={colors.brandTerracottaDeep} />
                <Text style={styles.createPromptText}>Create "{query.trim()}" as a new community</Text>
              </Pressable>
            )}

            <View style={styles.locationRow}>
              <Text style={styles.locationPrefix}>in </Text>
              {editingLocation ? (
                <TextInput
                  style={styles.locationInput}
                  value={locationInput}
                  onChangeText={setLocationInput}
                  onSubmitEditing={submitLocationEdit}
                  onBlur={submitLocationEdit}
                  autoFocus
                  placeholder="City, State"
                  placeholderTextColor={colors.ink300}
                  autoComplete="off"
                />
              ) : (
                <Pressable style={styles.locationLinkRow} onPress={startEditingLocation} hitSlop={8}>
                  <Text style={styles.locationLink}>{locationLabel}</Text>
                  <PencilSimple size={13} weight="bold" color={colors.ink600} />
                </Pressable>
              )}
              {locationError && (
                <View style={styles.errorWrap}>
                  <Pressable onHoverIn={() => setErrorHovered(true)} onHoverOut={() => setErrorHovered(false)} hitSlop={8}>
                    <WarningCircle size={16} weight="bold" color={colors.voteDown} />
                  </Pressable>
                  {errorHovered && (
                    <View style={styles.errorTooltip}>
                      <Text style={styles.errorTooltipText}>{locationError}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            <View style={styles.chipCloud}>
              {communities.map((c) => (
                <CommunityPill key={c.id} name={c.name} onPress={() => router.push(`/${c.slug}`)} />
              ))}
              <Pressable onPress={() => openCreate("")} style={styles.newCommunityChip}>
                <Plus size={11} weight="bold" color={colors.brandTerracottaDeep} />
                <Text style={styles.newCommunityChipText}>New community</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>

      <CreateCommunityModal visible={createVisible} initialName={createInitialName} user={user} onClose={() => setCreateVisible(false)} onCreated={handleCreated} />

      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  topBarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  // Same look as QueryHeader's own hamburger (its own styles.hamburger) -
  // a plain icon press, not a filled button.
  hamburger: {
    padding: 2,
  },
  // Still centered, but an asymmetric top padding (subtracted before
  // centering kicks in) nudges that centered position down the page,
  // rather than pinning it to a fixed offset that would only look right
  // at one viewport height.
  hero: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingTop: 220,
  },
  heroLogo: {
    marginBottom: spacing.xl,
  },
  // A frosted backdrop behind the controls, independent of the map's own
  // fade gradient (Map.web.tsx). A flat translucent rectangle left a hard
  // edge where it met the map; a radial fade (web only - native falls back
  // to the old flat tint) lets the opacity itself taper to nothing before
  // it reaches the card's bounds, so there's no edge to see.
  heroCard: {
    width: "100%",
    maxWidth: 560 + spacing.xxl * 2,
    borderRadius: 28,
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xl,
    ...Platform.select({
      web: {
        backgroundImage:
          "radial-gradient(ellipse 75% 70% at 50% 50%, rgba(255,255,255,0.94) 0%, rgba(255,255,255,0.8) 45%, rgba(255,255,255,0.35) 75%, rgba(255,255,255,0) 100%)",
      },
      default: {
        backgroundColor: "rgba(255,255,255,0.72)",
      },
    }),
  },
  heroInner: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    gap: spacing.lg,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    width: "100%",
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md + 4,
    shadowColor: colors.ink900,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  searchBarFocused: {
    borderColor: colors.brandTerracotta,
    borderWidth: 2,
  },
  inputStack: {
    flex: 1,
    position: "relative",
    justifyContent: "center",
  },
  // The real input's text is always transparent - the overlay below draws
  // every visible character instead, so a recognized community name can be
  // colored without the rest of the text changing. caretColor keeps the
  // blinking cursor visible despite the text itself being invisible.
  searchInput: {
    fontFamily: fonts.body,
    fontSize: 17,
    color: "transparent",
    // react-native-web draws a default focus outline ring on TextInput
    // that clashed with our own border treatment above - width 0 removes
    // it regardless of outlineStyle; ignored harmlessly on native.
    outlineWidth: 0,
    // caretColor isn't in RN's TextStyle type (web-only CSS concept, no
    // native equivalent) - Platform.select's generic return bypasses the
    // excess-property check a direct literal property would hit here.
    ...Platform.select({ web: { caretColor: colors.ink900 }, default: {} }),
  },
  overlayText: {
    position: "absolute",
    left: 0,
    right: 0,
    fontFamily: fonts.body,
    fontSize: 17,
  },
  overlayPlain: {
    color: colors.ink900,
  },
  // Switching fontFamily (Regular -> Semibold) for "weight" measurably
  // changes glyph widths (verified ~2% wider), which reflows everything
  // after the matched word the instant it completes - a real, visible
  // layout shift. A text-stroke "thickens" the same Regular glyphs
  // without touching their advance width at all (verified zero width
  // change), giving a bold look with nothing to reflow. Web-only (no
  // native equivalent, no native TextInput overlay needs this yet).
  overlayMatched: {
    color: colors.brandTerracottaDeep,
    ...Platform.select({ web: { WebkitTextStroke: `0.6px ${colors.brandTerracottaDeep}` }, default: {} }),
  },
  overlayGhost: {
    color: colors.ink300,
  },
  createPromptRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  createPromptText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracottaDeep,
  },
  locationRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
  },
  locationPrefix: {
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink600,
  },
  locationLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  locationLink: {
    fontFamily: fonts.bodySemibold,
    fontSize: 15,
    color: colors.ink900,
  },
  locationInput: {
    fontFamily: fonts.bodySemibold,
    fontSize: 15,
    color: colors.ink900,
    borderBottomWidth: 1,
    borderBottomColor: colors.ink300,
    minWidth: 140,
    textAlign: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    outlineWidth: 0,
  },
  errorWrap: {
    position: "relative",
  },
  errorTooltip: {
    position: "absolute",
    bottom: 24,
    left: "50%",
    transform: [{ translateX: -90 }],
    width: 180,
    backgroundColor: colors.ink900,
    borderRadius: radius.input,
    padding: spacing.sm + 2,
    shadowColor: colors.ink900,
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  errorTooltipText: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.surfaceCard,
    textAlign: "center",
  },
  chipCloud: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm + 2,
    marginTop: spacing.xs,
  },
  // Same pill shape as CommunityPill, but outlined/dashed rather than
  // tinted - reads as "not yet a real entity" next to the filled chips
  // for communities that already exist.
  newCommunityChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandTerracotta,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  newCommunityChipText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracottaDeep,
  },
});
