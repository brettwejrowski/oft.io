import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

// Custom root HTML, mostly the standard Expo Router scaffold
// (https://docs.expo.dev/router/reference/static-rendering/#root-html) -
// needed because `expo.web.favicon` in app.json only gets applied to a
// production `expo export`; `expo start`'s dev server serves a generic
// placeholder favicon regardless of that config. Explicit <title>/<link>
// tags here work in both dev and prod. The actual file lives in
// apps/web/public/ (served as-is at the site root by Metro web), not
// pulled through the asset bundler.
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>oft.io</title>
        <link rel="icon" href="/favicon.png" />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
