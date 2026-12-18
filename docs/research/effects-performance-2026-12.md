# Effects Performance Baseline (M2.5 step 5, 2026-12-16)

Question: does the worst case in `core_mechanics.md` Section 8.19 (five Gambit effects plus a Warden pulse on a phone) fit in frame time? Answer: the effects themselves fit if pooled. The existing renderer does not leave room for them, because it relinks a shader every frame a projectile or pulse is alive.

## Method and limits (read first)
*   Real app, `ng serve`, headless Chromium (ANGLE + SwiftShader, CPU rendering, no GPU), viewport `375x812`, `deviceScaleFactor 2`, touch, via the live UI: five cloned starter drones with 1000 HP hulls (so the fight lasts), Tier III board (`threatLevel 20`), Warden contract, `Speed 2x`, 40 to 60 s, one run per setting.
*   GL calls were counted by wrapping `WebGL2RenderingContext` and the `requestAnimationFrame` callback was timed. **The time is main-thread JS per frame (simulation tick plus Three.js command submission), not GPU time and not wall frame rate.** SwiftShader rasterises on the CPU, so the container's wall frame rate (about `20 fps`) says nothing about a phone.
*   CPU throttling (`Emulation.setCPUThrottlingRate` `4` and `6`) is the only mid-range proxy available. It is a guess at "4 to 6 times slower than this container", not a measured device. **No real phone was measured. The owner must run the probe on one device before any number below becomes a gate.**
*   One fight per setting: no confidence interval. Treat differences under about `30%` as noise.
*   Files: `scripts` and raw frames are in the project folder `performance-budget/` (`bench.cjs`, `an.cjs`, `micro.js`, `run.cjs`, `*-frames.json`, `micro-result.json`).

## Measurements (current code, no special effects yet)
| Setting | JS ms per frame p50 | p95 | Draw calls p50 / max | Triangles p50 / max |
|---|---|---|---|---|
| 1x CPU | `5.1` | `13.0` | `134 / 205` | `7.4k / 9.2k` |
| 4x CPU | `15.2` | `29.9` | `102 / 122` | `6.6k / 7.9k` |
| 6x CPU | `23.6` | `50.2` | `159 / 186` | `7.7k / 8.4k` |

Frames split by whether any geometry was uploaded to the GPU that frame:

| Setting | Frames with uploads | p50 with uploads | p50 without |
|---|---|---|---|
| 1x | `64%` | `6.0 ms` | `2.7 ms` |
| 4x | `52%` | `19.4 ms` | `11.6 ms` |
| 6x | `33%` | `34.9 ms` | `21.1 ms` |

*   **A shader program is relinked on every frame that uploads geometry** (`linkProgram` per frame: `0.00` with no uploads, about `1.0` to `1.4` with uploads). Cause (inferred from the Three.js program cache, confirmed in the micro-benchmark below): `syncProjectiles` and `syncPulses` create and dispose a `MeshBasicMaterial` every frame. No persistent basic material keeps the program alive, so it is destroyed and compiled again each frame.
*   **Existing allocation is high before any effect:** the heap grows about `0.65` to `1.0 MB` per frame (`performance.memory`, all sources, not attributed). `8.19.2` says `0` allocations per frame for new effects; the baseline is nowhere near that, so the gate must compare with and without effects, not use an absolute.
*   **Per-frame geometry churn today:** `syncProjectiles` (one geometry per projectile), `syncPulses` (two per pulse), `syncTethers` (one per tether), `syncTacticalOverlays` (several per drone when overlays are on). `8.19.2` names only the pulse.

## Micro-benchmark: what the worst case costs
Stand-in scene (about `120` standard-material draws, `630x630` canvas), `gl.finish()` after each frame, `300` frames per row, desktop CPU, no throttle.

| Variant | CPU ms p50 | p95 | Shader links per frame | Buffer uploads per frame |
|---|---|---|---|---|
| Baseline | `0.4` | `0.7` | `0` | `0` |
| Warden pulse rebuilt per frame (today's code) | `8.6` | `11.7` | `2` | `8` |
| Warden pulse pooled | `0.4` | `0.6` | `0.01` | `0.03` |
| `12` pooled effect meshes | `0.7` | `0.8` | `0` | `0` |
| `12` effects plus pulse pooled (planned worst) | `0.6` | `0.8` | `0` | `0` |

*   Rebuilding the pulse is about `20x` the cost of drawing it from a pool, almost all of it from the relink. Pooling the effects costs about `0.3 ms` desktop, so about `1.5 to 2 ms` at the `4x` to `6x` proxy.
*   The relink vanished in an earlier run once any persistent `MeshBasicMaterial` had been compiled, so the cheapest single fix is one resident basic material. Uploads still remain (`8` per frame), so pooling is still the real fix.
*   Caveat: a phone driver caches linked binaries, so the relink may cost less than here. Uploads and allocation still cost.

## Fill rate (paper estimate, not measured)
*   **Correction to `8.19.1`:** at `375 px` wide the arena canvas is `315 px` (measured, `630` device px at `dpr 2`), not `375 px`. One unit is about `0.30` to `0.35` css px, not `0.36`; `70u` is about `21` to `25 px`.
*   A `160u` ring is about `96` to `112` device px in radius: a filled disc is about `29k` to `39k` px, `7%` to `10%` of the `397k`-px canvas. Five filled discs plus a `150u` pulse is at most `43%` to `58%` of one full-screen blend; real rings (annulus, dashes) are about half that. Order of magnitude: under one extra full-screen blend pass, well below one millisecond of GPU fill on a mid-range phone. **Fill rate is not the risk. Draw calls, uploads, relinks and GC are.**

## After pooling (2026-12-18, pulse, projectiles and tethers pooled)
Same probe, same setup (5 drones, Tier III, `375x812`, dpr 2, `Speed 2x`, 40 s, one fight per setting). Fights are live and random, so enemy counts differ between runs; **churn counts are comparable, milliseconds are only indicative.**

| Metric | Before (1x) | After (1x) | Before (4x) | After (4x) |
|---|---|---|---|---|
| Frames with a shader relink | `0.70` per frame | `0.03` | `0.44` | `0.17` |
| Frames with geometry uploads | `64%` | `13%` | `52%` | `30%` |
| JS ms p50 / p95 | `5.1 / 13.0` | `3.0 / 5.5` | `15.2 / 29.9` | `21.5 / 38.0` (not comparable: draw calls p50 `102` before, `185` after) |

*   The 4x row is confounded by a busier fight (`185` against `102` draw calls p50); do not read it as a regression or a gain. Only a fixed-seed replay would settle it.
*   The remaining relinks and uploads come from `ArenaVfxService` per-event effects and from rigs created at wave spawn (confirmed by timing: they land on event frames, not every frame). Shader signatures logged on those links include standard-material and flat-shaded programs, which match kill chunks.
*   **Heap churn attribution** (sampling heap profile, `40 s`, includes collected objects; shares of sampled bytes): object spreads `26%` (`__spreadValues`, immutable updates in the simulation and store), `patchState` of the signal store `7%`, ray and box intersection math `7%` + `4%`, obstacle danger `5%`, Three.js `getParameters` `6%`. The renderer pools were not among the top allocators. **Most per-frame allocation is the simulation and the store, not rendering.** Reducing it means changing how the engine and `CombatStore` update state each tick; that is a separate, riskier piece of work (replay determinism, Section 8.18) and is not part of this change.
