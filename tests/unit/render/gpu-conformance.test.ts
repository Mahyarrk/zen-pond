// SPDX-License-Identifier: MIT
// ADR-002 C-037 + ADR-003 R-006 — the conformance run executes the ACTUAL GPU
// pass (createWaterSim / STEP_FRAG) under headless Chromium WebGL and compares
// it per cell against the CPU reference at the 1e-3 float32 tolerance (and the
// documented half-float quantisation bound for the C-032 fallback). This file
// is the harness: it bundles tests/unit/render/gpu-conformance.page.ts with
// esbuild, injects it into a fresh headless Chrome page, and asserts on the
// results the page publishes at window.__conformance. The TS-mirror checks in
// conformance.test.ts stay as a fast regression net for stepHeights; they are
// NOT the C-037 evidence (gate audit t_31bb855d).
//
// Chrome resolution order: $PUPPETEER_EXECUTABLE_PATH, then the platform's
// system Chrome install (GitHub ubuntu runners ship google-chrome-stable;
// dev machines have the app). puppeteer-core is used deliberately — the
// C-013 blind gate forbids browsers-downloading dev tooling.
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'esbuild';
import puppeteer from 'puppeteer-core';
import type { Browser } from 'puppeteer-core';
import { WATER_CLAMP } from '../../../src/core/sim/water';

const STEPS = 120;

function resolveChrome(): string {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates: string[] =
    process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : process.platform === 'win32'
        ? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe']
        : [
            '/usr/bin/google-chrome-stable',
            '/usr/bin/google-chrome',
            '/usr/bin/chromium-browser',
            '/usr/bin/chromium',
          ];
  for (const c of candidates) if (existsSync(c)) return c;
  throw new Error(
    'no Chrome found for the C-037 GPU conformance run (set PUPPETEER_EXECUTABLE_PATH)',
  );
}

let browser: Browser | undefined;
async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = await puppeteer.launch({
      executablePath: resolveChrome(),
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--enable-unsafe-swiftshader', // allow software WebGL where no GPU exists (CI)
      ],
    });
  }
  return browser;
}

interface PrecisionRun {
  maxAbsError: number;
  gpuFinite: boolean;
}
interface ConformanceResult {
  webgl2: boolean;
  glRenderer: string;
  float32: PrecisionRun;
  'half-float': PrecisionRun;
}

async function runConformance(): Promise<ConformanceResult> {
  const bundled = await build({
    entryPoints: [new URL('./gpu-conformance.page.ts', import.meta.url).pathname],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  });
  const page = await (await getBrowser()).newPage();
  await page.goto('about:blank');
  await page.addScriptTag({ content: bundled.outputFiles[0].text });
  const result = await page.evaluate(() => ({
    ok: window.__conformance ?? null,
    error: window.__conformanceError ?? null,
  }));
  await page.close();
  if (result.error || !result.ok) {
    throw new Error(`in-page GPU conformance run failed: ${result.error ?? 'no result published'}`);
  }
  return result.ok as ConformanceResult;
}

describe('C-037 real GPU (WebGL) vs CPU reference conformance, 64x64 x 120 steps', () => {
  let result: ConformanceResult;

  beforeAll(async () => {
    result = await runConformance();
    expect(result.webgl2).toBe(true);
    // Evidence trail: which renderer executed the pass (SwiftShader in CI).
    expect(result.glRenderer.length).toBeGreaterThan(0);
  }, 180_000);

  afterAll(async () => {
    await browser?.close();
  });

  it('GPU pass agrees with the CPU reference within 1e-3 per cell (float32)', async () => {
    expect(result.float32.maxAbsError).toBeLessThanOrEqual(1e-3);
    expect(result.float32.gpuFinite).toBe(true);
  });

  it('GPU pass agrees within the documented half-float quantisation bound (C-032 fallback)', async () => {
    // q = 2*clamp/1024 per step, residues accumulate as a random walk:
    // q * sqrt(STEPS) — same derivation as conformance.test.ts.
    const q = (2 * WATER_CLAMP) / 1024;
    expect(result['half-float'].maxAbsError).toBeLessThanOrEqual(q * Math.sqrt(STEPS));
    expect(result['half-float'].gpuFinite).toBe(true);
  });
});
