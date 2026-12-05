// SPDX-License-Identifier: MIT
// WebKit smoke leg (Safari engine) — the hotfix gate that Chrome-only CI could
// not provide. Fails on: any console error / uncaught exception (GLSL compile
// errors surface as console errors), canvas CSS box != letterbox rect, missing
// controls, and any of the three controls failing to visibly mutate the scene.
// Local: npm run build && npm run smoke:webkit   (starts its own vite preview)
import { spawn } from 'node:child_process';
import { inflateSync } from 'node:zlib';

const BASE_URL = 'http://127.0.0.1:4173/zen-pond/';
const W = 390, H = 844;

// --- minimal PNG decode (8-bit RGBA, non-interlaced — what Playwright emits) ---
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let pos = 8, idat = [], w = 0, h = 0, bitDepth = 0, colorType = 0, interlace = 0;
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0)
    throw new Error(`unexpected PNG shape: depth=${bitDepth} color=${colorType} interlace=${interlace}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? cur[i - 4] : 0, b = prev[i], c = i >= 4 ? prev[i - 4] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[i] = v & 0xff;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { w, h, px: out };
}

const countOrange = (img) => {
  let n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  for (let i = 0; i < img.w * img.h; i++) {
    const r = img.px[i * 4], g = img.px[i * 4 + 1], b = img.px[i * 4 + 2];
    if (r > 170 && g > 50 && g < 135 && b < 90) {
      n++;
      const x = i % img.w, y = (i / img.w) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  return { n, bbox: n ? `${maxX - minX}x${maxY - minY}@${minX},${minY}` : 'none' };
};

const meanChannel = (img, ch) => {
  let s = 0;
  for (let i = 0; i < img.w * img.h; i++) s += img.px[i * 4 + ch];
  return s / (img.w * img.h);
};

const fails = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) fails.push(name);
};

// --- run ---
// Spawn the project's own vite binary (npx resolution differs on runners) bound
// explicitly to 127.0.0.1 (default 'localhost' can be IPv6-only in CI), with
// stdout/stderr captured so a preview failure is diagnosable from the log alone.
const previewBin = new URL('../node_modules/.bin/vite', import.meta.url);
const preview = spawn(process.execPath, [previewBin.pathname,
  'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort']);
let previewLog = '';
preview.stdout.on('data', (d) => { previewLog += d; });
preview.stderr.on('data', (d) => { previewLog += d; });
let previewExit = null;
preview.on('exit', (code) => { previewExit = code; });
try {
  // Engine selectable for C-014 coverage (SMOKE_ENGINE=firefox|chromium|webkit); CI keeps webkit.
  const engineName = process.env.SMOKE_ENGINE ?? 'webkit';
  const { [engineName]: engine } = await import('playwright');
  // 60 s budget; any HTTP answer counts as up (assertions judge correctness).
  let up = false, status = 0;
  for (let i = 0; i < 120 && !up; i++) {
    if (previewExit !== null) break;
    await new Promise((r) => setTimeout(r, 500));
    status = await fetch(BASE_URL).then((r) => r.status).catch(() => 0);
    up = status > 0;
  }
  if (!up) {
    const tail = previewLog.trim().split('\n').slice(-10).join('\n');
    throw new Error(`vite preview never came up (exit=${previewExit ?? 'running'}, last status=${status})\nvite output tail:\n${tail || '(none)'}`);
  }

  const browser = await engine.launch();
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: 2, // C-101 cap is 2; Retina sharpness is part of the fix
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);

  // 1. console/page errors — GLSL compile failures land here on WebKit
  check('no console errors (incl. GLSL/Shader Error)', consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' | '));
  check('no uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));

  // 2. canvas CSS box == letterbox rect {0,75,390,693}; buffer at dpr cap 2
  const cv = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, aw: c.width, ah: c.height };
  });
  check('canvas CSS box == letterbox rect', Math.abs(cv.x) <= 2 && Math.abs(cv.y - 75) <= 2
    && Math.abs(cv.w - W) <= 2 && Math.abs(cv.h - 693) <= 2, JSON.stringify(cv));
  check('drawing buffer == CSS box × pixelRatio 2 (sharp Retina)', cv.aw === W * 2 && cv.ah === 693 * 2,
    `${cv.aw}x${cv.ah}`);

  // 3. three controls (C-080): two range sliders + quality button
  const ui = await page.evaluate(() => ({
    sliders: document.querySelectorAll('input[type=range]').length,
    quality: Boolean(document.querySelector("button[aria-label='Water quality']")),
  }));
  check('three controls present', ui.sliders === 2 && ui.quality, JSON.stringify(ui));

  // 4. wiring: each control drives core state (read-only debug hook —
  // evaluate serializes, so call the hook functions inside the page)
  const state = () =>
    page.evaluate(() => {
      const d = window.__ZEN_POND_DEBUG__;
      return { koiCount: d.koiCount(), hour: d.hour(), tier: d.tier() };
    });
  const setRange = (i, v) => page.evaluate(([idx, val]) => {
    const el = document.querySelectorAll('input[type=range]')[idx];
    el.value = String(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [i, v]);
  await setRange(0, 16);
  await setRange(1, 23.5);
  const wired = await state();
  check('koi slider -> pod', wired.koiCount === 16, `koiCount=${wired.koiCount}`);
  check('time slider -> override', wired.hour >= 23, `hour=${wired.hour}`);
  const tier0 = wired.tier;
  await page.click("button[aria-label='Water quality']");
  const tier1 = (await state()).tier;
  check('quality button -> tier toggles', tier0 !== null && tier1 !== tier0, `${tier0} -> ${tier1}`);
  await page.click("button[aria-label='Water quality']"); // restore high

  // 5. visible mutation — decoded screenshots, not just state.
  // Lighting first (leave the scene at noon), so koi are counted in daylight.
  await setRange(1, 12);
  await page.waitForTimeout(1200);
  const day = decodePng(await page.screenshot());
  await setRange(1, 0.5);
  await page.waitForTimeout(1200);
  const night = decodePng(await page.screenshot());
  const dB = Math.abs(meanChannel(day, 2) - meanChannel(night, 2));
  const dR = Math.abs(meanChannel(day, 0) - meanChannel(night, 0));
  check('time slider visibly shifts lighting', Math.max(dB, dR) > 3,
    `mean ΔR=${dR.toFixed(1)} ΔB=${dB.toFixed(1)}`);
  await setRange(1, 12);
  await page.waitForTimeout(800);

  // Koi are staged in a fixed in-view grid: their swim depth is random, and a
  // single fish near the camera can outweigh sixteen distant ones in raw pixel
  // counts, which made this gate flaky.
  const staged = async () => {
    await page.evaluate(() => window.__ZEN_POND_DEBUG__.stageKoi());
    await page.waitForTimeout(150);
  };
  await setRange(0, 16);
  await staged();
  const o16 = countOrange(decodePng(await page.screenshot()));
  await setRange(0, 1);
  await staged();
  const o1 = countOrange(decodePng(await page.screenshot()));
  check('koi visibly appear/disappear', o16.n > 300 && o16.n > 3 * o1.n,
    `orange px in daylight: 16 koi=${o16.n} bbox=${o16.bbox}, 1 koi=${o1.n} bbox=${o1.bbox}`);

  await browser.close();
} catch (e) {
  fails.push(`fatal: ${e.message}`);
  console.error('FATAL', e);
} finally {
  preview.kill();
}
if (fails.length) {
  console.error(`SMOKE FAILED: ${fails.join('; ')}`);
  process.exit(1);
}
console.log('SMOKE PASSED');
