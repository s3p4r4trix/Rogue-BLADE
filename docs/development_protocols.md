# Engineering Protocols & Guidelines: Rogue:BLADE

This document outlines coding standards and protocols for handling file complexity and modularization.

## 1. Monolithic File Refactoring Guidelines

To maintain code readability and keep the project maintainable, large or highly complex source files must be refactored into smaller, cohesive units.

### A. Trigger Criteria
A file must be prioritized for refactoring when it exhibits a **Single Responsibility Principle (SRP) Violation**: the class, service, or module handles multiple distinct concerns (e.g., mixing UI command inputs, physics mechanics, collision detection, and projectile updates in a single loop).

### B. Architectural Pattern: The Orchestrator
When refactoring a monolithic class or service, default to the **Orchestrator Pattern**:
*   The original class/service remains as a thin orchestrator or coordinator.
*   The complex sub-tasks are delegated to dedicated, single-purpose sub-services.
*   The orchestrator injects these sub-services and coordinates the step-by-step pipeline.

### C. File Location & Naming Conventions
*   **Location**: Sub-services must be located in the same directory as the orchestrator to keep related logical domains cohesive.
*   **Naming**: Name the sub-services clearly, suffixed by their specific concern (e.g., `combat-engine.service.ts` delegates to `collision-resolver.service.ts` and `projectile-manager.service.ts` in `src/app/services/`).

---

## 2. Code Standards

*   **JSDoc Documentation**: Every method and complex logic block must have JSDoc comments explaining the **WHY** (design rationale, mathematical logic), not just the **WHAT**.
*   **Descriptive Naming**: Do not use short or ambiguous variable names. Use descriptive, meaningful, and self-documenting names.
*   **Language**: All text, comments, variable names, and documentation must be in English.

---

## 3. Balance Measurement Protocol

Every balance number in `docs/core_mechanics.md`, `README.md`, a PR, or a reply comes from `npm run sim`. One fixed protocol keeps numbers comparable across PRs.

