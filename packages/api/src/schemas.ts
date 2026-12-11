import { z } from "zod";

// Mirrors GLOSSARY.md. Keep these two in sync when either changes.

export const userSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().url().nullable(),
  // The Google "sub" claim - the stable identifier used to find/create a
  // User on login (ADR-0003). Not returned to clients; stripped by
  // publicUserSchema below. Optional/nullable so the pre-existing seed
  // data in store.ts (created before OAuth existed) keeps type-checking
  // without being edited.
  googleId: z.string().nullable().optional(),
  // Persisted from the verified Google profile (auth.ts) - checked
  // against ADMIN_EMAILS for adminProcedure access. Not returned to
  // clients (see publicUserSchema below) - same reasoning as googleId.
  email: z.string().nullable().optional(),
});
export type User = z.infer<typeof userSchema>;

// What routers/clients outside the auth module should actually see -
// googleId is an internal lookup key, and email isn't public profile
// data either (it'd leak other users' emails via e.g. moderation.review's
// createdBy: publicUserSchema).
export const publicUserSchema = userSchema.omit({ googleId: true, email: true });
export type PublicUser = z.infer<typeof publicUserSchema>;

// The signed-in user's view of themselves (user.me only) - the one place
// email/admin-status are allowed back onto the wire, since both are about
// the caller's own account, never shown for any OTHER user (see
// publicUserSchema above).
export const meSchema = publicUserSchema.extend({
  email: z.string().nullable(),
  isAdmin: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

export const communityStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED"]);
export type CommunityStatus = z.infer<typeof communityStatusSchema>;

export const communitySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: communityStatusSchema,
  createdAt: z.string().datetime(),
});
export type Community = z.infer<typeof communitySchema>;

export const externalLinkSchema = z.object({
  id: z.string(),
  label: z.string(),
  url: z.string().url(),
});
export type ExternalLink = z.infer<typeof externalLinkSchema>;

export const locationSchema = z.object({
  id: z.string(),
  placeId: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  externalLinks: z.array(externalLinkSchema),
  createdAt: z.string().datetime(),
});
export type Location = z.infer<typeof locationSchema>;

export const listingSchema = z.object({
  id: z.string(),
  locationId: z.string(),
  communityId: z.string(),
  createdById: z.string(),
  score: z.number(),
  // Per-Listing, not per-Location (see Listing's own doc comment in
  // schema.prisma) - the same place can read differently per Community.
  description: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type Listing = z.infer<typeof listingSchema>;

// A Listing with its Location resolved - the shape most read endpoints
// return, since callers almost always want the place details alongside
// the community-specific membership (score, etc).
export const listingWithLocationSchema = listingSchema.extend({
  location: locationSchema,
});
export type ListingWithLocation = z.infer<typeof listingWithLocationSchema>;

export const voteValueSchema = z.union([z.literal(1), z.literal(-1), z.literal(0)]);
export type VoteValue = z.infer<typeof voteValueSchema>;

export const commentSchema = z.object({
  id: z.string(),
  listingId: z.string(),
  userId: z.string(),
  body: z.string(),
  createdAt: z.string().datetime(),
});
export type Comment = z.infer<typeof commentSchema>;

// Enriched shapes for the moderator review panel (moderation.review) -
// not used by any public endpoint, which is why these carry the full
// Location/creator context inline rather than living on listingSchema/
// commentSchema themselves.
export const moderationListingSchema = listingWithLocationSchema.extend({ createdBy: publicUserSchema });
export type ModerationListing = z.infer<typeof moderationListingSchema>;

export const moderationCommentSchema = commentSchema.extend({
  user: publicUserSchema,
  listing: listingWithLocationSchema,
});
export type ModerationComment = z.infer<typeof moderationCommentSchema>;

export const reportTargetTypeSchema = z.enum(["LOCATION", "COMMUNITY"]);
export type ReportTargetType = z.infer<typeof reportTargetTypeSchema>;

export const reportReasonSchema = z.enum(["SPAM", "INAPPROPRIATE", "VIOLENCE", "OTHER"]);
export type ReportReason = z.infer<typeof reportReasonSchema>;

export const reportStatusSchema = z.enum(["OPEN", "RESOLVED"]);
export type ReportStatus = z.infer<typeof reportStatusSchema>;

// The admin review queue's shape (report.listOpen) - targetId isn't a FK
// (see Report's schema.prisma comment), so targetName is resolved
// separately per targetType and is nullable in case the Location/
// Community itself no longer exists.
export const reportWithContextSchema = z.object({
  id: z.string(),
  targetType: reportTargetTypeSchema,
  targetId: z.string(),
  targetName: z.string().nullable(),
  reason: reportReasonSchema,
  details: z.string().nullable(),
  status: reportStatusSchema,
  createdAt: z.string().datetime(),
  reporter: publicUserSchema,
});
export type ReportWithContext = z.infer<typeof reportWithContextSchema>;

// One live Listing's community-scoped summary for location.detail below -
// the community's own name/slug is resolved inline (rather than making
// the frontend look it up separately) since the whole point is a
// per-community breakdown. Deliberately its own shape, not listingSchema
// (no locationId - already implied by context - and no createdAt, which
// no caller of this needs).
export const locationDetailListingSchema = z.object({
  id: z.string(),
  communityId: z.string(),
  communityName: z.string(),
  communitySlug: z.string(),
  score: z.number(),
  description: z.string().nullable(),
  createdById: z.string(),
});
export type LocationDetailListing = z.infer<typeof locationDetailListingSchema>;

// The standalone location page's shape (location.detail) - a Location's
// own fields plus its live Listings. The inverse of listingWithLocationSchema
// (one Listing with its Location) - this is one Location with its Listings.
export const locationDetailSchema = locationSchema.extend({
  listings: z.array(locationDetailListingSchema),
});
export type LocationDetail = z.infer<typeof locationDetailSchema>;

export const mapBoundsSchema = z.object({
  north: z.number(),
  south: z.number(),
  east: z.number(),
  west: z.number(),
});
export type MapBounds = z.infer<typeof mapBoundsSchema>;
