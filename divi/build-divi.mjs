// Builds the Divi 5 integration assets from the single metadata source in
// module-defs.mjs:
//   build/divi/modules-json/{mode}/module.json — read by PHP at module registration
//   build/divi/formvue-divi-vb.js              — Visual Builder bundle (metadata
//                                                injected into visual-builder/vb-src.js)
// No bundler is involved — the VB source is plain JS against Divi-provided
// globals. Run as part of `build` (needs only Node, no dependencies).

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";

import { buildMetadata, MODE_NAMES } from "./module-defs.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const destDir = join(here, "..", "build", "divi");

// Start clean so stale metadata never lingers in a distributed build.
rmSync(destDir, { recursive: true, force: true });

const metadata = {};
for (const mode of MODE_NAMES) {
  metadata[mode] = buildMetadata(mode);
  const dir = join(destDir, "modules-json", mode);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "module.json"), JSON.stringify(metadata[mode], null, 2) + "\n");
}

const template = readFileSync(join(here, "visual-builder", "vb-src.js"), "utf8");
const marker = "__FVLC_DIVI_METADATA__";
if (!template.includes(marker)) {
  console.error(`[build-divi] Marker ${marker} not found in divi/visual-builder/vb-src.js`);
  process.exit(1);
}
const bundle = template.replaceAll(marker, JSON.stringify(metadata));
if (bundle.includes(marker)) {
  console.error(`[build-divi] Marker ${marker} still present in the generated bundle`);
  process.exit(1);
}
writeFileSync(join(destDir, "formvue-divi-vb.js"), bundle);

console.log(`[build-divi] Wrote ${MODE_NAMES.length} module.json file(s) and formvue-divi-vb.js to build/divi/`);
