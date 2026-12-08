# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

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
- **Procedural Chassis & Enemy Silhouette Upgrade (No Quadcopters):** Upgrade `UnitMeshFactoryService` procedural Three.js geometry and PBR materials for both the 5 canonical player silhouettes (`Shuriken` swept gunmetal/silver blades, `Disc` segmented gold/gunmetal saucer, `Dagger` carbon/crimson piercing needle, `Sphere` armored dark/amber orb, `Ion-Edge` brushed metallic disc with glowing cyan plasma ring) AND all 4 Zenith enemy archetypes (`SCYTHE_DRONE`, `GUARDIAN_UNIT`, `PHALANX_TANK`, `EMP_WARDEN`) with crisp beveled edges, articulated turrets/emitters, and high-contrast emissive accents while preserving dynamic Hull Tier, Blade damage, and Squad Role tinting. Reject quadcopter designs for player Smart-Shurikens.
- **Holographic Workbench Stage (Hardware Workshop):** Switch `DroneTurntableComponent` to transparent background (`alpha: true`) over the Workshop backdrop, replace the Chassis Form `<select>` with a visual 5-chassis selector strip, style Diagnostics as an overhead blueprint schematic HUD, and retain fast compact pickers for the 8 hardware slots.
- **Linear Flow Rail + Wireframe Telemetry (Rogue OS):** Preserve the locked 1–5 linear top-down Gambit stack (no branching node graph); connect slots down to `DEFAULT FALLBACK` with a glowing emerald/amber vertical priority rail and reuse `DroneTurntableComponent` in a compact wireframe hologram mode for live Shuriken telemetry (desktop left panel, collapsible on mobile).
- **Animated Monolith Decoder & Canister Bridge (Genesis Chamber):** Upgrade the Active Decoder into a framed Zenith monolith stage (pulsing cyan/emerald scanlines and progress telemetry while decoding, dormant when idle) plus a compact containment canister strip tracking Blueprint/Bay progress (bridging directly into M3 Reverse-Engineering).

### M2.6 Checklist
- [ ] Generate and compress 4 text-free, watermark-free WebP room backdrops (`public/assets/rooms/` — `rogue-os`, `workshop`, `genesis`, `liberation`) sized for crisp desktop + `375x812` mobile framing.
- [ ] Consolidate `styles.scss`, `PlayerStore`, and `Settings` to the single canonical Substrata holographic theme + `Room Backdrops: ON/OFF` toggle with versioned save migration.
- [ ] Upgrade `Hub` into Illustrated Room Portal Cards with live telemetry badges (`ResearchService`, `WorkshopStore`, `MissionStore`).
- [ ] Upgrade procedural 5-chassis and 4-enemy-archetype meshes/materials in `UnitMeshFactoryService` and add transparent (`alpha: true`) + wireframe hologram modes to `DroneTurntableComponent`.
- [ ] Upgrade `HardwareWorkshop` (transparent turntable stage, 5-chassis visual card strip, overhead schematic Diagnostics HUD), `RoutineCompiler` (emerald/amber vertical priority flow rail + wireframe Shuriken HUD), and `GenesisChamber` (animated Monolith Decoder viewport + containment canister strip).
- [ ] Verify mobile (`375x812`) and desktop readability, zero horizontal overflow, backdrop toggle fallback, `npm run check`, `npm run build`, and live `/verify`.

---

## Milestone 2.7: Tactical Arena Overhaul (Obstacle Physics, Procedural Maps & Hindrances)

### Locked M2.7 Decisions
- **Physical Obstacle Parity (No Clipping):** Steering alone fails under high-momentum deflection and enemy recoil; Circle-vs-AABB resolution (`core_mechanics.md` §8.4) is mandatory so cover is physically real for both drones and enemies.
- **Readable Geometry + Real Hindrances:** Plain blocks kill spatial depth and offer no tactical trade-offs. Seeded templates + compound props preserve clear pathing while Jammer Zones, Gravity Wells, and Destructible Cover create real Gambit/hardware counterplay.
- **Soft Tactical Shroud (Never Hard Black FoW):** Because combat is 100% passive, hard black-out FoW hides why Gambits fail and cramps `375x812` viewports. Dimmed terrain (`~35%`) + live sensor pools + `lastSeenPos` ghosts make Radar/Terahertz/Stealth visceral without sacrificing *Observe & Learn*.

