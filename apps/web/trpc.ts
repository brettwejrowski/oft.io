import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "@oft/api";

// EXPO_PUBLIC_-prefixed vars are inlined into the client bundle by Expo;
// falls back to the API package's own dev server default (see
// packages/api/src/server.ts) when unset.
const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000";

export const trpc = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: apiUrl })],
});
