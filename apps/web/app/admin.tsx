import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { trpc } from "../trpc";
import { colors, fonts, spacing, tracking } from "../theme";

type PendingCommunities = Awaited<ReturnType<typeof trpc.community.listPending.query>>;
type OpenReports = Awaited<ReturnType<typeof trpc.report.listOpen.query>>;

type Tab = "communities" | "reports";

// The site-wide admin review queue (docs/design/MODERATION_AND_ADMIN.md) -
// pending-community approval plus the report review queue, as two tabs in
// one simple list+action-button page (same convention as ModeratePanel.tsx's
// own Remove-button lists), not a polished dashboard. Gated client-side by
// just attempting the admin-only calls below and treating any failure
// (a FORBIDDEN from adminProcedure for a non-admin) as "show nothing
// useful" - the real security boundary is server-side (adminProcedure).
export default function AdminScreen() {
  // null = still checking, true/false once the initial admin-only fetch
  // resolves or rejects.
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("communities");
  const [pending, setPending] = useState<PendingCommunities>([]);
  const [reports, setReports] = useState<OpenReports>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    Promise.all([trpc.community.listPending.query(), trpc.report.listOpen.query()])
      .then(([communities, openReports]) => {
        setAuthorized(true);
        setPending(communities);
        setReports(openReports);
      })
      .catch(() => setAuthorized(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const setStatus = (communityId: string, status: "APPROVED" | "REJECTED") => {
    setError(null);
    trpc.community.setStatus
      .mutate({ communityId, status })
      .then(refresh)
      .catch((err) => setError(String(err)));
  };

  const resolveReport = (reportId: string) => {
    setError(null);
    trpc.report.resolve
      .mutate({ reportId })
      .then(refresh)
      .catch((err) => setError(String(err)));
  };

  if (authorized === null) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.brandTerracotta} />
      </View>
    );
  }

  if (!authorized) {
    return (
      <View style={styles.centered}>
        <Text style={styles.notFoundText}>Not authorized.</Text>
        <Pressable onPress={() => router.replace("/")}>
          <Text style={styles.link}>Back home</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.content}>
        <Pressable style={styles.back} onPress={() => router.push("/")}>
          <Text style={styles.backText}>Back to home</Text>
        </Pressable>
        <Text style={styles.title}>Admin review</Text>

        {error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.tabRow}>
          <Pressable style={[styles.tab, tab === "communities" && styles.tabActive]} onPress={() => setTab("communities")}>
            <Text style={[styles.tabText, tab === "communities" && styles.tabTextActive]}>
              Pending communities ({pending.length})
            </Text>
          </Pressable>
          <Pressable style={[styles.tab, tab === "reports" && styles.tabActive]} onPress={() => setTab("reports")}>
            <Text style={[styles.tabText, tab === "reports" && styles.tabTextActive]}>Open reports ({reports.length})</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.list}>
          {tab === "communities" ? (
            pending.length === 0 ? (
              <Text style={styles.meta}>No communities awaiting approval.</Text>
            ) : (
              pending.map((c) => (
                <View key={c.id} style={styles.row}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>{c.name}</Text>
                    <Text style={styles.rowMeta}>/{c.slug}</Text>
                  </View>
                  <View style={styles.actions}>
                    <Pressable onPress={() => setStatus(c.id, "APPROVED")} hitSlop={8}>
                      <Text style={styles.approveText}>Approve</Text>
                    </Pressable>
                    <Pressable onPress={() => setStatus(c.id, "REJECTED")} hitSlop={8}>
                      <Text style={styles.removeText}>Reject</Text>
                    </Pressable>
                  </View>
                </View>
              ))
            )
          ) : reports.length === 0 ? (
            <Text style={styles.meta}>No open reports.</Text>
          ) : (
            reports.map((r) => (
              <View key={r.id} style={styles.row}>
                <View style={styles.rowInfo}>
                  <Text style={styles.rowTitle}>
                    {r.targetType === "LOCATION" ? "Location" : "Community"}: {r.targetName ?? "(deleted)"}
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    {r.reason}
                    {r.details ? ` — ${r.details}` : ""}
                  </Text>
                  <Text style={styles.rowMeta}>Reported by {r.reporter.displayName}</Text>
                </View>
                <Pressable onPress={() => resolveReport(r.id)} hitSlop={8}>
                  <Text style={styles.approveText}>Resolve</Text>
                </Pressable>
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surfaceBg,
  },
  content: {
    flex: 1,
    paddingTop: 72,
    paddingHorizontal: spacing.xl,
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  notFoundText: {
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink900,
  },
  link: {
    fontFamily: fonts.bodySemibold,
    color: colors.brandTerracotta,
  },
  back: {
    marginBottom: spacing.xl,
  },
  backText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.brandTerracotta,
  },
  title: {
    fontFamily: fonts.display,
    letterSpacing: tracking.display,
    fontSize: 28,
    color: colors.ink900,
    marginBottom: spacing.lg,
  },
  tabRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
    marginBottom: spacing.sm,
  },
  tab: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    marginBottom: -1,
  },
  tabActive: {
    borderBottomColor: colors.brandTerracotta,
  },
  tabText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 13,
    color: colors.ink600,
  },
  tabTextActive: {
    color: colors.brandTerracottaDeep,
  },
  list: {
    flex: 1,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.sm,
    paddingVertical: spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceBorder,
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontFamily: fonts.bodySemibold,
    fontSize: 14,
    color: colors.ink900,
  },
  rowSubtitle: {
    fontFamily: fonts.body,
    fontSize: 12,
    color: colors.ink600,
  },
  rowMeta: {
    fontFamily: fonts.body,
    fontSize: 11,
    color: colors.ink300,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.md,
  },
  approveText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: colors.voteUp,
  },
  removeText: {
    fontFamily: fonts.bodySemibold,
    fontSize: 12,
    color: colors.voteDown,
  },
  meta: {
    fontFamily: fonts.body,
    color: colors.ink300,
    fontSize: 13,
  },
  error: {
    fontFamily: fonts.body,
    color: colors.voteDown,
    fontSize: 13,
    marginBottom: spacing.sm,
  },
});
