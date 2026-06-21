import path from "path";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// npm build: single ESM entry for React components.
// React, React-DOM, Preact, and runtime deps are externalized so the
// consumer bundler dedupes them. Tailwind CSS is bundled into the JS via
// `?inline` imports in the SDK source — host bundlers don't need a CSS loader.

export default defineConfig({
  plugins: [tailwindcss()],
  define: {
    __FORMVUE_API_URL__: JSON.stringify(
      process.env.FORMVUE_API_URL || "https://api.formvue.com"
    ),
    __FORMVUE_SHARE_URL__: JSON.stringify(
      process.env.FORMVUE_SHARE_URL || "https://formvue.com"
    ),
  },
  build: {
    outDir: "dist",
    emptyOutDir: false,
    lib: {
      entry: path.resolve(__dirname, "src/react/index.tsx"),
      formats: ["es"],
      fileName: () => "index.js",
    },
    rollupOptions: {
      // React is the only runtime peer — everything else (Preact, signals,
      // formisch, valibot, openapi-fetch) is bundled so consumers don't risk
      // duplicate Preact instances if they happen to use it themselves.
      external: ["react", "react-dom", "react/jsx-runtime"],
      output: {
        preserveModules: false,
        // Preserve "use client" directive on the React entry chunk so React Server
        // Components builds (Next.js App Router) recognize it as a client module.
        banner: '"use client";',
      },
    },
    minify: false,
    cssCodeSplit: false,
    sourcemap: true,
  },
});
