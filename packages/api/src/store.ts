import type {
  Comment,
  Community,
  Listing,
  Location,
  User,
  VoteValue,
} from "./schemas.js";

// In-memory reference implementation of the data model described in
// GLOSSARY.md. This exists so the API contract is backed by a real,
// stateful server during parallel frontend/backend development - create
// then list reflects what was created, within a single process. It is
// throwaway: swap each resolver's store.* call for a real Postgres query
// when the backend is built, the router/schema shapes should not need to
// change.

export const store = {
  users: new Map<string, User>(),
  communities: new Map<string, Community>(),
  locations: new Map<string, Location>(),
  listings: new Map<string, Listing>(),
  comments: new Map<string, Comment>(),
  // keyed by `${listingId}:${userId}`
  votes: new Map<string, VoteValue>(),
  // communityId -> set of userId
  moderators: new Map<string, Set<string>>(),
};

export function communityBySlug(slug: string): Community | undefined {
  for (const community of store.communities.values()) {
    if (community.slug === slug) return community;
  }
  return undefined;
}

export function locationByPlaceId(placeId: string): Location | undefined {
  for (const location of store.locations.values()) {
    if (location.placeId === placeId) return location;
  }
  return undefined;
}

export function listingsForCommunity(communityId: string): Listing[] {
  return [...store.listings.values()].filter((l) => l.communityId === communityId);
}

function seedUser(id: string, displayName: string): User {
  const user: User = { id, displayName, avatarUrl: null };
  store.users.set(id, user);
  return user;
}

function seedCommunity(id: string, slug: string, name: string, description: string): Community {
  const community: Community = { id, slug, name, description, createdAt: new Date().toISOString() };
  store.communities.set(id, community);
  return community;
}

function seedLocation(
  id: string,
  placeId: string,
  name: string,
  lat: number,
  lng: number,
): Location {
  const location: Location = {
    id,
    placeId,
    name,
    address: null,
    lat,
    lng,
    externalLinks: [],
    createdAt: new Date().toISOString(),
  };
  store.locations.set(id, location);
  return location;
}

function seedListing(id: string, locationId: string, communityId: string, createdById: string): Listing {
  const listing: Listing = {
    id,
    locationId,
    communityId,
    createdById,
    score: 0,
    createdAt: new Date().toISOString(),
  };
  store.listings.set(id, listing);
  return listing;
}

// Seed fixture data so a fresh `pnpm dev` has something to query, including
// one location tagged into two communities - the case the Q5 intersection
// search exists to serve.
const demoUser = seedUser("user_demo", "Demo User");
store.moderators.set("community_dive_bars", new Set([demoUser.id]));
store.moderators.set("community_smash_burgers", new Set([demoUser.id]));

seedCommunity("community_dive_bars", "dive-bars", "Dive Bars", "Cheap drinks, no pretension.");
seedCommunity("community_smash_burgers", "smash-burgers", "Smash Burgers", "Thin, crispy-edged, smashed on the griddle.");

const joes = seedLocation("location_joes", "ChIJdemo1", "Joe's Pool Hall", 45.5152, -122.6784);
seedLocation("location_only_dive", "ChIJdemo2", "The Dusty Mug", 45.5, -122.67);

seedListing("listing_joes_dive", joes.id, "community_dive_bars", demoUser.id);
seedListing("listing_joes_burger", joes.id, "community_smash_burgers", demoUser.id);
seedListing("listing_dusty_mug", "location_only_dive", "community_dive_bars", demoUser.id);
