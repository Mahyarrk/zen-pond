// SPDX-License-Identifier: MIT
// Build-time precache-integrity check (ADR-001 C-091; the script companion of
// INV-006, run by the milestone workflow). Fails if any emitted dist asset is
// absent from the service worker's precache list.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

function listFiles(dir, root = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs, root));
    else out.push(relative(root, abs).split(sep).join('/'));
  }
  return out;
}

const dist = join(process.cwd(), 'dist');
const files = listFiles(dist).filter((f) => f !== 'sw.js');
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
const missing = files.filter((f) => !sw.includes('/zen-pond/' + f));
if (missing.length > 0) {
  console.error('assets emitted but not precached (C-091):', missing.join(', '));
  process.exit(1);
}
console.log(`precache integrity ok (${files.length} assets precached)`);
