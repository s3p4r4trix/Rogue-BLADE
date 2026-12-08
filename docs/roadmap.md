# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

---

## Milestone 2: Squad & Swarm Coordination

### Locked M2 Decisions
- **Hardware Sharing & Drone Bays:** Keep `unlockedComponentIds` blueprint-shared across all 1–5 drones in M2 (defer instanced item counts to M3). Unlock Drone Bays 2–5 sequentially in Genesis Chamber (Credits + Polymer + Scrap + decode timer), auto-initializing each new drone with the starter kit.
- **Semi-AI `iffAccuracy` (Command & Lock Reliability):** No friendly fire. Rolling above `iffAccuracy` (`70%` Feral, `95%` Guardian) causes a `0.5s` target-lock hesitation or fallback to nearest valid enemy instead of the Master's Focus Fire target.
- **Multi-Enemy Encounters:** Refactor `CombatStore` from singular `enemyEntity` to `enemyEntities[]` with Tiered Sequential Waves (Tier I: 1 wave of 1–2 hostiles; Tier II+: 2–3 waves of mixed Zenith squads).
- **Squad-Only Emergency Withdrawal:** Automatic `< 20%` HP `FLEEING` -> `WITHDRAWN` triggers only while `>= 2` active player drones remain; the last active drone fights to `0 HP` under player Gambits. Withdrawn drones exit safely at the arena edge; defeat occurs at `0` active drones.
- **Smart Movement & Archetype AI (Wave 5.5):** Use deterministic `16`-direction **Context Steering** (Interest vs. Danger maps) + Archetype Utility AI — no neural networks. Base AI owns fluid movement (curved boom-and-zoom arcs, obstacle carving, squad separation, center-biased patrol); Gambits keep strict ownership of reactive tactics (dodge, cover, flank, shield flare, focus fire). Zenith hostiles use distinct archetype movement roles (`Scythe` kite/strafe, `Guardian` cover-lane strafe, `Phalanx` frontline screen, `EMP Warden` pulse-range weave) with tier-scaled predictive lead-aim starting at Tier I (`35%` / `60%` / `85%` / `100%`).
- **Isometric 3D Renderer (Wave 6):** Replace Canvas 2D cleanly with lazy-loaded **Three.js** (`OrthographicCamera`, fixed 3/4 isometric diorama + optional `CAM: ISO/TOP` toggle, flat-shaded low-poly + rim lighting + additive glow halos, no heavy mobile bloom). Use a hybrid `UnitVisualRig` (`root`, `spinGroup`, `coreMesh`, `shieldMesh`, `trailAnchor`) starting with procedural meshes in code so Blender `.glb` models can swap in later without animation rewrites.

### Wave 5.5: Smart Movement & Archetype AI
- [ ] Document Context Steering (`16`-direction Interest/Danger map), squad separation, curved orbit arcs, Zenith archetype roles, and tier-scaled lead-aim formulas in `docs/core_mechanics.md`.
- [ ] Implement `ContextSteeringService` (or upgrade `SteeringService`) with obstacle/wall danger weights and ally separation so 2–5 player drones fan out into flanking lanes instead of stacking.
- [ ] Upgrade `BaseAIService` player movement to curved boom-and-zoom orbit/pursuit arcs and center-biased patrol sweeps without encroaching on sensor-gated Gambit tactics.
- [ ] Implement distinct Zenith archetype behaviors (`Scythe`, `Guardian`, `Phalanx`, `EMP Warden`) and tier-scaled predictive lead-aim (`Tier I: 35%`, `Tier II: 60%`, `Tier III: 85%`, `Tier IV: 100%`).
- [ ] Add deterministic Vitest unit tests covering Context Steering danger avoidance, squad separation, curved orbit transitions, archetype behaviors, and lead-aim accuracy across Tiers I–IV.