### M2.7 Checklist
- [ ] **Solid Obstacle Collision (`CollisionResolverService`):** Implement Circle-vs-AABB wall-sliding and dampened bounce (`core_mechanics.md` §8.4) for all tall cover so neither player drones nor enemies clip through obstacles.
- [ ] **Seeded Procedural Arena Layouts:** Replace the 4 hardcoded plain blocks in `CombatArenaComponent` with seeded encounter templates (`Corridor`, `Crossfire`, `Chokepoint`, `Courtyard`) featuring guaranteed spawn-to-center pathing and compound beveled Three.js props (Zenith pylons, industrial crates, ruined pillars).
- [ ] **Real Tactical Hindrances:** Add environmental hazard and cover mechanics to procedural maps (update `core_mechanics.md` prior to implementation):
  - **Static/EMP Jammer Zones:** Circular floor hazards that drain energy regen and reduce sensor range inside.
  - **Slowing Debris / Gravity Wells:** Viscosity zones cutting `topSpeed` by 40% and integrated into `SteeringService` avoidance.
  - **Destructible Cover:** HP-bearing cover props that shatter under heavy Kinetic strikes or sustained fire.
- [ ] **Sensor-Linked Tactical Shroud (Soft Fog of War):** Keep arena terrain and cover dimly visible (~35% brightness) while hiding enemies outside active squad sensor locks (`effectiveRange` + LOS):
  - Project live illuminated sensor pools per drone (visibly clipped by cover and shrunk inside EMP Jammer Zones).
  - Render `Terahertz Array` detections behind solid cover as wireframe silhouettes.
  - Display a `3.0s` pulsing ghost blip at `lastSeenPos` when a drone loses LOS and enters `SEARCHING`.

---

## Milestone 3: Full Roguelite & Sector Campaign

### Locked M3 Decisions
- **True Roguelike Hardcore Wipe (Zero Softlocks):** Losing 100% of run `Credits`, `Scrap`, equipped gear, and Overclock Mods on wipe preserves high stakes; keeping Bay 1's free Starter Kit, unlocked Drone Bays, and Blueprints ensures instant relaunch without dead-ends.
- **Why Go Again (`Zenith Data` + Escalating Squad Curve):** Earned per kill/wave/elite, permanent `Zenith Data` turns even failed runs into long-term power (unlocking Bays, NPCs, Blueprints, and **Zenith Data Fabricator** discounts). Steep Drone #2–5 costs keep a 5-drone squad an earned peak-run milestone rather than an automatic default.

### M3 Checklist
- [ ] **Two-Tier Hardcore Roguelike Economy & Cost Curve:**
  - **Run-Bound (`Credits`, `Scrap`, Equipped Gear, Overclock Mods):** Lost 100% on total squad wipe. After a wipe, Bay 1 deploys a free Starter Kit; Drones #2–5 must be fabricated per run for unlocked bays on a high-stakes escalating cost curve (e.g., ~200 / 500 / 1000 / 2000 CR + Scrap).
  - **Permanent (`Zenith Data`, `Polymer`, Unlocked Drone Bays, Blueprints):** Earned from kills, elites, and waves; persist across wipes to fund permanent Genesis Chamber bays (1 drone capacity per bay), Blueprints, Workshop NPCs, and **Zenith Data Fabricator** discounts (up to 40% off in-run Drone #2–5 fabrication costs).
- [ ] **Run-Specific Overclock Mods & Persistent Hull Damage:** Buy temporary run-only Overclock Mods between nodes; retain post-strike hull damage across run nodes and spend run resources at the Repair Deck to restore hulls.
- [ ] **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Alien Depot, SOS Signal, Elite, Workshop/Rest, Sector Boss).
- [ ] **Instanced ARPG Hardware Drops & Permadeath:** Replace blueprint-only sharing with instanced loot quantities; Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed), NPC Programmer (Server Room / Gambit slot capacity), and Zenith Data Fabricator (Drone #2–5 cost discounts); expand Auto-Scrap Filter rules.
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
