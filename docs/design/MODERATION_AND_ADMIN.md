# Community approval + content reporting

Design note for two related features requested together: new communities need
admin approval before they're publicly visible, and users need a way to
report locations/communities for TOS violations. Both introduce the same new
concept this app doesn't have yet - a site-wide "admin" distinct from a
per-community Moderator - so they're designed together even though they'll
likely ship as separate PLAN.md entries.

## Admin identity

Decision (user-confirmed): an email allowlist via env var, not a stored role.

- `User` gains a nullable `email String?` column. The Google ID token
  verification path (`verifyGoogleIdToken` in `packages/api/src/auth.ts`)
  already extracts `payload.email` into `GoogleProfile.email` - it's just
  never persisted today (`upsertUserFromGoogleProfile` drops it). Store it.
  `devMintUser`'s dev-login escape hatch already takes an `email` input too,
  so both auth paths populate it.
- A new `ADMIN_EMAILS` env var (comma-separated, same parsing convention as
  `ALLOWED_ORIGINS`) in `packages/api`. A small helper (e.g.
  `isAdminEmail(email: string | null): boolean`) checks membership.
- A new `adminProcedure` in `packages/api/src/trpc.ts`, mirroring
  `protectedProcedure`'s existing pattern, that additionally 403s unless
  `isAdminEmail(ctx.user.email)`.
- No admin-management UI. Promoting someone is editing the env var and
  redeploying - deliberately minimal, matches "no speculative features until
  actually needed."

## Community approval

- `Community` gains a `status` field - an enum is cleaner than a boolean here
  since a rejected community is a distinct state from a never-reviewed one
  (`PENDING`, `APPROVED`, `REJECTED`; default `PENDING` on create).
- Visibility rule: a `PENDING`/`REJECTED` community should behave as if it
  doesn't exist for everyone except its creator, its moderators, and admins.
  This touches every community-visibility read path - enumerate them
  precisely before implementing (at minimum `community.search`,
  `community.bySlug`, and anywhere `listing.listByCommunity`/`search.combine`
  join through to a community - don't assume the list above is complete,
  grep for every `prisma.community.find*` and reconsider each one).
- The creator/moderators can still fully use a pending community (view it,
  add locations, moderate) - only its *visibility to everyone else* is
  gated. A locations added to a pending community aren't separately
  "more pending" than the community itself; the community's own status is
  the single gate (this reading was confirmed with the user: it's
  community-level approval, not a second per-listing review queue).
- New `community.listPending` (`adminProcedure`) and `community.setStatus`
  (`adminProcedure`, input `{ communityId, status }`) for the review panel.
- New admin review UI - likely its own route (e.g. `/admin`), gated
  client-side by attempting the `adminProcedure` call and treating a 403 as
  "not an admin, show nothing" (the server-side check is what actually
  matters; the client-side gate is just UX, not security).
- The creator/moderators of a pending community should see an obvious
  "Pending admin approval" banner somewhere on that community's page.

## Reporting

- New `Report` model: `id`, `reporterId` (User), `targetType` (enum
  `LOCATION` | `COMMUNITY`), `targetId` (string - either a `Location.id` or
  `Community.id`, not a foreign key to either directly since it's one of
  two; validate existence in the mutation instead of at the DB level),
  `reason` (enum - start with something like `SPAM`, `INAPPROPRIATE`,
  `VIOLENCE`, `OTHER`, plus a free-text `details` field for `OTHER` or
  extra context), `status` (`OPEN` | `RESOLVED`, default `OPEN`),
  `createdAt`.
- `report.create` (`protectedProcedure` - reporting requires being logged in,
  same bar as voting/commenting): input `{ targetType, targetId, reason,
  details? }`.
- `report.listOpen` (`adminProcedure`) and `report.resolve` (`adminProcedure`,
  input `{ reportId }`) for the review queue - can live in the same `/admin`
  route as community approval, a second tab/section.
- A "Report" button/link wherever a location or community is meaningfully
  viewable - the dedicated location page (see the overlay/page design split
  below) is the natural first home for a location-level report button;
  revisit whether `ListingDetail.tsx`'s overlay also needs one or whether
  the dedicated page covers it once that exists.

## Sequencing

Report submission (the `Report` model + `report.create` + a report button)
doesn't depend on admin review existing yet - OPEN reports just accumulate
until the admin review queue is built. Build and ship report submission
first; the admin review queue (`report.listOpen`/`resolve`, the `/admin`
route) and community approval can follow, sharing the same `adminProcedure`
plumbing.