### Wave 6: Isometric 3D Visuals, Combat Juice & Fun Pass
- [ ] Replace Canvas 2D with lazy-loaded Three.js (`ThreeArenaRendererService`, `UnitMeshFactoryService`, `ArenaVfxService`): dark metallic grid floor, extruded cover monoliths with glowing trim, fixed 3/4 isometric camera (`CAM: ISO/TOP` toggle), directional + rim lights, and graceful no-op when WebGL is absent in unit tests.
- [ ] Build animated procedural low-poly `UnitVisualRig` models for all 5 Form Designs (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge` tinted by Hull/Blade/Role) and 4 Zenith archetypes (`Scythe`, `Guardian`, `Phalanx`, `EMP Warden`), with speed-scaled spin, velocity pitch/bank lean, hover bobbing, and `REBOOTING`/`STUNNED` power-down droop.
- [ ] Add 3D combat impact juice: role-colored velocity ribbon trails, directional hit sparks, translucent shattering shield domes, expanding 3D EMP torus waves, wave transition banners, and micro-screenshake on heavy crits / Kinetic Ram / EMP Pulse.
- [ ] Replace always-on floating state text above units with clean 3D visual cues (amber Master/Slave energy tethers, magenta Chaos jitter ring, ghosted `WITHDRAWN` exit, brief Gambit trigger callout pops) so 5v3 combat stays readable at `375x812`.
- [ ] Add a compact live 3D Turntable Preview (`DroneTurntableComponent`) in `HardwareWorkshop` reusing `UnitMeshFactoryService` so swapping Form, Hull, Blade, Shield, or Role updates the 3D model immediately.
- [ ] Add procedural WebAudio SFX (`6–8` core sounds: slash, kinetic thud, shield deflect/break, laser shot, EMP pulse, wave clear) with mute/volume controls in Settings.
- [ ] Run a playtest & fun pass across Bays 1–5 and Tiers I–IV; tune TTK, wave pacing, and economy numbers in `docs/core_mechanics.md` if builds feel samey or fights drag.

---

## Milestone 3: Full Roguelite & Sector Campaign

- [ ] **Persistent Hull Damage & Polymer Repair Deck:** Retain post-strike hull damage across runs; spend Polymer at the Ripperdoc Repair Deck to restore hulls between strikes.
- [ ] **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Alien Depot, SOS Signal, Elite, Workshop/Rest, Sector Boss).
- [ ] **Instanced ARPG Hardware Drops & Permadeath:** Replace blueprint-only sharing with instanced loot quantities; Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed) and NPC Programmer (Server Room / Gambit slot capacity); expand Auto-Scrap Filter rules.
- [ ] **Reverse-Engineering Mainframe:** Dismantle rare/alien hardware to permanently upload unique routines or earn permanent Component Mastery bonuses on common hardware classes.

---

## Milestone 4: Onboarding, PWA & Endgame Polish

- [ ] **UI Audio & Ambient Polish:** Expand procedural WebAudio with subtle UI feedback and ambient workshop/arena layers.
- [ ] **Onboarding & Late-Game Balance:** Concise first-run Gambit/Workshop walkthrough and full campaign economy/difficulty tuning across M3 Sectors.
- [ ] **Mobile PWA & Ergonomics:** Installable PWA manifest, refined mobile touch targets, and save export/import in Settings.
- [ ] **Endgame — Endless Simulation Matrix:** Limit-testing endless wave mode unlocked after defeating the final Zenith Monolith.

---

## Milestone 5: Cloud Saves, Leaderboards & Async PvP (Firebase)

- [ ] **Firebase Auth & Cloud Save Sync:** Anonymous Auth (upgradeable to Google/Apple) syncing versioned `SAVE_SCHEMA_VERSION` snapshots via `storage.utils.ts` into Firestore for cross-device mobile persistence.
- [ ] **Endless Matrix Leaderboards:** Firestore leaderboard recording top Endless Simulation Matrix wave clears and winning squad builds.
- [ ] **Asynchronous PvP (Ghost Squads):** Upload 1–5 Shuriken loadouts + Gambit routines to Firestore; challengers pull opponent snapshots and simulate battles locally in `CombatEngineService`.
- [ ] **Headless Match Verification (Optional Anti-Cheat):** Run pure-TypeScript combat validation in Firebase Cloud Functions if ranked PvP requires server-authoritative verification.
