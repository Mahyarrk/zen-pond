# Security Advisories — Dispositions

## Advisory disposition log

Per ADR-001 C-011, every accepted security risk must be documented in the repository.
This file is that record. Each entry states the advisory, the affected component,
the disposition, the rationale, and the remediation path.

### GHSA-5gmw-xhrv-c9v3 / GHSA-85c8-ppgw-ccpr — tinypool@1.1.1

- **Component:** `tinypool@1.1.1`, transitive dependency of `vitest@^3` (devDependency).
- **Disposition:** RISK ACCEPTED for v1 — Mahyar, 2026-11-23.
- **Rationale:**
  - tinypool is vitest's internal worker pool; it executes only in dev/CI test runs
    and is absent from the shipped production bundle (131,617 bytes total gzip —
    verified by the C-105 bundle-size gate).
  - No patched 1.x release exists; the fixes land in tinypool 2.1.x, which is not
    supported by vitest 3.
  - A forced override to tinypool 2.1.x was evaluated and rejected as API-breaking
    for vitest 3's worker protocol.
- **Remediation:** upgrade to `vitest ^5` (which pulls a patched tinypool), tracked
  as post-v1 work in kanban task t_19307fab. Not deferred silently — this entry
  satisfies C-011's in-repo documentation requirement for v1.
