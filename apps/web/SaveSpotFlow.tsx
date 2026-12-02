import type { PublicUser } from "@oft/api";
import type { trpc } from "./trpc";

type Communities = Awaited<ReturnType<typeof trpc.community.search.query>>;

export interface SaveSpotFlowProps {
  user: PublicUser | null;
  communities: Communities;
  onSaved?: () => void;
}

// PLACEHOLDER - built out separately. Renders as a "+ Save this spot"
// entry point below the search bar in App.tsx. Contract: when `user` is
// null, show a login prompt instead of the save form (saving requires
// auth - see GLOSSARY.md). Call onSaved() after a successful
// location.create so App.tsx can refresh the current search results.
export default function SaveSpotFlow(_props: SaveSpotFlowProps) {
  return null;
}
