# Gambit Loadout Search Driver Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `npm run sim:search` finds the best Gambit loadout for a build, tier and sensor and prints the M2.9 win-rate gate verdict on confirmation seeds.

**Architecture:** A pure `.mjs` search module (enumeration, hill-climb, verdict) driven by a CLI. The CLI writes builds files and runs the existing sim runner, one Angular start per round; each candidate loadout is one cell. A catalog-dump mode in the sim spec supplies trigger/action/sensor data.

**Tech Stack:** Node ESM scripts, `node:test`, existing Angular vitest sim spec (`src/app/sim/battle.sim.spec.ts`), `scripts/sim/wilson.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-14-gambit-search-driver-design.md`

## Global Constraints

- Never change combat math or balance numbers; the driver only reports (spec non-goal). Any reference-build change goes to Timmy as a decision card.
- Protocol: fights run to settlement, at least `100` runs per cell, a multiple of 4; win rates quoted with Wilson 95% intervals.
- Search seed offset `0`; confirmation seed offset `>= 1000`.
- Gate: default wins `<= 50%` and upper bound `<= 60%`; answer wins `>= 80%` and lower bound `>= 70%`; candidate cap `200`.
- JSDoc on every function explaining WHY; descriptive names; English only (`.agents/rules/project-directives.md`).
- Docs-before-code does not apply to math here (no formulas), but `docs/development_protocols.md` Section 3 must document the command in the same PR.

## Review Focus

- Sensor with no sensor-gated triggers (starter sensor): enumeration still returns the ungated triggers.
- Actions the build cannot use (Piercing Dash without Dagger, Focus Fire without a Leader) must never appear as candidates.
- Ties between loadouts: result must be deterministic (higher rate, then fewer slots, then id order).
- A loadout winning 0 of 100 or 100 of 100: Wilson bounds stay in range, verdict does not crash.
- Hill-climb must not append a pair already in the loadout or exceed the processor's slot count (2 Abacus, 3 Cortex, 5 Omni-Node).
- Builds file the driver writes must pass the sim's strict validation (unknown ids exit non-zero): a catalog/ids mismatch must fail loudly, not run a baseline.

---

### Task 1: Extract the sim runner and add catalog dump

**Files:**
- Create: `scripts/sim/run-cells.mjs`
- Modify: `scripts/sim.mjs`, `src/app/sim/battle.sim.spec.ts`

**Interfaces:**
- Produces: `runCells(config: object): Promise<Cell[]>` (the current `runSimulator`, moved verbatim, config passed via `SIM_CONFIG`); `readCatalog(): Promise<{ triggers: {id,requiredSensor?}[], actions: {id,requiredFormId?}[], sensors: {id,name}[], processors: {id,slots}[] }>` which runs the spec with `{ "catalogOnly": true }` and parses one `SIMCATALOG` stdout line.

- [ ] **Step 1: Write the failing test** `scripts/sim/run-cells.test.mjs`: `readCatalog()` resolves with `triggers` containing id `trig_target_acquired` and `actions` containing `act_shield_flare`, and `processors` containing `{ id: 'proc-cortex', slots: 3 }`. Mark with `{ timeout: 120000 }`; it needs Angular, so it lives under `scripts/sim/integration/` and is excluded from `npm run check` (check globs `scripts/sim/*.test.mjs` only).
- [ ] **Step 2: Run** `node --test scripts/sim/integration/run-cells.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3:** Move `runSimulator` from `scripts/sim.mjs` into `run-cells.mjs` as `runCells`; `sim.mjs` imports it. Add to the sim spec: when `config.catalogOnly` is true, write `'SIMCATALOG' + JSON.stringify(...)` built from `AVAILABLE_TRIGGERS`, `AVAILABLE_ACTIONS`, `HARDWARE_INVENTORY.sensors` and `.processors`, then return before any fights. Implement `readCatalog` over a shared spawn helper.
- [ ] **Step 4: Run** the new test (PASS) and `npm run sim -- --tiers I --runs 100`. Expected: output identical in shape to before.
- [ ] **Step 5: Commit** `refactor(sim): share the sim runner and add a catalog dump`.

### Task 2: Candidate enumeration (pure)

**Files:**
- Create: `scripts/sim/loadout-search.mjs`, `scripts/sim/loadout-search.test.mjs`

**Interfaces:**
- Produces: `enumerateOneSlotLoadouts({ triggers, actions, sensorName, formId, hasLeader, cap, seed }): [string, string][]` and `extendLoadout({ loadout, triggers, actions, sensorName, formId, hasLeader, slotLimit }): [string, string][][]`. Both pure. `formId` and `hasLeader` filter actions (`requiredFormId`, `act_focus_master_target`).

- [ ] **Step 1: Write failing tests** (one per Review Focus line above): ungated triggers kept for a sensor with no gated triggers; `act_piercing_dash` absent unless `formId === 'form-dagger'`; `act_focus_master_target` absent unless `hasLeader`; over-cap input returns exactly `cap` pairs and the same pairs for the same `seed` and different pairs for another; `extendLoadout` returns `[]` when `loadout.length === slotLimit` and never repeats a pair already present.
- [ ] **Step 2: Run** `node --test scripts/sim/loadout-search.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Implement** both functions. Seeded sampling: a small mulberry32 shuffle (state the seed in JSDoc).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(sim): enumerate gate candidate loadouts`.

### Task 3: Ranking and gate verdict (pure)

**Files:**
- Modify: `scripts/sim/loadout-search.mjs`, `scripts/sim/loadout-search.test.mjs`

**Interfaces:**
- Consumes: `wilsonInterval` from `./wilson.mjs`.
- Produces: `rankLoadouts(results: { loadout: [string,string][], wins: number, trials: number }[]): typeof results` (rate descending, then fewer slots, then `JSON.stringify(loadout)` order) and `evaluateGate({ defaultWins, defaultTrials, answerWins, answerTrials }): { pass: boolean, defaultOk: boolean, answerOk: boolean, defaultInterval, answerInterval }`.

- [ ] **Step 1: Write failing tests:** ties rank fewer slots first; `evaluateGate` with default `50/100` and answer `85/100` passes only if bounds hold (compute with `wilsonInterval`; assert `defaultOk` false when `55/100` because upper bound exceeds `0.60`); answer `80/100` fails `answerOk` since the lower bound is below `0.70`; `0/100` and `100/100` do not throw; `trials < 100` returns `pass: false` with a reason field.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** both functions.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(sim): rank loadouts and evaluate the win-rate gate`.

