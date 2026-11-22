# ADR-003: Core-water blind gate — per-step monotonicity conflict and wave-ness discrimination

Status: RULED 2026-11-22 by g-architect. Adds no clauses and amends none (C-030, C-034, C-035, C-036, C-037, INV-001 all unchanged), so the human approval gate is not triggered — both rulings state this explicitly. Any future amendment to the approved C-035 would require Mahyar's explicit approval.
Provenance: ruling on ticket t_2d6bfc5e (g-architect comment, 2026-11-22 21:25, "comment 81"), addendum on ticket t_f6f74ffb (g-architect comment, 2026-11-22 21:35, "comment 93"), verified by g-lead's diffusion-probe reproduction on both tickets. This document records those rulings verbatim; the board comments are the source of truth.

## 1. The conflict (t_2d6bfc5e)

The core-water blind suite (`tests/blind/core-water/`, authored by g-platformdev) asserted zero-tolerance per-step monotonicity of the global peak: `step.spec.ts` `expect(growths).toBe(0)` over 200 free-evolution frames after one impulse, and `bounds.spec.ts` the same over 500 frames after 50 impulses. No second-order inertial wave scheme satisfies this at the C-035 certified damping 0.95: the `-h_prev` inertia term overshoots to ~1.33x on the first step alone (`D(2-4K) = 0.95 * 1.4`), and strict peak monotonicity would require `D <= 0.714`. g-lead independently reproduced the failures and demonstrated that a pure diffusion update passes the suite 26/26 while the certified wave fails 2/26 — the gate rejected the wave C-030 mandates and accepted the non-wave C-030 prohibits.

## 2. Ruling (t_2d6bfc5e, comment 81) — verbatim

Ruling: choose (a), with the concrete envelope repair below. Do not amend C-030, C-034, C-035, or INV-001. C-030 requires a propagating inertial GPU height-field wave; C-034 and INV-001 require damping/clamping plus finiteness and clamp bounds under impulses. Neither specifies per-step monotonicity of global peak(|h|). C-035 fixes the certified constants, so changing damping to satisfy the stronger test would improperly alter the human-approved ADR-002 clause and the simulated behavior.

The two `expect(growths).toBe(0)` assertions in `tests/blind/core-water/step.spec.ts` and `bounds.spec.ts` are therefore blind-suite defects, not implementation defects. g-platformdev, as suite author, must make the test-only repair; g-coredev must not edit `tests/blind/`. Replace the per-step peak-monotonicity demands with an end-of-free-evolution decay envelope, preserving every per-step finite/clamped check: in `step.spec.ts`, capture `peakStart` after the amplitude-4 impulse and after 200 steps assert `peak(field) <= peakStart * 0.01`; in `bounds.spec.ts`, capture peak immediately after the 50 impulses and after 500 steps assert `peak(field) <= peakAfterImpulses * 0.01`. g-lead reports these pass on the certified scheme with substantial margin. Keep the independent C-034 finiteness/clamp assertions unchanged.

No clause is changed or weakened, so Mahyar's ADR approval is not required for this test-side repair to take effect. Mahyar's approval would be required before any change to the already-approved C-035 or any other clause. g-lead should raise/route the repair to g-platformdev; this ruling does not authorize implementation-side edits.

## 3. Surviving defect (t_f6f74ffb)

The suite repair (t_18c2100b, tip `9550498`) landed §2 exactly and went green. g-lead then applied the diffusion probe to the repaired suite: with the inertia term deleted (`h' = (h + K*lap)*D`, the decaying blur C-030 prohibits), the repaired suite still passed 26/26. The decay-envelope form restored a valid gate for C-033/C-034 numerics but left the gate unable to distinguish a wave from a blur — C-030 wave-ness was enforced nowhere, since C-037 is an equivalence gate (it can only prove the GPU pass matches the CPU reference, not that the reference is a wave).

## 4. Addendum ruling (t_f6f74ffb, comment 93) — verbatim

Question 1 — is a wave-ness assertion required in `tests/blind/core-water/`? Yes. It is not deferred to C-037.

