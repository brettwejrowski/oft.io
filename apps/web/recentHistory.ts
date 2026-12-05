// Recently-viewed communities/searches, shown in NavSidebar - purely a
// per-browser convenience (no server-side "history" concept exists, and
// none is proposed here), so localStorage is the whole mechanism. Reads
// and writes are both best-effort: private browsing, a full quota, or a
// disabled localStorage should just mean "no recents," never a crash.
export interface RecentEntry {
  label: string;
  href: string;
  viewedAt: number;
}

const STORAGE_KEY = "oft.recentHistory";
const MAX_ENTRIES = 10;

export function getRecents(): RecentEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Re-visiting the same href just bumps it to the top rather than leaving
// a stale duplicate entry further down the list.
export function recordRecent(label: string, href: string): void {
  if (typeof window === "undefined") return;
  try {
    const next = [{ label, href, viewedAt: Date.now() }, ...getRecents().filter((e) => e.href !== href)].slice(
      0,
      MAX_ENTRIES,
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable - recents just don't persist this time.
  }
}
