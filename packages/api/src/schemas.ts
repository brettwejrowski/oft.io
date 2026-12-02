import { z } from "zod";

// Mirrors GLOSSARY.md. Keep these two in sync when either changes.

export const userSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().url().nullable(),
});
export type User = z.infer<typeof userSchema>;

export const communitySchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string().nullable(),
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

export const mapBoundsSchema = z.object({
  north: z.number(),
  south: z.number(),
  east: z.number(),
  west: z.number(),
});
export type MapBounds = z.infer<typeof mapBoundsSchema>;
