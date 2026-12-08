# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

---

## Milestone 2.5: FPV Drone Agility & Strike Feel Pass (Wave 6.5)

### Locked Wave 6.5 Decisions
- **FPV Thrust-Vectoring Physics:** Raise base player engine speeds and acceleration so starter `Drifter` outpaces kiting `Scythe` drones and scales cleanly up to `Screamer`. Add a `2.2x` braking/turn-snap acceleration multiplier when steering opposes or cuts across current velocity, scaled by `weightFactor` (`~0.25s` direction snap on light `Shuriken`/`Dagger`; weighty kinetic drift preserved on heavy `Sphere`/`Neutronium`). Enemies stay unchanged unless TTK sweep flags an issue.
- **Gambit Speed-Cap Bug Fix:** Fix `MovementPhysicsService.applyKinematics` so active Gambit `speedMult` (`1.25x` Hit & Run, `1.35x` Kinetic Ram, `1.15x` Flank/Intercept/Focus Fire) raises the velocity clamp instead of capping every non-`FLEEING` state to `1.0x maxSpeed`.
- **High-G Whip-Turn Choreography:** Tighten post-strike deflection into snappy high-G whip-turn arcs (`~0.45s` standard / `~0.65s` Hit & Run) so drones swoop, slash, snap around, and re-engage cleanly.
- **Full FPV Strike Juice (Zero Floating Damage Numbers):** Add aggressive `~35°` FPV dive-pitch and turn-banking roll on rigs, speed-reactive thicker luminous trails during strikes/Gambits, a glowing 3D slash-arc impact mesh across struck targets, subtle enemy hit-recoil impulse, and brief `35ms` micro hit-stop on crits/Kinetic Ram.

### Wave 6.5 Checklist
- [ ] Document FPV thrust-vectoring physics, active Gambit velocity clamping, and whip-turn orbit timings in `docs/core_mechanics.md` first (SSoT).
- [ ] Update player engine stats (`hardware-inventory.data.ts`), `COMBAT_CONFIG`, `MovementPhysicsService` (turn-snap boost + active Gambit speed cap fix), and `BaseAIService` (tight high-G whip-turn orbit).
- [ ] Add FPV 3D visual feedback in `UnitMeshFactoryService`, `ArenaVfxService`, and `CombatArenaComponent` (35° banking/dive-pitch, thicker strike/Gambit trails, 3D slash-arc hit mesh, enemy hit-recoil, and `35ms` crit/Kinetic Ram micro hit-stop).
- [ ] Run Bays 1–5 / Tiers I–IV TTK playtest sweep to verify crisp pacing and distinct lightweight vs. heavy build feel; verify via `npm run check`, `npm run build`, and live `/verify`.

---

## Milestone 2.6: Substrata Visual Identity, Room Hubs & Chassis Rigs