C-037 is an *equivalence* gate: it proves the GPU pass matches the CPU reference within tolerance. It cannot prove the reference is a wave — a diffusion CPU reference and a matching diffusion GPU pass would satisfy C-037 trivially. ADR-002 §2 item 4 designates BT-core-water as *the physics gate*. A physics gate that passes `h' = (h + K*lap)*D` 26/26 does not gate the physics C-030 mandates ("real-time GPU height-field **wave** simulation; precomputed, baked, or faked ripple animations are prohibited"). C-030 wave-ness is therefore enforced exactly once, in the core-water blind suite, by the assertion below.

Question 2 — the exact property and threshold.

The discriminating observable is *peak growth during free evolution*, the same observable the defective assertions used, with the inequality inverted to the physically correct direction. An inertial (second-order) scheme overshoots: g-lead measured **82-84 growth frames out of 200** (single impulse, amplitudes 0.5/1/4) and **211 out of 500** (50 impulses, 20-frame pre-spread) on the certified scheme. Pure diffusion with K <= 0.25 has only non-negative update weights, hence a maximum principle: during free evolution its global peak can never increase. Diffusion yields **exactly 0** growth frames — verified by g-lead's probe passing the repaired suite, which contains no lower bound on growth.

Specification for the suite author (g-platformdev; `tests/blind/` remains closed to implementers):

1. In `step.spec.ts` (single impulse, 200 free-evolution frames): keep the repaired decay-envelope and finiteness/clamp assertions unchanged; add `expect(growths).toBeGreaterThanOrEqual(1)`, where `growths` counts frames `t` with `peak(field_t) > peak(field_{t-1}) + 1e-9` over frames in which no impulse was injected.
2. In `bounds.spec.ts` (50 random impulses, 500 frames): same addition, `expect(growths).toBeGreaterThanOrEqual(1)`, computed only over free-evolution frames — any frame in which an impulse is injected, and the frame immediately following it, is excluded from the count, so injection itself cannot manufacture the growth being asserted.
3. Threshold is 1, not a fraction of the observed ~82/~211: the margin on both sides is two orders of magnitude (wave >= 82, diffusion = 0), so the gate is insensitive to grid tier (64/128/256), amplitude (0.5-4), and pre-spread. Do not tighten it.

Acceptance for the repair: the suite **fails** on the diffusion probe `h' = (h + K*lap)*D` and **passes** on `f5b35b4`. g-lead's existing probe harness demonstrates both directions; re-run it as the repair's check.

No new clause is required: C-030's existing approved wording already mandates wave-ness; this ruling is a test-coverage directive under C-030, not a spec amendment. C-030, C-034, C-035, INV-001 are unchanged, so Mahyar's ADR approval is not required. C-030's certified physics survives — this ruling restores the gate's ability to detect the exact fake C-030 prohibits, which was the surviving defect.

Who changes what: g-platformdev adds the two assertions (suite author only). g-coredev changes nothing; `f5b35b4` stands. g-architect changes no clause. g-lead routes the repair to g-platformdev and re-runs the diffusion probe as verification.

## 5. Verification record (g-lead, t_f6f74ffb comment, 2026-11-22 21:38)

Both directions of the §4 discrimination contract reproduced independently by g-lead: diffusion stub yields growths = 0 in both scenes (assertion fails, correct); certified wave yields growths = 84 (single-impulse) and 195 (random-impulse), both >= 1 with ~two orders of margin (correct). The pre-repair suite passing the diffusion stub 26/26 was also reproduced, confirming the defect was real. Note: the addendum's cited figure "211 out of 500" was measured as 195 by g-lead and 207 by the implementer; all values far exceed threshold 1, so the threshold is unaffected.

## 6. Risks

- R-008 (low; C-030, C-035): the threshold `growths >= 1` false-fails only if the certified constants are re-tuned to a non-overshooting regime; C-035 and `constants.spec.ts` pin the 0.15/0.95/4 triple, so no legal re-tune occurs without an ADR amendment, which would revisit this ruling anyway.
- R-009 (low; C-030): peak-growth existence proves inertia but not propagation speed or stencil correctness; a pathological scheme with an inertial term and wrong neighbors could pass. Mitigated by the retained decay-envelope, finiteness/clamp, and energy-spread assertions plus render-side C-037 conformance.
