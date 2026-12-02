import { createHTTPServer } from "@trpc/server/adapters/standalone";
import { appRouter } from "./router.js";
import { createContext } from "./context.js";

const server = createHTTPServer({
  router: appRouter,
  createContext,
});

const port = Number(process.env.PORT ?? 4000);
server.listen(port);
console.log(`@oft/api dev server listening on http://localhost:${port}`);
console.log(`Try: curl "http://localhost:${port}/community.search?input=%7B%7D"`);