*   **Command**: `npm run sim` runs the reference builds in `scripts/sim/reference-builds.json` at Tiers I-III (Tier IV via `--tiers`). Pass `--builds <file>` for your own builds or squads (same JSON shape: per drone `parts`, `gambits`, and `role` of `SOLO`, `MASTER`, or `SLAVE` for squad links, where a Leader needs a `semiAI` part and a Follower follows the squad's Leader; optional top-level `overrides` for what-if part stats). Bad files fail loudly: unknown keys, slots, part ids, or override fields, empty squads, and a Follower without a Leader all exit non-zero, `--tiers I,III` to narrow tiers, `--runs <n>` for more runs, and `--out <file>` to keep raw per-fight outcomes. Per drone, `targetPriority` (Section 7.4 of `core_mechanics.md`) sets the Workshop target setting. `--startHull <fraction>` (default `1`) starts every player drone at that fraction of max hull, for Elite and Boss nodes fought from carried-over hull (`core_mechanics.md` Section 6.10.6 uses `0.6`); a run with it below `1` is not comparable with a fresh-hull number. `--seedOffset <n>` shifts every seed so a number tuned on one set of fights can be **confirmed on unseen fights**: tune on offset `0`, quote the offset `1000` (or higher) result, since a tuned cell overstated its win rate by about five points when re-run (Tier III Phalanx rebalance). Top-level `whatIf` in a builds file patches `enemyStats`, `effectiveness`, `tierScaling`, or `wavePlans` for one invocation, to measure a candidate change before touching production numbers.
*   **Fixed rules** (in `scripts/sim.mjs`, not options): fresh run (no run scaling exists since the Threat Bar, `core_mechanics.md` Section 6.0); every fight runs to settlement, and a fight still open `1800 s` past the contract length is reported as unsettled and counted as a loss (a fight where drones and hostiles never engage can reach this cap, so a few unsettled fights are an engine finding, not a tool error); at least `100` runs per cell (one build at one tier), in multiples of 4; the enemy mix and contract length come from the mission generator (`src/app/utils/contract-generation.utils.ts`), with run `r` fighting resistance profile `r mod 4`; win and any-death rates print with Wilson 95% score intervals.
*   **Reading results**: Two builds differ only when their intervals do not overlap. Quote the interval, not just the rate. Fights are seeded per run index (`core_mechanics.md` Section 8.18), so rerunning the same config prints identical numbers, and a changed number means the code or config changed, not luck. Every build in one invocation sees the same seed per run index, but fights decorrelate after the first differing action, so the interval comparison still applies. Adding or reordering a combat random draw shifts every seeded outcome: re-run the sim for any figure you quote.
*   **Loadout search (`npm run sim:search`)**: finds the best Gambit loadout for one single-drone reference build and judges the M2.9 win-rate gate. Usage: `npm run sim:search -- --build "<build name>" --builds scripts/sim/reference-builds.json --tier <I|II|III|IV> [--out <file>] [--maxSlots <n>] [--confirmOffset <n>] [--workers <n>]`. It plays every one-slot loadout the build's sensor, form and role allow (capped at `200`, sampled with a fixed seed), then appends one pair at a time up to the processor's slot count (a trigger appears at most once per loadout, as in the Workshop), keeping an extension only when its Wilson interval sits wholly above the current best's. Every candidate runs `100` fights at seed offset `0`. Only the climb's final loadout and the build's default routines are replayed at `--confirmOffset` (default and minimum `1000`), and the verdict (`default <= 50%` with Wilson upper bound `<= 60%`; answer `>= 80%` with Wilson lower bound `>= 70%`) uses those confirmation numbers alone. "No loadout passes" covers only the searched set. Runtime on a 4-core box: about `0.15 s` per fight plus `10 s` per Angular start, so one cell takes roughly 8 minutes for the one-slot stage plus about 8 per extension step. `--workers <n>` (integer `>= 1`, default `min(4, cores)`) splits each round's loadouts across `n` concurrent sim processes with byte-identical results (seeds depend only on run index and offset); measured 8 cells x 100 fights at Tier II: 136 s with 1 process, 92 s with 4 (1.5x, one other single-core job running), because each process pays a CPU-bound Angular build of about 45 s when four start together, so the gain grows with round size and the printed plan (fights / workers + 10 s) underestimates short rounds.
*   **Scope**: The sim script maps Tiers I-IV (`--tiers I,II,III,IV`). Tier IV is on the board from threat `30` (`core_mechanics.md` Section 6.0). Before the Tier IV damage rework (2026-12-14, `100` runs per cell), Neutronium builds won Tier IV `98-100%` and the Durasteel Tier III reference `1%` [0-5%]; current numbers are in `core_mechanics.md` Section 6.3. The Tier IV reference build is Energy Blade, Disc, Cortex, Voltiac, Antimatter, EM Scanner, Neutronium (about `79%` pooled at Tier IV after the Tier IV damage rework, `core_mechanics.md` Section 6.3); the default `npm run sim` also runs it at Tiers I-III, where it is not meaningful.
*   **Where it runs**: The simulator is a vitest spec (`src/app/sim/battle.sim.spec.ts`) because `CombatEngineService` needs an Angular injection context. The `sim` target in `angular.json` runs only `*.sim.spec.ts`, and the `test` target excludes them, so `npm run check` never runs a sim.


## 4. Third-Party Agent Skills
Vendored skills live in `.agents/skills/` (symlinked from `.claude/skills/`). Provenance, pinned commits, what was excluded and why: `.agents/skills/THIRD_PARTY.md`. Project rules and `docs/core_mechanics.md` override any vendored skill. `verify` and `interrogate` stay the mandatory PR gates; vendored skills are optional aids. Update a vendored skill only by re-vendoring from its pinned source and re-reading the diff.
