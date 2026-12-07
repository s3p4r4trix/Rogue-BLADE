# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **File Complexity Cap:** Keep every `.ts` file under `500` lines using the Orchestrator Pattern (`docs/development_protocols.md`).
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

---

## Milestone 2: Squad & Swarm Coordination

### Locked M2 Decisions
- **Hardware Sharing & Drone Bays:** Keep `unlockedComponentIds` blueprint-shared across all 1–5 drones in M2 (defer instanced item counts to M3). Unlock Drone Bays 2–5 sequentially in Genesis Chamber (Credits + Polymer + Scrap + decode timer), auto-initializing each new drone with the starter kit.
- **Semi-AI `iffAccuracy` (Command & Lock Reliability):** No friendly fire. Rolling above `iffAccuracy` (`70%` Feral, `95%` Guardian) causes a `0.5s` target-lock hesitation or fallback to nearest valid enemy instead of the Master's Focus Fire target.
- **Multi-Enemy Encounters:** Refactor `CombatStore` from singular `enemyEntity` to `enemyEntities[]` with Tiered Sequential Waves (Tier I: 1 wave of 1–2 hostiles; Tier II+: 2–3 waves of mixed Zenith squads).
- **Squad-Only Emergency Withdrawal:** Automatic `< 20%` HP `FLEEING` -> `WITHDRAWN` triggers only while `>= 2` active player drones remain; the last active drone fights to `0 HP` under player Gambits. Withdrawn drones exit safely at the arena edge; defeat occurs at `0` active drones.

### Wave 3: Swarm AI, Multi-Enemy Waves & Withdrawal Engine
- [ ] Update `ShurikenStatsService` to apply Semi-AI `reactionTimeMult`, Slave `15%` latency reduction, and fleet-wide `squadPower` averaging.
- [ ] Refactor `CombatStore` and `CombatEngineService` from singular `enemyEntity` to `enemyEntities[]` with `currentWave` / `totalWaves` progression and multi-target targeting/collision resolution.
- [ ] Implement Master/Slave coordination, `iffAccuracy` lock/Focus-Fire reliability roll, and `5s` Chaos Mode on Master destruction in `RoutineService` and `BaseAIService`.
- [ ] Implement `trig_ally_critical` and `act_focus_master_target` in `RoutineService`.
- [ ] Implement squad-only `< 20%` HP `FLEEING` -> `WITHDRAWN` boundary extraction in `BaseAIService` and `CombatEngineService`.
- [ ] Update `StrikeRewardService` and mission scaling to reward multi-wave clears cleanly.

### Wave 4: Mobile-First Squad UI & Telemetry
- [ ] Display wave count (`1–3 WAVES`) clearly on mission contract cards in `LiberationStrike`.
- [ ] Add Drone Bay switcher, Semi-AI slot, and `SOLO` / `MASTER` / `SLAVE` link controls to `HardwareWorkshop` and `RoutineCompiler`.
- [ ] Add Drone Bay 2–5 unlock cards and Semi-AI research items to `GenesisChamber`.
- [ ] Update `CombatArenaComponent` and `ArenaRendererService` to render up to 5 player drones, multi-enemy squads, Master/Slave tether/role indicators, Chaos/Withdrawn states, and a compact Wave counter (`WAVE X/Y`).
- [ ] Update `CombatTelemetryPanel` and `StrikeReport` to display compact multi-drone and multi-hostile vitals cleanly at `375x812` and desktop without horizontal overflow.

### Wave 5: Tests & Verification
- [ ] Add Vitest unit tests covering Semi-AI stats, `iffAccuracy` fallback, `5s` Chaos Mode, `trig_ally_critical`, `act_focus_master_target`, squad-only `< 20%` withdrawal, multi-enemy wave transitions, and Bay 2–5 persistence.
- [ ] Audit all `.ts` files under `src/` for `< 500L` compliance, zero dead symbols, and 100% research unlock coverage.
- [ ] Run `npx vitest run`, `npx ng build`, and live E2E browser verification at `375x812` and desktop.

---

## Milestone 3: Full Roguelite & Sector Campaign

- [ ] **Persistent Hull Damage & Polymer Repair Deck:** Retain post-strike hull damage across runs; spend Polymer at the Ripperdoc Repair Deck to restore hulls between strikes.
- [ ] **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Alien Depot, SOS Signal, Elite, Workshop/Rest, Sector Boss).
- [ ] **Instanced ARPG Hardware Drops & Permadeath:** Replace blueprint-only sharing with instanced loot quantities; Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed) and NPC Programmer (Server Room / Gambit slot capacity); expand Auto-Scrap Filter rules.
- [ ] **Reverse-Engineering Mainframe:** Dismantle rare/alien hardware to permanently upload unique routines or earn permanent Component Mastery bonuses on common hardware classes.

---

## Milestone 4: Game Feel, Audio, Visuals & Endgame Polish

- [ ] **Procedural WebAudio SFX:** Synthesized sound effects for kinetic strikes, glancing blows, shield flares, EMP pulses, wave transitions, and UI actions with mute/volume controls in Settings.
- [ ] **Visual Polish & Chassis Identity:** Distinct canvas silhouettes for all 5 Form Designs (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`), velocity/deflection trails, and wave transition banners.
- [ ] **Onboarding & Balance Pass:** Concise first-run Gambit/Workshop walkthrough and economy/difficulty tuning across Bays 1–5 and Tiers I–IV.
- [ ] **Mobile PWA & Ergonomics:** Installable PWA manifest, refined mobile touch targets, and save export/import in Settings.
- [ ] **Endgame — Endless Simulation Matrix:** Limit-testing endless wave mode unlocked after defeating the final Zenith Monolith.

---

## Milestone 5: Cloud Saves, Leaderboards & Async PvP (Firebase)

- [ ] **Firebase Auth & Cloud Save Sync:** Anonymous Auth (upgradeable to Google/Apple) syncing versioned `SAVE_SCHEMA_VERSION` snapshots via `storage.utils.ts` into Firestore for cross-device mobile persistence.
- [ ] **Endless Matrix Leaderboards:** Firestore leaderboard recording top Endless Simulation Matrix wave clears and winning squad builds.
- [ ] **Asynchronous PvP (Ghost Squads):** Upload 1–5 Shuriken loadouts + Gambit routines to Firestore; challengers pull opponent snapshots and simulate battles locally in `CombatEngineService`.
- [ ] **Headless Match Verification (Optional Anti-Cheat):** Run pure-TypeScript combat validation in Firebase Cloud Functions if ranked PvP requires server-authoritative verification.
