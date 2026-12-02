import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Reproduces the fixtures that used to live in packages/api/src/store.ts:
// one User, two Communities, and one Location (Joe's Pool Hall) tagged
// into both - the case the intersection search (Q5) exists to serve.
async function main() {
  const demoUser = await prisma.user.upsert({
    where: { id: "user_demo" },
    update: {},
    create: { id: "user_demo", displayName: "Demo User" },
  });

  const diveBars = await prisma.community.upsert({
    where: { slug: "dive-bars" },
    update: {},
    create: {
      id: "community_dive_bars",
      slug: "dive-bars",
      name: "Dive Bars",
      description: "Cheap drinks, no pretension.",
    },
  });

  const smashBurgers = await prisma.community.upsert({
    where: { slug: "smash-burgers" },
    update: {},
    create: {
      id: "community_smash_burgers",
      slug: "smash-burgers",
      name: "Smash Burgers",
      description: "Thin, crispy-edged, smashed on the griddle.",
    },
  });

  await prisma.moderator.upsert({
    where: { userId_communityId: { userId: demoUser.id, communityId: diveBars.id } },
    update: {},
    create: { userId: demoUser.id, communityId: diveBars.id },
  });
  await prisma.moderator.upsert({
    where: { userId_communityId: { userId: demoUser.id, communityId: smashBurgers.id } },
    update: {},
    create: { userId: demoUser.id, communityId: smashBurgers.id },
  });

  const joes = await prisma.location.upsert({
    where: { placeId: "ChIJdemo1" },
    update: {},
    create: {
      id: "location_joes",
      placeId: "ChIJdemo1",
      name: "Joe's Pool Hall",
      lat: 45.5152,
      lng: -122.6784,
    },
  });

  const dustyMug = await prisma.location.upsert({
    where: { placeId: "ChIJdemo2" },
    update: {},
    create: {
      id: "location_only_dive",
      placeId: "ChIJdemo2",
      name: "The Dusty Mug",
      lat: 45.5,
      lng: -122.67,
    },
  });

  await prisma.listing.upsert({
    where: { locationId_communityId: { locationId: joes.id, communityId: diveBars.id } },
    update: {},
    create: { id: "listing_joes_dive", locationId: joes.id, communityId: diveBars.id, createdById: demoUser.id },
  });
  await prisma.listing.upsert({
    where: { locationId_communityId: { locationId: joes.id, communityId: smashBurgers.id } },
    update: {},
    create: { id: "listing_joes_burger", locationId: joes.id, communityId: smashBurgers.id, createdById: demoUser.id },
  });
  await prisma.listing.upsert({
    where: { locationId_communityId: { locationId: dustyMug.id, communityId: diveBars.id } },
    update: {},
    create: { id: "listing_dusty_mug", locationId: dustyMug.id, communityId: diveBars.id, createdById: demoUser.id },
  });
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
