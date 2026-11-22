import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { webkit } from 'playwright';

const BASE_URL = 'http://127.0.0.1:4173/zen-pond/';
const preview = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore', cwd: '/tmp/zen-pond-fix' });
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(BASE_URL).then((r) => r.ok).catch(() => false);
  }
  const browser = await webkit.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(1500);
  const setRange = (i, v) => page.evaluate(([idx, val]) => {
    const el = document.querySelectorAll('input[type=range]')[idx];
    el.value = String(val);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, [i, v]);
  await setRange(0, 16);
  await setRange(1, 12);
  await page.evaluate(() => window.__ZEN_POND_DEBUG__.raiseKoi());
  await page.waitForTimeout(2000);
  writeFileSync('/tmp/probe-raised.png', await page.screenshot());
  console.log('console errors:', errs.length);
  await browser.close();
} finally {
  preview.kill();
}
