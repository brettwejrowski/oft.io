// The contract: web/mobile clients import only `AppRouter` (a type, erased
// at compile time) to get fully-typed `@trpc/client` calls against this
// router's procedures. `appRouter` itself is only imported by server.ts.
export type { AppRouter } from "./router.js";
export * from "./schemas.js";