### Visual References
- Rogue OS HUD & Substrata bunker mood: `docs/references/mockup-rogue-os.jpg` (drop quadcopters & branching node graph; adopt emerald/amber holographic overlay & wireframe telemetry).
- Genesis Chamber monolith & canisters: `docs/references/mockup-genesis-chamber.jpg`.
- Hardware Workshop & 5 canonical chassis silhouettes (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`): `docs/references/mockup-hardware-workshop.jpg`.

### Locked M2.6 Decisions
- **Single Canonical Substrata Theme:** Retire the 3-theme switcher (`Zenith Glass`, `Ripperdoc Terminal`, `Neuromancer Deck`) in `Settings` and unify on one dark underground bunker + translucent emerald/cyan/amber holographic HUD aesthetic. Keep a single `Room Backdrops: ON/OFF` toggle in Settings for pure-terminal / low-battery contrast mode (migrate persisted `theme` cleanly via `rogueBlade_saveVersion`).
- **4 Clean Text-Free 2D WebP Room Backdrops:** Generate 4 clean, watermark-free, text-free WebP backdrops (`Rogue OS`, `Hardware Workshop`, `Genesis Chamber`, `Liberation Strike`) derived from the concept mockups so all labels stay crisp responsive HTML/CSS behind dark readability scrims.
- **Illustrated Resistance HQ Hub:** Upgrade the 4 Hub cards into Illustrated Room Portal Cards with cropped room art previews, subtle hover lighting, and live status telemetry (active decode progress, unlocked bays, squad readiness, threat status).
- **Procedural 5-Chassis Silhouette Upgrade (No Quadcopters):** Upgrade `UnitMeshFactoryService` procedural Three.js geometry and PBR materials to match the 5 canonical workbench silhouettes (`Shuriken` swept gunmetal/silver blades, `Disc` segmented gold/gunmetal saucer, `Dagger` carbon/crimson piercing needle, `Sphere` armored dark/amber orb, `Ion-Edge` brushed metallic disc with glowing cyan plasma ring) while preserving dynamic Hull Tier, Blade damage, and Squad Role tinting. Reject quadcopter designs for player Smart-Shurikens.
- **Holographic Workbench Stage (Hardware Workshop):** Switch `DroneTurntableComponent` to transparent background (`alpha: true`) over the Workshop backdrop, replace the Chassis Form `<select>` with a visual 5-chassis selector strip, style Diagnostics as an overhead blueprint schematic HUD, and retain fast compact pickers for the 8 hardware slots.
- **Linear Flow Rail + Wireframe Telemetry (Rogue OS):** Preserve the locked 1–5 linear top-down Gambit stack (no branching node graph); connect slots down to `DEFAULT FALLBACK` with a glowing emerald/amber vertical priority rail and reuse `DroneTurntableComponent` in a compact wireframe hologram mode for live Shuriken telemetry (desktop left panel, collapsible on mobile).
- **Animated Monolith Decoder & Canister Bridge (Genesis Chamber):** Upgrade the Active Decoder into a framed Zenith monolith stage (pulsing cyan/emerald scanlines and progress telemetry while decoding, dormant when idle) plus a compact containment canister strip tracking Blueprint/Bay progress (bridging directly into M3 Reverse-Engineering).

### M2.6 Checklist
- [ ] Generate and compress 4 text-free, watermark-free WebP room backdrops (`public/assets/rooms/` — `rogue-os`, `workshop`, `genesis`, `liberation`) sized for crisp desktop + `375x812` mobile framing.
- [ ] Consolidate `styles.scss`, `PlayerStore`, and `Settings` to the single canonical Substrata holographic theme + `Room Backdrops: ON/OFF` toggle with versioned save migration.
- [ ] Upgrade `Hub` into Illustrated Room Portal Cards with live telemetry badges (`ResearchService`, `WorkshopStore`, `MissionStore`).
- [ ] Upgrade procedural 5-chassis meshes/materials in `UnitMeshFactoryService` and add transparent (`alpha: true`) + wireframe hologram modes to `DroneTurntableComponent`.
- [ ] Upgrade `HardwareWorkshop` (transparent turntable stage, 5-chassis visual card strip, overhead schematic Diagnostics HUD), `RoutineCompiler` (emerald/amber vertical priority flow rail + wireframe Shuriken HUD), and `GenesisChamber` (animated Monolith Decoder viewport + containment canister strip).
- [ ] Verify mobile (`375x812`) and desktop readability, zero horizontal overflow, backdrop toggle fallback, `npm run check`, `npm run build`, and live `/verify`.

---

## Milestone 3: Full Roguelite & Sector Campaign

- [ ] **Persistent Hull Damage & Polymer Repair Deck:** Retain post-strike hull damage across runs; spend Polymer at the Ripperdoc Repair Deck to restore hulls between strikes.
- [ ] **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Alien Depot, SOS Signal, Elite, Workshop/Rest, Sector Boss).
- [ ] **Instanced ARPG Hardware Drops & Permadeath:** Replace blueprint-only sharing with instanced loot quantities; Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed) and NPC Programmer (Server Room / Gambit slot capacity); expand Auto-Scrap Filter rules.
- [ ] **Reverse-Engineering Mainframe:** Dismantle rare/alien hardware to permanently upload unique routines or earn permanent Component Mastery bonuses on common hardware classes.

---

## Milestone 4: Onboarding, PWA & Endgame Polish

- [ ] **Optional `.glb` 3D Chassis Pipeline:** Add lazy Draco-compressed `.glb` mesh swap-in through `UnitMeshFactoryService` (`UnitVisualRig` anchors) with dynamic Hull Tier, Blade damage, and future cosmetic skin material hooks.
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
