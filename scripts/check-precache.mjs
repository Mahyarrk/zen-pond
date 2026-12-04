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
const files = listFiles(dist).filter((f) => f !== 'sw.js').sort();
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
// Exact set equality (INV-006), not substring matching: parse the embedded
// precache array and compare both directions against the emitted asset list.
const match = sw.match(/const PRECACHE_URLS = (\[[^\]]*\])/);
if (!match) {
  console.error('sw.js has no literal PRECACHE_URLS array (C-091)');
  process.exit(1);
}
const precached = [...new Set(JSON.parse(match[1]).map((u) => (u === '/zen-pond/' ? 'index.html' : u.replace(/^\/zen-pond\//, ''))))].sort();
const missing = files.filter((f) => !precached.includes(f));
const stale = precached.filter((f) => !files.includes(f));
if (missing.length > 0 || stale.length > 0) {
  if (missing.length > 0) console.error('assets emitted but not precached (C-091):', missing.join(', '));
  if (stale.length > 0) console.error('precached but not emitted (C-091):', stale.join(', '));
  process.exit(1);
}
console.log(`precache integrity ok (${files.length} assets precached)`);
