# Rogue:BLADE Roadmap

This document tracks the Minimal Viable State (MVP) rebuild and subsequent milestones so any future session can resume with full architectural context.

## Locked MVP Architectural Decisions

1. **Pure Passive Auto-Battler.** Player-configured Gambits drive all drone behavior during combat. Manual real-time Command Deck overrides (`STRIKE`, `ORBIT`, `REBOOT`, `PULSE`, `PLASMA`) are permanently removed from the active loop. Arena controls are limited to Pause/Play, `1x` / `2x` simulation speed, and tactical overlay toggles.
2. **Mobile-First Responsive UI.** All views target `375px` portrait mobile viewports through desktop without `h-screen overflow-hidden` traps, fixed `800x800` canvas clipping, or micro-fonts below `11px`/`text-xs`. The TopBar is sticky and non-overlapping with always-visible `CR / PLY / SCR` balances. The heavy dual-canvas `PcbBackground` is replaced with lightweight CSS.
3. **Tight Progression Loop.** Non-starter parts start locked behind `STARTER_UNLOCKED_COMPONENT_IDS`. Real `CombatArenaComponent` outcomes settle through `StrikeRewardService`: Victory grants contract Credits, Polymer (processed via `ScrapFilterService`), and Scrap; Defeat grants partial salvage (`Scrap` and `Credits`) so players cannot soft-lock. Remaining Solo MVP hardware unlocks via `ResearchService` in Genesis Chamber with fast `5s-15s` decode timers.
4. **Solo-First MVP (1 Active Drone).** Combat, Workshop, and Routine Compiler focus on 1 configurable drone, 7 Solo Triggers, 7 Solo Actions, unified `ShurikenStatsService` stat calculation, and full Shield absorption/regeneration physics. Squad features (Drone Bays, Semi-AI Master/Slave, `trig_ally_critical`, `act_focus_master_target`) are deferred to Milestone 2.
5. **SSoT Mechanics Sync.** All mathematical formulas live in `docs/core_mechanics.md`. Gambits evaluate on `effectiveReactionTime` cadence, pay `energyCost` once on activation, run for a commit duration, and enforce per-action cooldowns. `trig_self_hull_critical` is standardized to `<= 30%`. Automatic `< 20%` retreat is disabled in Solo MVP. Enemy template HP and shields scale by Mission Tier and run progression.

---

## Architecture Snapshot (Post-MVP Target)

- **Single Source of Truth (`ShurikenStatsService`):** Computes Workshop telemetry and spawns player/enemy `CombatEntity` instances with FormDesign multipliers, weight cap (`<= 999`), shield capacity/regen, `effectiveReactionTime`, sensor range/Terahertz bypass, and validated Gambits.
- **Immutable Combat Pipeline (`CombatEngineService`):**
  1. `SensorService` (sensorRange - stealth penalty, Terahertz LOS lock bypass, enemy 120-deg FOV)
  2. `EnergyShieldService` (energy regen/drain, 3s Emergency Reboot, shield regen, Gambit cooldown & immunity timers)
  3. `MovementPhysicsService.processStuckAndEscape`
  4. `RoutineService.executeGambitTick` -> fallback `BaseAIService.calculateDefaultBehavior` (returns `AIBehaviorResult` immutably, including `spawnedProjectiles`)
  5. `SteeringService` (5-feeler obstacle avoidance + wall-sliding)
  6. `MovementPhysicsService.applyKinematics`
  7. `ProjectileManagerService.executeAoEPulse` (immutable) + `CollisionResolverService` + `ProjectileManagerService.updateProjectiles` (all routed through `resolveIncomingDamage` in `damage-math.utils.ts`)
- **Save Schema:** `rogueBlade_saveVersion = 'mvp-1'` handles resetting legacy prototype saves where all components were unlocked. Settings also exposes a confirmed `RESET SAVE DATA` action.

---

## MVP Execution Checklist

### Wave 1: Documentation & SSoT Alignment
- [x] Create `docs/roadmap.md` with locked MVP decisions and future milestones
- [x] Sync `docs/core_mechanics.md` (Shield math, Tier enemy scaling, 7 Solo Gambit durations/cooldowns, Stealth/Terahertz, M2 markers)
- [x] Sync `docs/game_design.md` (`trig_*`/`act_*` alignment, pure auto-battler arena controls)

### Wave 2: Subtract Dead Code & Unify Domain Models
- [x] Delete `CombatSimulationService`, `CyberSelect`, `PcbBackground`, `pcb-model.ts`, and `CommandProcessorService`
- [x] Add strict Gambit union types (`SoloTriggerId`, `SoloActionId`) in `gambit-model.ts`
- [x] Clean `combat-model.ts` (remove manual command fields, add Gambit/Shield/Settlement types)
- [x] Update `combat-config.ts` (`GAMBIT_ACTIONS`, `TIER_SCALING`, `WEIGHT_SCALE_DIVISOR: 1000`, `PROJECTILE_RADIUS: 3`) and `enemy-templates.ts` (`pulseCooldownSeconds`)
- [x] Add `storage.utils.ts` and `ShurikenStatsService`

