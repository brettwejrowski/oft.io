import type { Community as PrismaCommunity, Prisma } from "@oft/db";
import { prisma } from "./store.js";
import { isAdminEmail } from "./auth.js";
import type { User } from "./schemas.js";

// A PENDING/REJECTED Community is invisible to everyone except its
// creator, its Moderators, and admins (see
// docs/design/MODERATION_AND_ADMIN.md). Shared by every community-read
// path: community.search/bySlug/related, search.combine,
// listing.listByCommunity.

// Per-row check, for a single already-fetched Community (bySlug,
// listing.listByCommunity) - only hits the DB for the Moderator check
// when every cheaper check (status/admin/creator) has already failed.
export async function canViewCommunity(
  community: Pick<PrismaCommunity, "id" | "status" | "createdById">,
  user: User | null,
): Promise<boolean> {
  if (community.status === "APPROVED") return true;
  if (!user) return false;
  if (isAdminEmail(user.email)) return true;
  if (community.createdById === user.id) return true;
  const isModerator = await prisma.moderator.findUnique({
    where: { userId_communityId: { userId: user.id, communityId: community.id } },
  });
  return isModerator !== null;
}

// Prisma where-clause equivalent, for list queries (community.search,
// community.related, search.combine) - avoids an N+1 canViewCommunity
// call per row. Combine with any other `where` via an `AND: [...]` array;
// an admin gets back `{}` (no extra constraint), which is a no-op in that
// combination.
export function communityVisibilityWhere(user: User | null): Prisma.CommunityWhereInput {
  if (user && isAdminEmail(user.email)) return {};
  const or: Prisma.CommunityWhereInput[] = [{ status: "APPROVED" }];
  if (user) {
    or.push({ createdById: user.id });
    or.push({ moderators: { some: { userId: user.id } } });
  }
  return { OR: or };
}
