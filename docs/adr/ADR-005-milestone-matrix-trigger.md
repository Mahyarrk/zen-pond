# ADR-005: milestone full-matrix trigger — reconciling C-111 with owner-exclusive tagging

Status: APPROVED (2026-11-23; human maintainer's ruling, verbatim from his approval response: "(b) Approve narrow ADR amendment: full matrix may also run on maintainer-triggered dispatch (actor: Mahyarrk) for audit evidence")
Date: 2026-11-23
Scope: interpretation and supplement of ADR-001 C-111 only. No clause of ADR-001, ADR-002, ADR-003, or ADR-004 is changed, deleted, renumbered, or weakened. In particular C-111's budget intent (the full matrix never runs per PR, never routinely) is preserved verbatim.

## 1. The conflict (verbatim)

Three approved constraints collide at the v1 release gate:

1. **ADR-001 C-111** (docs/adr/ADR-001-zen-pond.md:119): "The full matrix (builds on ubuntu, windows, macos, plus bundle-size and precache-integrity checks) runs only on milestone tags, never per PR, per the standing CI budget constraint."
2. **Owner-exclusive tagging** — Mahyar's standing rules, codified as ADR-001 C-120 (docs/adr/ADR-001-zen-pond.md:125): "No bot may merge, tag, push to `main`, or change repository visibility; these remain Mahyar's exclusively." No milestone tag can legally exist at gate-audit time, because the release approval that would justify a tag comes only AFTER the gate PASS.
3. **The gate auditor's exact-head evidence requirement** — gate audit t_73732950 run 75 blocked `ci-missing`: "Provide a green milestone run whose headSha exactly matches 92715dd before resuming." Such a run is producible only via `workflow_dispatch` (a tag cannot exist yet). The same audit then vetoed (run 76, sole finding): ".github/workflows/milestone.yml:7 enables workflow_dispatch; ADR-001 C-111 restricts the full matrix to milestone tags, so the exact-head dispatch violates the approved clause and cannot qualify as compliant evidence." Required change per the veto: "Resolve through an approved ADR amendment or compliant tagged-run mechanism; do not claim C-111 compliance from workflow_dispatch evidence."

Result: under the C-111 text alone, compliant exact-head full-matrix gate evidence is impossible to produce before the approval the evidence exists to obtain. The gate is blocked by the spec, not by the code. The clause is at fault; this ADR resolves it.

## 2. Ruling

The full matrix is a MILESTONE-GATED run, not a tag-triggered one. A tag push is one lawful trigger; a gate-scoped `workflow_dispatch` on the audited exact head is the other, and exists precisely because tags are owner-exclusive (C-120) and cannot exist pre-approval. The budget constraint C-111 encodes — never per PR, never routinely — is fully preserved: the dispatch path is gated exactly as tightly as the tag path.

Clauses (new; no existing ID is reused or renumbered):

- C-130 The full matrix defined in C-111 runs only at a milestone/release gate: triggered either by an owner-pushed milestone tag, or by a single gate-scoped `workflow_dispatch` under C-131. It never runs per PR and never runs routinely.
- C-131 When a gate audit requires green full-matrix evidence with headSha exactly equal to the audited tip and no milestone tag can lawfully exist (C-120), the maintainer (actor `Mahyarrk`) dispatches `.github/workflows/milestone.yml` via `workflow_dispatch` on that exact audited head, at most one dispatch per audited head per gate audit. g-lead may execute such a dispatch only on the maintainer's explicit instruction per instance, and every run must be attributable to the maintainer's authorization. The two runs recorded in C-133 were executed by g-lead under the maintainer's live direction during this ruling's resolution and stand as recorded under C-133. Any other dispatch is a C-111 violation.
- C-132 A `workflow_dispatch` full-matrix run produced under C-131 whose headSha exactly equals the audited tip, with all matrix jobs green, is admissible gate evidence for C-111. The owner-pushed tag push remains the other admissible trigger; no third trigger exists.
- C-133 The authoritative usage record for this mechanism is the gate ticket that demanded each run, where every dispatch is recorded with its run ID and audited head (GitHub actor fields reflect the credential owner and are not the attribution mechanism — all g-team actions authenticate with the owner's fine-grained token). Founding runs, recorded on gate ticket t_73732950: run 45071974379 (event `workflow_dispatch`, headSha `a4c57a3dba75f5b28b0aff9a412fcc82284458f2`, SUCCESS) and run 45073801524 (headSha `92715ddd143225af7c17bb088d692a9a88d4baad`, SUCCESS, all four jobs green). Subsequent dispatches are recorded exclusively on their demanding gate ticket — this ADR does not enumerate them, so recording a new dispatch never requires an ADR edit. Recorded to date on gate ticket t_c333034f: runs 45076044615, 45077127357, and 45078041656 (headSha `1924bcf16e43b3d588bd91d33149718c6cb80e65`, SUCCESS, all four jobs green — the dispatch for this gate audit attempt, executed by g-lead on the maintainer's standing instruction).
- C-134 `.github/workflows/milestone.yml` retains its `push: tags: 'v*'` trigger and its `workflow_dispatch` trigger; the dispatch trigger exists solely for the C-131 gate path. C-112 is unchanged: no workflow publishes, merges, tags, or deploys.

## 3. Basis on current tip

Audited tip: `92715ddd143225af7c17bb088d692a9a88d4baad` (PR #4 head, re-verified 2026-11-23 via `gh pr view 4 --repo Mahyarrk/zen-pond --json headRefOid`). Everything else on this tip passed the gate audit: exact-head per-PR run 45073357918 and exact-head full-matrix run 45073801524 both green, auditor and contributor families differ, all prior findings resolved. The C-111 trigger question was the sole veto finding.

## 4. Rejected alternatives

- R-A: Keep C-111 literal (tags only) and have Mahyar tag before approval. Rejected: a milestone tag asserts a release that has not been approved; it inverts the gate order C-120/C-121 establish and forces an owner action on evidence that cannot yet exist.
- R-B: Claim the per-PR CI as full-matrix evidence. Rejected: the per-PR job is single-OS by C-110 and does not run the windows/macos matrix or the integrity job's full scope; substituting it silently weakens C-111's coverage, which this ADR may not do.
- R-C: Delete `workflow_dispatch` from milestone.yml. Rejected: it removes the only mechanism that can produce exact-head gate evidence pre-tag, recreating the deadlock at every future release gate.

## 5. Risks

- R-001 (medium; C-131, C-132): `workflow_dispatch` could be invoked outside a gate, violating C-111's budget intent in practice. Mitigated by C-131's one-dispatch-per-audited-head limit, C-133's mandatory run-ID recording on the gate ticket, and the auditor's ability to verify `event` and `headSha` via the GitHub API.
- R-002 (low; C-134): the dispatch trigger remains visible in the public repo's workflow file. Acceptable: it executes nothing beyond a build/test matrix, and C-112 still forbids any publish/deploy step.
