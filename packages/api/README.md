# @oft/api

tRPC API contract and dev server. See `/GLOSSARY.md` and `/docs/adr/` at the repo root for the domain model and the decisions behind it.

## Env vars

| Var | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | In production, or to exercise real Google login locally | OAuth client ID used to verify Google ID tokens (`/auth/google`). |
| `SESSION_JWT_SECRET` | In production | Signs the session JWT. Falls back to a fixed insecure dev value if unset - the server refuses to start without it when `NODE_ENV=production`. |
| `PORT` | No (default `4000`) | Dev server port. |

## Auth flow

Google OAuth only for v1 (ADR-0003; Sign in with Apple is deferred). The client (web or native) gets a Google ID token from Google's own SDK and POSTs it here - this server never sees a Google password or client secret.

- `POST /auth/google` `{ idToken }` → verifies the token, upserts a User keyed on the Google `sub`, sets an httpOnly session cookie, and also returns `{ user, token }` so native clients (no shared cookie jar with the login flow) can send `token` back as `Authorization: Bearer <token>`.
- `POST /auth/logout` → clears the session cookie.
- `POST /auth/dev` `{ email, name }` → **local dev only**, disabled whenever `NODE_ENV=production`. Mints a session without a real Google token, since testing the real flow needs a browser. Use this for curl/smoke-testing protected procedures.

All three are plain HTTP endpoints, not tRPC procedures - logging in has to happen before a tRPC session exists. Everything else in the router (`community`, `location`, `listing`, `vote`, `comment`, `search`, `user`) is tRPC as before; `protectedProcedure` now checks the real session instead of the old `x-user-id` header stub.

## Local smoke test

```bash
pnpm --filter @oft/api dev

# 1. No session -> UNAUTHORIZED
curl -s -X POST http://localhost:4000/community.create \
  -H "Content-Type: application/json" \
  -d '{"name":"Sunset Views","description":null}'

# 2. Mint a dev session
curl -s -c /tmp/oft-cookies -X POST http://localhost:4000/auth/dev \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","name":"Demo User"}'

# 3. Same mutation, now authenticated via the cookie jar -> succeeds
curl -s -b /tmp/oft-cookies -X POST http://localhost:4000/community.create \
  -H "Content-Type: application/json" \
  -d '{"name":"Sunset Views","description":null}'
```

## Known gap / reconciliation needed

This still runs against the in-memory store in `store.ts` (not Postgres) - a parallel effort is swapping that for real persistence. `auth.ts` only ever touches `store.users` through that module's existing public Map, never editing `store.ts` itself, so reconciling the two should just mean pointing `auth.ts`'s user lookups/upserts at the real `User` table once it exists.
