import type {
  Community as PrismaCommunity,
  ExternalLink as PrismaExternalLink,
  Location as PrismaLocation,
  Listing as PrismaListing,
  Comment as PrismaComment,
  User as PrismaUser,
} from "@oft/db";
import type { Community, ExternalLink, Location, Listing, Comment, User } from "./schemas.js";

// Maps Prisma row shapes (Date objects, etc.) onto the zod-validated
// contract shapes in schemas.ts (ISO date strings, etc).

export function serializeUser(u: PrismaUser): User {
  return { id: u.id, displayName: u.displayName, avatarUrl: u.avatarUrl, googleId: u.googleId, email: u.email };
}

export function serializeCommunity(c: PrismaCommunity): Community {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    status: c.status,
    createdAt: c.createdAt.toISOString(),
  };
}

export function serializeExternalLink(l: PrismaExternalLink): ExternalLink {
  return { id: l.id, label: l.label, url: l.url };
}

export function serializeLocation(l: PrismaLocation & { externalLinks?: PrismaExternalLink[] }): Location {
  return {
    id: l.id,
    placeId: l.placeId,
    name: l.name,
    address: l.address,
    lat: l.lat,
    lng: l.lng,
    externalLinks: (l.externalLinks ?? []).map(serializeExternalLink),
    createdAt: l.createdAt.toISOString(),
  };
}

export function serializeListing(l: PrismaListing): Listing {
  return {
    id: l.id,
    locationId: l.locationId,
    communityId: l.communityId,
    createdById: l.createdById,
    score: l.score,
    description: l.description,
    createdAt: l.createdAt.toISOString(),
  };
}

export function serializeComment(c: PrismaComment): Comment {
  return { id: c.id, listingId: c.listingId, userId: c.userId, body: c.body, createdAt: c.createdAt.toISOString() };
}
