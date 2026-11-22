# Security advisories — recorded dispositions

## Accepted-risk advisories (v1)

### tinypool@1.1.1 — GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr

- **Source:** transitive via `vitest ^3.0.0` (declares `tinypool ^1.1.1`); dev/CI-only dependency, never shipped — absent from the production bundle.
- **Discovered:** `npm audit` on `integrated-v1`, 2026-11-23 (2 CRITICAL findings).
- **Advisories:**
  - GHSA-5gmw-xhrv-c9v3 — prototype pollution → RCE via worker options; vulnerable ≤ 2.1.0.
  - GHSA-85c8-ppgw-ccpr — prototype pollution gadget → RCE via `run()` options; vulnerable < 2.1.2.
- **Why no upgrade:** no patched 1.x release exists (1.1.1 is the last 1.x; fixes landed in 2.1.1/2.1.2, unsupported by vitest 3). The only fix path is the vitest 3→5 major upgrade; a forced `overrides` to tinypool@2.1.2 was rejected as API-breaking against vitest's declared major range.
- **Disposition:** **accepted risk for v1** by maintainer ruling of Mahyar, 2026-11-23 (rationale: vitest-internal worker pool, dev/CI-only, absent from the shipped bundle). The ruling's record is the gate card comment: g-team task `t_b9d5363c`, g-lead comment "Mahyar's C-011 disposition (2026-11-23, live chat): RISK ACCEPTED for v1."
- **Remediation:** vitest ^5 major upgrade, tracked as a post-v1 / v1.1 work item on the board after release.

## CI milestone evidence (C-105/C-110/C-111)

Milestone run **45071974379** (GitHub Actions, `workflow_dispatch` on `integrated-v1`):

- Head SHA `a4c57a3dba75f5b28b0aff9a412fcc82284458f2` — run `headSha` verified equal to the branch tip at dispatch (exact-head evidence; the earlier stale-SHA defect is closed).
- All 4 jobs success: build (ubuntu, windows, macos) + integrity.
- Exact total bundle size, all dist assets, zlib level 9 (same method as `scripts/check-bundle-size.mjs`):

| asset | gzip (B) |
|---|---|
| dist/assets/index-*.js | 127,542 |
| dist/icons/apple-touch-icon.png | 726 |
| dist/icons/icon-192.png | 759 |
| dist/icons/icon-512.png | 1,212 |
| dist/index.html | 327 |
| dist/manifest.webmanifest | 238 |
| dist/sw.js | 813 |
| **TOTAL gzip** | **131,617** |

Raw total 502,414 B; total gzip **131,617 bytes** ≤ 4,194,304 (4 MB) — C-105 satisfied. The CI integrity job independently printed `bundle size ok: 0.13 MB gzip (limit 4 MB)`; precache-integrity and LICENSES-drift checks green in the same run.
