// Fails the CDN build when a bundle grows past its gzip budget.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

// The visualizer modal adds the desktop progress view and brand theme (56.5 kB in October 2026).
const BUDGETS = { "dist/cdn/formvue-visualizer.js": 58_000 };

let failed = false;
for (const [file, max] of Object.entries(BUDGETS)) {
  const size = gzipSync(readFileSync(file)).length;
  const kb = (n) => `${(n / 1000).toFixed(2)} kB`;
  if (size > max) {
    console.error(`${file} is ${kb(size)} gzip. The limit is ${kb(max)}.`);
    failed = true;
  } else {
    console.log(`${file}: ${kb(size)} gzip (limit ${kb(max)})`);
  }
}
if (failed) process.exit(1);
