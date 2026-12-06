import path from "path";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

// CDN build: IIFE bundles served from cdn.formvue.com. All dependencies are
// bundled, output is minified with terser, and `window.FormVueXxx` is set
// on load so a `<script src="...">` integration works out of the box.

const entryMap: Record<string, { entry: string; fileName: string; name?: string }> = {
  inline:  { entry: "src/inline/cdn.ts",  fileName: "formvue-inline.js" },
  modal:   { entry: "src/modal/cdn.ts",   fileName: "formvue-modal.js" },
  contact: { entry: "src/contact/cdn.ts", fileName: "formvue-contact.js" },
  content: { entry: "src/content/cdn.ts", fileName: "formvue-content.js" },
  checkout: { entry: "src/checkout/cdn.ts", fileName: "formvue-checkout.js", name: "FormVueCheckout" },
  // Own global name: this bundle must not touch `window.FormVue`.
  visualizer: { entry: "src/visualizer/cdn.ts", fileName: "formvue-visualizer.js", name: "FormVueVisualizerModal" },
};

const buildEntry = process.env.BUILD_ENTRY || "inline";
const { entry, fileName, name = "FormVue" } = entryMap[buildEntry] ?? entryMap.inline;

export default defineConfig({
  plugins: [tailwindcss()],
  // uqr has class fields. Lowered, their esbuild helpers land outside the IIFE
  // as page globals. Keep class fields native in this bundle only.
  ...(buildEntry === "visualizer" ? { esbuild: { supported: { "class-field": true } } } : {}),
  define: {
    __FORMVUE_API_URL__: JSON.stringify(
      process.env.FORMVUE_API_URL || "http://localhost:5001"
    ),
    __FORMVUE_SHARE_URL__: JSON.stringify(
      process.env.FORMVUE_SHARE_URL || "http://localhost:3000"
    ),
  },
  build: {
    outDir: "dist/cdn",
    emptyOutDir: buildEntry === "inline",
    lib: {
      entry: path.resolve(__dirname, entry),
      name,
      formats: ["iife"],
      fileName: () => fileName,
    },
    rollupOptions: {
      external: [],
      output: {
        extend: true,
      },
    },
    minify: "terser",
    terserOptions: { compress: { drop_console: true } },
    cssCodeSplit: false,
    sourcemap: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
