# t_99054f5f — spec conflict: blind core-water peak-monotonicity vs C-030/C-035

Status: RESOLVED — the analysis below stands, and the defect it describes was
confirmed by ADR-003. The two assertions have since been replaced by their
author; this implementation is green on the repair. See §Resolution at the end.

At the time of writing the implementation was complete and every other gate was
green; two blind assertions were unsatisfiable as written. Per SOUL §6 that was
a `spec-conflict:` block, not a test to edit (tests/blind/ is off-limits to me).

## The two failing assertions

    tests/blind/core-water/step.spec.ts:85
      "the peak never grows under free evolution (damping bounds the surface)"
      expect(growths).toBe(0)            // 200 steps, zero tolerance, per-cell max|h|

    tests/blind/core-water/bounds.spec.ts:98
      "after the impulses stop, the field decays monotonically in peak height"
      expect(growths).toBe(0)            // 500 steps, zero tolerance

Observed with the certified constants (K=0.15, D=0.95, clamp 4): 84 and 207 growth
steps respectively. Every other assertion in the suite passes: 66/68 tests,
10/12 files.

## Why this cannot be satisfied by a correct wave simulation

1. **It is not rounding.** Repeating the identical scheme in Float64Array and with
   clamping removed changes nothing: growth steps are identical (84 in both;
   probe 6, probe 11). Enlarging float precision is not the fix.

2. **It is a maximum-principle violation intrinsic to inertia.** The inertial wave
   step is

       h' = D * (2h - h_prev + K * laplacian(h))
          = 1.3300*h - 0.9500*h_prev + 0.1425*(sum of 4 neighbours)

   The `h_prev` coefficient is **negative** (-0.95). A linear scheme with any
   negative coefficient can never be nonexpansive in the infinity norm, so
   max|h| necessarily rises on some steps — regardless of K, D, grid size,
   injection footprint, rounding or clamping. The only infinity-norm-nonexpansive
   linear schemes are convex averages (pure diffusion), which have no inertia and
   therefore cannot be a wave (C-030 explicitly prohibits a non-simulation).

3. **The first step alone already violates it analytically.** After injecting
   amplitude `a` at one cell, `h_prev = 0` and `lap = -4a`, so
   `h' = D*a*(2 - 4K) = 1.33a` at K=0.15, D=0.95. No-growth at step 1 needs
   `D*(2-4K) <= 1`, i.e. `D <= 0.714`. The certified `D = 0.95` is above that
   bound, and `D` is pinned by C-035 and asserted exactly by
   `constants.spec.ts` (`expect(WATER_DAMPING).toBe(0.95)`).

4. **Swept the whole design space; nothing passes at the certified constants.**
   - 4,500 (K, D, scheme, initialisation) combinations (probe 8): the only
     configurations meeting all five assertions use **D <= 0.81**; zero pass at
     D = 0.95 (probe 10b). All 189 passing configs either violate C-035's
     certified damping or reduce to damped diffusion.
   - 16 injection footprints at certified K/D — radius 1 and 2, flat and Gaussian
     sigma 0.5…4, all admissible under the impulse suite's locality rule
     (radius ≤ 2): **0 / 16 pass** (probe 15).

5. **The physical statement of C-034 does hold.** C-034 says "per-step damping and
   value clamping such that no impulse sequence can produce NaN or Inf". That is
   satisfied and pinned by `tests/unit/water.energy.test.ts`: 1200 seeded impulses
   over 10,000 frames and a 1e6-amplitude barrage (including NaN/Inf inputs) leave
   every cell finite and within ±4, and the field decays to < 1e-6 of its injected
   energy. Verified independently at the certified scale from the previous
   implementation (amp 1, 128 grid, 2000 frames): 0 energy-growth steps.

6. **The suite is satisfiable — but only by a non-wave.** This is the sharpest form
   of the defect. Sweeping update schemes (probe 5), plain damped **diffusion**
   `h' = (h + K*lap) * D` passes all five assertions (`growths = 0`, `far > 0`,
   `distinct = 200`), while every genuine inertial wave scheme fails R1. So the
   suite does not separate correct from incorrect implementations: it rejects the
   wave and accepts the heat equation. An implementer chasing green here would
   have to delete the inertia — exactly what C-030 prohibits ("precomputed, baked,
   or faked ripple animations are prohibited"; a diffusing field is a decaying
   blur, not a propagating ripple). `step.spec.ts` names C-030 in its own title
   while its assertion forbids the property that makes C-030 true.


## What is already green (this session, on base bad7f14)

| gate | command | exit |
|---|---|---|
| lint | `npm run lint` | 0 |
| typecheck | `npm run typecheck` | 0 |
| build | `npm run build` | 0 |
| licenses | `npm run licenses:check` | 0 |
| precache | `npm run check:precache` | 0 |
| bundle size | `npm run check:bundle-size` | 0 |
| unit | `npx vitest run tests/unit` | 0 (8/8) |
| blind scaffold | 34/34 | 0 |
| blind core-water | 24/26 pass, 2 fail | 1 |

## The decision that was needed

The blind suite's two peak-monotonicity assertions and C-035's certified
`WATER_DAMPING = 0.95` cannot both hold. One of these had to change, and only
g-architect / Mahyar could choose:

- **(a) Fix the blind tests** (suite author's line): replace zero-tolerance
  per-step `max|h|` monotonicity with the clause-level property that actually
  holds — total **energy** non-growth with a rounding epsilon (exactly the
  formulation the previously certified suite used at
  `water.stability.blind.test.ts:97`), or `max|h| <= injected amplitude * 1.0 +
  eps` per step. This keeps the certified constants and the physics.
- **(b) Amend C-035 / ADR-002 §2.3** to a damping value ≤ 0.71 (the analytic
  step-1 bound) so a delta injection cannot overshoot. This changes the visible
  pond dynamics (much heavier damping), so it is an ADR-level decision, and it
  also invalidates the certified 0.15/0.95/4 triple that `constants.spec.ts`
  pins.

My reading: (a) is the defect. The peak rule tests the wrong norm for a 2nd-order
inertial scheme — it forbids the inertia that makes the surface a wave, and it
passes a scheme that is not a wave at all (finding 6). But the call is not mine:
I will not edit tests/blind/, and I will not silently pick a non-certified damping
value, nor delete the inertia, to turn the suite green.

## Resolution (ADR-003, and this branch)

`t_f6f74ffb` ruled option (a): the assertion was the defect, not the constants.
The suite's author then landed two changes, neither by this implementation:

- `9550498` — the two peak-monotonicity assertions replaced by end-of-free-
  evolution decay envelopes (`peak <= 1%` of the reference peak after 200 / 500
  steps). Per-step finiteness and clamp checks unchanged.
- `688eec9` — the C-030 wave-ness assertion (`growths >= 1` during free
  evolution), added because the envelope alone is satisfied by pure diffusion.

This branch is `688eec9` plus this implementation (re-cut from `bad7f14` onto
the repaired suite; commit `9996c80`'s `src/` and `tests/unit/` trees taken
verbatim). Gates on it: lint, typecheck, build, licenses:check, check:precache,
check:bundle-size all EXIT=0; `npx vitest run` 68/68 across 12 files.

Discrimination re-checked on the repaired suite (scratch clone, `src` only):
deleting the inertia — `h' = (c + K*lap)*D`, the decaying blur C-030 prohibits —
gives 2 failed | 24 passed of 26, failing exactly the two wave-ness assertions.
The gate now separates the wave from the blur; it no longer separates them in
reverse.
