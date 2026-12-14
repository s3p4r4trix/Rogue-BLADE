# Gambit loadout search driver (M2.9 step 1) - design

Status: awaiting approval. Date: 2026-12-14.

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
- **Candidates:** every one-slot loadout from the chosen sensor's triggers x all actions (read from `AVAILABLE_TRIGGERS` / `AVAILABLE_ACTIONS`), capped at 200 (my call: if more, take a seeded sample so the cap is reproducible).
- **Screen then promote (my call):** screen every candidate at 20 runs, promote the top 20 to 100 runs. Screening only prunes; it never certifies. Why: 6-run cells cannot certify 80%.
- **Hill-climb:** from the best promoted one-slot loadout, add one gambit at a time (each of the remaining pairs, 100 runs) up to the processor's slot count.
- **Confirm:** the best loadout and the default-routines baseline each run 100+ runs at seed offset 1000+. Verdict uses only these numbers.
- **Output:** table of top loadouts and the gate verdict (default rate and upper bound, answer rate and lower bound, loadouts evaluated), plus `--out` raw JSON. "No loadout" claims are labelled as covering the searched set only.
- **Breadth check:** a separate mode takes the confirmed answers across a tier's pairings and reports whether any single loadout passes more than half.
- **Hill-climb cost (my call):** each extension step reuses the screen-then-promote path (every remaining pair at 20 runs, top 20 at 100), so a step costs about 7 min, not 51.
- **Budget:** search per cell about 15 min for one-slot screen plus promote, about 7 min per extension step, confirmation about 1 min. Sequential for v1 (4 cores here; parallel workers are a later option, not needed to ship).
- **Tests:** unit tests for enumeration, cap sampling, screening/promotion and verdict logic (pure `.mjs`, no Angular), next to `wilson.test.mjs`.
- **Docs:** `docs/development_protocols.md` Section 3 gets the new command; roadmap step 1 is trimmed to what remains (reference-build refresh if deferred).

## Left to the builder
Batch-mode message shape between driver and spec, exact screening/promotion sizes after timing, file layout of the pure search module.
