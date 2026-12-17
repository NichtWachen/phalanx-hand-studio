// Copies the single-file production build to the project root with a friendly name.
import fs from 'node:fs';
const src = 'dist-standalone/index.html';
const dest = 'PHALANX-hand-studio.html';
if (!fs.existsSync(src)) {
  console.error('missing', src);
  process.exit(1);
}
fs.copyFileSync(src, dest);
const kb = fs.statSync(dest).size / 1024;
console.log(`standalone bundle written: ${dest} (${kb.toFixed(1)} KB)`);
