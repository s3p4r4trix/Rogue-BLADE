# Gambit loadout search driver (M2.9 step 1) - design

Status: approved with timing check (Timmy, 2026-12-14); revised after recon. Date: 2026-12-14.

## Intent and why
M2.9 steps 2, 5 and 6 each ship only if they pass the win-rate gate (`docs/roadmap.md`, "The Win-Rate Gate"): default routines win <= 50% and some loadout wins >= 80%, at 100+ runs per cell, on confirmation seeds never used in the search, with Wilson bounds agreeing (default upper <= 60%, answer lower >= 70%). `npm run sim` plays one given loadout. Nobody can check the gate by hand, so without a search driver those steps ship on guesses.

## Goals
- `npm run sim:search` (new, `scripts/sim-search.mjs`) takes a build, a tier and a sensor, runs the gate's candidate search and prints a gate verdict with Wilson intervals.
- Search seeds and confirmation seeds are separate by construction (confirmation uses `--seedOffset >= 1000`; search uses offset 0).
- Reference builds in `scripts/sim/reference-builds.json` are refreshed for the Credits/Scrap economy (`core_mechanics.md` Section 6.8.7 point 8).

## Non-goals / anti-goals
- No balance changes, no new triggers, no Tier IV, no squad search. The driver reports; it never edits numbers.
- Must not weaken the fixed protocol in `docs/development_protocols.md` Section 3. A verdict that skips confirmation is a failure of this tool, even if it is faster.

## Constraints
- `CombatEngineService` needs an Angular injection context, so fights run only inside the vitest sim spec (`src/app/sim/battle.sim.spec.ts`).
- Measured 2026-12-14 (4-core cloud box, Tier II reference build, one process): about 0.15 s per fight plus about 10 s Angular startup per invocation (100 runs: 25 s; 600 runs: 102 s). 200 loadouts x 100 runs is about 51 min per cell sequential; the runner's 0.2 s estimate is close.
- Pairing across loadouts is partial; compare by Wilson intervals only.

## Approaches
1. **Hybrid (chosen by Timmy):** node driver owns enumeration, screening, hill-climb and confirmation; the sim spec gains a batch mode (many loadouts per Angular start). Trades a medium-size change for one Angular start per round.
2. Pure wrapper around `npm run sim`: smallest, but pays Angular startup per call and cannot drop weak loadouts early.
3. Search loop inside the spec: fastest, but grows a 273-line spec and is hard to test outside Angular.

## Design (my calls, flagged)
Recon correction (2026-12-14): the sim spec already plays many builds per Angular start (each build is one cell, and per-drone `gambits` already take `[triggerId, actionId]` pairs), and the catalog has only 8 triggers and 9 actions. With one sensor that is about 4-5 usable triggers x 7 usable actions, roughly 30 one-slot candidates, far under the gate's 200 cap. So the screen-then-promote stage in the first draft is dropped (YAGNI): every candidate runs the full 100 runs.
- **Candidates:** every one-slot loadout from the sensor's triggers (no `requiredSensor`, or `requiredSensor` equal to the sensor's name) x actions usable by the build (Piercing Dash needs the Dagger form, Focus Fire needs a Leader). Cap 200 as a guard; if exceeded, take a seeded sample (my call) so the cap is reproducible.
- **Catalog source (my call):** the spec gets a catalog-dump mode that prints trigger/action/sensor data, so the node driver never re-parses TypeScript.
- **Search (offset 0, 100 runs per candidate):** score every one-slot loadout; take the best; hill-climb by appending one pair at a time (a trigger appears at most once per loadout, as in the Workshop UI, so only player-programmable loadouts can certify the gate; all remaining such pairs, 100 runs each) up to the processor's slot count; stop early when no extension beats the current best by a Wilson-overlap-free margin (my call: otherwise stop at the slot cap).
- **Confirm:** only the single best loadout by search rate (ties: fewer slots, then id order) and the default-routines baseline run 100+ runs at seed offset 1000+. Confirming several and picking the best would reintroduce selection bias. The verdict uses only these numbers.
- **Verdict:** default wins <= 50% and upper bound <= 60%; answer wins >= 80% and lower bound >= 70%.
- **Output:** top loadouts table, verdict, loadouts evaluated, `--out` raw JSON. "No loadout" claims are labelled as covering the searched set only.
- **Breadth check:** separate mode: takes confirmed answers across a tier's pairings and reports whether any single loadout passes more than half.
- **Budget (measured timing above):** one-slot stage about 30 x 100 fights = 7-8 min; each extension step about 7-8 min; confirmation about 1 min. Sequential for v1; 4 cores here, parallel workers not needed to ship.
- **Tests:** pure `.mjs` unit tests (enumeration, cap sampling, extension, verdict) next to `wilson.test.mjs`, run by `npm run check`.
- **Docs:** `docs/development_protocols.md` Section 3 gets the command; roadmap step 1 is trimmed to what remains.

## Left to the builder
Catalog-dump line format, file layout of the pure search module.
