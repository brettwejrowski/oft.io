// Shared by the home search box and QueryHeader (search/community page
// headers) - both render a free-text query where recognized community
// names are highlighted inline, so the parsing/matching logic has to stay
// byte-identical between them or the two would drift apart visually.

export interface QueryCommunity {
  name: string;
  slug: string;
}

// Intersection connectors - "at" matters because natural phrasing often
// runs the other direction from "with": "Smash Burgers at Dive Bars"
// reads fine, "Smash Burgers with Dive Bars" doesn't, but it's the same
// intersection either way. Mirrors packages/api/src/routers/search.ts's
// splitQuery - keep the two in sync.
const CONNECTOR_SOURCE = "with|and|at|or";

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Word-bounded, longest names first, so one name can't shadow a longer
// one that contains it.
export function buildCommunityNameRegex(communities: QueryCommunity[]): RegExp | null {
  if (communities.length === 0) return null;
  const names = [...communities].sort((a, b) => b.name.length - a.name.length).map((c) => escapeRegExp(c.name));
  return new RegExp(`\\b(${names.join("|")})\\b`, "gi");
}

export interface OverlaySegment {
  text: string;
  matched: boolean;
}

// String.split with one capturing group guarantees [plain, match, plain,
// match, ...] alternation, so parity alone tells us which pieces are real
// community names. Keeps every original character (spacing/casing
// included) so this can render as an exact visual replica of the input's
// own text.
export function splitIntoOverlaySegments(query: string, regex: RegExp | null): OverlaySegment[] {
  if (!regex) return [{ text: query, matched: false }];
  return query.split(regex).map((text, i) => ({ text, matched: i % 2 === 1 }));
}

export interface GhostCompletion {
  remainder: string;
  completed: string;
}

// The inline ghost completion (e.g. the browser address bar) - only for
// the fragment currently being typed (after the last connector word), and
// only when that fragment is an unfinished prefix of some community name,
// not already an exact match.
export function computeGhostCompletion(query: string, communities: QueryCommunity[]): GhostCompletion | null {
  const lastConnector = [...query.matchAll(new RegExp(`\\b(?:${CONNECTOR_SOURCE})\\b`, "gi"))].pop();
  const tailStart = lastConnector ? lastConnector.index! + lastConnector[0].length : 0;
  const afterConnector = query.slice(tailStart);
  const leadingSpace = afterConnector.match(/^\s*/)?.[0] ?? "";
  const tail = afterConnector.trim().toLowerCase();
  if (!tail) return null;
  if (communities.some((c) => c.name.toLowerCase() === tail)) return null;
  const prefixMatch = communities.find((c) => c.name.toLowerCase().startsWith(tail));
  if (!prefixMatch) return null;
  return {
    remainder: prefixMatch.name.slice(tail.length),
    completed: query.slice(0, tailStart) + leadingSpace + prefixMatch.name,
  };
}

export function matchedCommunityFor<T extends QueryCommunity>(query: string, communities: T[]): T | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return communities.find((c) => c.name.toLowerCase() === q);
}

// Same as the home page's submitSearch: an exact match, or - failing
// that - a single unambiguous fuzzy match, is "close enough" to jump
// straight to that community on Enter instead of going through /search.
export function fuzzyMatchCommunity<T extends QueryCommunity>(query: string, communities: T[]): T | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  const exact = communities.find((c) => c.name.toLowerCase() === q);
  if (exact) return exact;
  const fuzzy = communities.filter((c) => {
    const name = c.name.toLowerCase();
    return name.includes(q) || q.includes(name);
  });
  return fuzzy.length === 1 ? fuzzy[0] : undefined;
}

export function hasConnector(query: string): boolean {
  return new RegExp(`\\b(${CONNECTOR_SOURCE})\\b`, "i").test(query);
}

// The community (if any) whose name ends exactly at `pos` - what
// backspace-at-a-boundary needs to know to jump-delete the whole name
// instead of its last character.
export function communityEndingAt<T extends QueryCommunity>(query: string, pos: number, communities: T[]): T | undefined {
  const before = query.slice(0, pos);
  const sorted = [...communities].sort((a, b) => b.name.length - a.name.length);
  return sorted.find((c) => new RegExp(`\\b${escapeRegExp(c.name)}$`, "i").test(before));
}

// Removes one community name from the query (first word-bounded match),
// then re-normalizes the remaining connectors so removal never leaves a
// dangling "with" or a double connector behind.
export function removeNameFromQuery(query: string, name: string): string {
  const isUnion = /\bor\b/i.test(query);
  const withoutName = query.replace(new RegExp(`\\b${escapeRegExp(name)}\\b`, "i"), " ");
  const fragments = withoutName
    .split(new RegExp(`\\b(?:${CONNECTOR_SOURCE})\\b`, "i"))
    .map((s) => s.trim())
    .filter(Boolean);
  return fragments.join(isUnion ? " or " : " with ");
}
