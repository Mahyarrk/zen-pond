// SPDX-License-Identifier: MIT
// Build-time bundle budget check (ADR-001 C-105; the script companion of
// INV-007, run by the milestone workflow): gzip size of dist/ at most 4 MB.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const LIMIT = 4 * 1024 * 1024;

function listFiles(dir, root = dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs, root));
    else out.push(abs);
  }
  return out;
}

const dist = join(process.cwd(), 'dist');
let total = 0;
for (const abs of listFiles(dist)) {
  total += gzipSync(readFileSync(abs), { level: 9 }).length;
}
const mb = (total / (1024 * 1024)).toFixed(2);
if (total > LIMIT) {
  console.error(`dist/ gzip payload ${mb} MB exceeds the 4 MB budget (C-105)`);
  process.exit(1);
}
console.log(`bundle size ok: ${mb} MB gzip (limit 4 MB)`);