### Wave 3: Pure Auto-Battler Engine, Gambits & Shield Physics
- [x] Implement `EnergyShieldService` and pure `damage-math.utils.ts`
- [x] Update `SensorService` (real `sensorRange`, `stealthValue` penalty, Terahertz LOS bypass)
- [x] Implement all 7 Solo triggers and 7 Solo actions in `RoutineService`
- [x] Make `BaseAIService`, `CollisionResolverService`, and `ProjectileManagerService` immutable; fix `STUNNED` double-increment and pre-impulse kinetic momentum
- [x] Update `MovementPhysicsService`, `CombatEngineService`, and `CombatStore` (`simulationSpeed`)

### Wave 4: Close the Progression & Economy Loop
- [x] Lock non-starter hardware in `hardware-inventory.data.ts` and scope triggers/actions to 7 Solo MVP items
- [x] Expand `ResearchService` to cover all 23 locked Solo MVP components with fast `5s-15s` decode timers
- [x] Fix `WorkshopStore.migrateHardware()`, remove `fallbackAction()`, persist `PlayerStore.stats` via `effect()`, and add save resets
- [x] Implement `StrikeRewardService` (Victory loot + Auto-Scrap + Defeat partial salvage)

### Wave 5: Mobile-First Responsive UI & Monolith Decomposition
- [x] Replace `PcbBackground` with CSS in `styles.scss`; make `TopBar` sticky and responsive across all viewports
- [x] Split `CombatArenaComponent` (`< 250L`) and `ArenaRendererService` (`< 350L`) with responsive `aspect-square` canvas
- [x] Split `StrikeReport` (`< 250L`) and `CombatTelemetryPanel` (`< 200L`) with Pause/`1x-2x`/Overlays + Settlement Summary Card
- [x] Split `HardwareWorkshop` (`< 350L`) and `DroneDiagnosticsPanel` (`< 200L`) using `ShurikenStatsService`
- [x] Refactor `RoutineCompiler`, `Inventory`, `GambitSlot`, `CompilerConsole`, `GenesisChamber`, `LiberationStrike`, `Hub`, and `Settings` for mobile-first readability (`< 500L` per file)

### Wave 6: Unit Tests & Verification
- [x] Add `shuriken-stats.service.spec.ts`, `routine.service.spec.ts`, `strike-reward.service.spec.ts`
- [x] Update `base-ai.service.spec.ts`, `combat-engine.service.spec.ts`, `workshop.store.spec.ts`
- [x] Verify `< 500L` per `.ts` file, zero dead references, zero broken relative imports, 100% hardware unlock coverage
- [x] Run `npm ci && npx vitest run && npx ng build` in an environment with npm registry access / `node_modules` installed

---

## Verification Status (2026-12-07)

- **Static Audits Passed:** All `.ts` files under `src/` are under 500 lines (max: `research.service.ts` at 491L); zero broken relative imports; zero missing named exports; zero unused imports; zero deleted/dead symbol references; all 23 non-starter Solo hardware IDs are covered by `ResearchService` with valid prerequisites.
- **Local Runtime Verification Passed:**
  - `npm ci` installed dependencies cleanly (`534` packages).
  - Fixed `combat-engine.service.spec.ts` assertion index (`mock.calls[1][0]` after empty-array tick) and added a `REBOOTING` `stateTimer` preservation regression test.
  - Fixed `gambit-slot.ts` `<option>` `[selected]` bindings so Gambit `<select>` controls stay synced across navigation and reload.
  - Fixed `projectile-manager.service.ts` reactive awareness so projectile hits only reset `stateTimer` on `PATROLLING`/`SEARCHING` -> `PURSUING` transitions (preventing `REBOOTING` lockups).
  - `npx vitest run`: **8/8 test files passed (62/62 tests)**.
  - `npx ng build --configuration development`: **0 errors, 0 warnings** (`dist/rogue-blade`, 1.428s).
  - **Live E2E Browser Verification (`http://localhost:4200`, `375x812` mobile portrait & `1280x800` desktop):** Zero console/page errors, zero horizontal overflow; verified Settings Save Reset -> Starter Kit -> Gambit Compiler (7 Solo triggers + 7 Solo actions + reload persistence) -> Tier I Strike (Pause/1x/2x + 3.0s Emergency Reboot recovery under fire) -> Settlement rewards -> Genesis unlock (`5s` decode) -> Workshop equip -> Next run.

---

## Milestone 2: Squad & Swarm Coordination
- Unlockable **Drone Bays** (up to 5 active Shurikens) in Genesis Chamber.
- Re-enable **Semi-AI** slot (`Scrap-Code "Feral"`, `Aegis "Guardian"`), `SOLO` / `MASTER` / `SLAVE` coordination UI, `iffAccuracy`, `15%` slave latency reduction, and `5s` Chaos Mode upon Master destruction.
- Implement `trig_ally_critical` and `act_focus_master_target`.
- Re-enable automatic `< 20%` HP Emergency Withdrawal (`FLEEING` -> `WITHDRAWN`) for multi-drone hardware preservation.
- Multi-enemy waves and mixed Zenith squad encounters.

## Milestone 3: Full Roguelite & Sector Campaign
- **Persistent Hull Damage & Polymer Repair:** Drones retain post-strike hull damage; Ripperdoc Repair Deck consumes Polymer to restore hulls between runs.
- **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Depot, SOS, Elite, Workshop, Sector Boss).
- **ARPG Hardware Drops & Permadeath:** Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized rolls; total squad wipe loses equipped run hardware.
- **Reverse-Engineering Mainframe:** Dismantle alien hardware to permanently upload routines or earn Component Mastery bonuses.
- **Endgame:** Endless Simulation Matrix unlocked after defeating the Zenith Monolith.