### Task 4: Search CLI

**Files:**
- Create: `scripts/sim-search.mjs`
- Modify: `package.json` (add `"sim:search": "node scripts/sim-search.mjs"`)

**Interfaces:**
- Consumes: `runCells`, `readCatalog` (Task 1); enumeration (Task 2); ranking and verdict (Task 3).
- Produces: CLI `npm run sim:search -- --build <name> --builds <file> --tier <I|II|III> [--out <file>] [--confirmOffset 1000]`. The named build's single drone supplies parts; its sensor and processor decide candidates and slot limit. Exit code `0` always when it completes; non-zero on bad input.

- [ ] **Step 1: Write failing test** `scripts/sim/integration/sim-search.test.mjs`: with the Tier II reference build, `--tier II`, run end to end and assert the output contains a line starting `Verdict:` and that every loadout evaluated at offset 0 and the confirmation at offset `>= 1000` appear in the raw `--out` JSON (`protocol.seedOffset`). Timeout 90 minutes; not part of `npm run check`.
- [ ] **Step 2: Run** it. Expected: FAIL (script missing).
- [ ] **Step 3: Implement:** read catalog; enumerate one-slot loadouts; write one builds file with each candidate as a build; `runCells` at offset 0; rank; loop `extendLoadout` while a slot is free and the best extension's Wilson interval separates from the current best (otherwise stop); then `runCells` for [best, default routines] at the confirm offset and print the table plus `Verdict:`. Fail loudly on unknown build, tier or a catalog id mismatch. Print the planned fight count and estimate (`fights x 0.15 s`) before starting.
- [ ] **Step 4: Run** the Task 4 test on one cell. Expected: PASS; record the real wall time.
- [ ] **Step 5: Commit** `feat(sim): sim:search loadout search with confirmation seeds`.

### Task 5: Docs, reference-build audit, proof

**Files:**
- Modify: `docs/development_protocols.md`, `docs/roadmap.md`, `README.md` only if player-visible (it is not; skip)
- Read: `docs/core_mechanics.md` Section 6.8.7 point 8

- [ ] **Step 1:** Document `npm run sim:search` in `docs/development_protocols.md` Section 3: options, offsets, the verdict rule, the searched-set caveat, measured runtime.
- [ ] **Step 2:** Trim roadmap M2.9 step 1 to what remains. If reference builds need repricing, do not edit them: list the mismatches and put the choice to Timmy on a decision card.
- [ ] **Step 3:** Run the driver for the Tier II reference build and the Tier III reference build (`--tier III`); save raw output and a short summary under `/mnt/project-files/gambit-search/`. State setup, run counts and intervals with every number.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS. Run the `verify` skill (this PR changes code; proof is the saved driver output since the change has no UI) and the `interrogate` skill before taking the PR out of draft.
- [ ] **Step 5: Commit** `docs(sim): document sim:search and trim roadmap step 1`.
