import { defineConfig } from "vitest/config";
import path from "path";

// Mirrors tsconfig.json's "@/*" -> "./src/*" path alias so tests can
// import production code exactly the way the app itself does, without
// pulling in an extra plugin dependency just for this one mapping.
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      // "server-only"'s default export is a throwing stub — Next.js's
      // bundler swaps it for the package's own no-op empty.js under the
      // "react-server" condition, which plain Node/vitest doesn't set.
      // Any file under src/lib/email/ (and anywhere else) that starts
      // with `import "server-only"` would otherwise throw on import in
      // tests, so mirror that same swap here.
      "server-only": path.resolve(__dirname, "./node_modules/server-only/empty.js"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
