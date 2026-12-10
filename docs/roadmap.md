# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR / ZD`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

---

## Milestone 2.7: Tactical Arena Overhaul (Obstacle Physics, Procedural Maps & Hindrances)

### Locked M2.7 Decisions
- **Physical Obstacle Parity (No Clipping):** Steering alone fails under high-momentum deflection and enemy recoil; Circle-vs-AABB resolution (`core_mechanics.md` §8.4) is mandatory so cover is physically real for both drones and enemies.
- **Readable Geometry + Real Hindrances:** Plain blocks kill spatial depth and offer no tactical trade-offs. Seeded templates + compound props preserve clear pathing while Destructible Cover creates real Gambit/hardware counterplay.
- **Floor Hazard Zones Deferred:** Jammer Zones and Gravity Wells were built and shelved (closed PR #5, branch `claude/project-thread-rwm3u3`). Combat is 100% passive and no Gambit trigger can read a zone, so they added visual clutter without counterplay. Revisit only together with Gambit triggers/actions that react to hazards, as M2.9 arena affixes that meet its win-rate target.
- **Soft Tactical Shroud (Never Hard Black FoW):** Because combat is 100% passive, hard black-out FoW hides why Gambits fail and cramps `375x812` viewports. Dimmed terrain (`~35%`) + live sensor pools + `lastSeenPos` ghosts make Radar/Terahertz/Stealth visceral without sacrificing *Observe & Learn*.

### M2.7 Checklist
- [ ] **Sensor-Linked Tactical Shroud (Soft Fog of War):** Keep arena terrain and cover dimly visible (~35% brightness) while hiding enemies outside active squad sensor locks (`effectiveRange` + LOS):
  - Project live illuminated sensor pools per drone (visibly clipped by cover).
  - Render `Terahertz Array` detections behind solid cover as wireframe silhouettes.
  - Display a `3.0s` pulsing ghost blip at `lastSeenPos` when a drone loses LOS and enters `SEARCHING`.
- [ ] **Arena Floor & Lighting Atmosphere Polish:** Refine arena perimeter geometry, sector floor grid/markings, and rim/ambient lighting so the 3D diorama matches the visual polish of the Substrata rooms. Run it after the M2.8 form refinements (step 7 there): the strong cyan hemisphere/ambient light currently tints every drone face teal, so tune it against the final forms.

---

## Milestone 2.8: Drone Visual Identity (Sequential)

Work the steps in order, one PR each. A step is done only when the owner approves live arena and Workshop turntable screenshots. The arena is the primary judge: a form must read well at arena scale first, turntable detail comes second. Step 1 (shared foundation plus a first pass on all five forms) has shipped.

### Locked M2.8 Decisions
- **Procedural Now, glTF-Ready:** Drones stay procedural Three.js. Nobody is committed to authoring Blender art yet; the asset contract in `docs/game_design.md` §9.1 (axes, radius, material slots `face`/`edge`/`glow`/`grip`, `core` node, `UnitVisualRig` anchor names, triangle budget) is locked so any later source (owner in Blender, an artist, AI text-to-3D plus cleanup) can drop in without code changes. Why: at arena scale a drone is ~30 px on a phone, so hand-made detail mostly pays off in the Workshop turntable, and an AI scripting Blender would land close to procedural quality anyway.
- **Only Visible Parts Change The Model:** Form = model, Hull = edge metal finish, Blade = glow color/strength, Engine = exhaust trail preset, role = core color. Cell, reactor, sensor, processor, shield generator, and AI module get no model change. Why: every extra visible slot multiplies variants across 5 forms, and most of it is invisible in the arena.
- **Visuals Key On Part Id, Not Tier Or Damage Type:** Scrap-Metal and Carbon-Composite share tier 1 and Sharpened Edge and Vibro-Blade share Slashing, so tier/damage-type keys made those swaps invisible. `PART_VISUALS` maps ids; unknown ids fall back to defaults, so saves need no migration.
- **One Shared Foundation, Then One Form Per Step:** Refining forms one at a time on the shared material slots keeps the squad in one style; building each form from scratch on its own would drift into five styles, the problem the concept art already has.
- **Arena First, Turntable Second:** Drones must look good mainly in the arena, where a drone is ~30 px on a phone. Every refinement prioritizes silhouette, glow placement, and exhaust readability at arena scale over close-up detail.
- **Size And Camera Stay Fixed:** `RIG_VISUAL_SCALE = 1.45` and the arena camera framing stay as they are; arena readability comes only from silhouette, glow, and exhaust work in the refinement steps. Why: a larger draw size makes models look like they clip into cover, and a closer camera costs the whole-map overview the passive *Observe & Learn* loop needs.
- **Mobile Budget:** At most `3000` triangles per whole player rig (overlays included) and 4 chassis material slots plus the role core, every vertex within `1.3x` the visual radius, one model per form, no LOD levels (enforced by `unit-mesh-factory.service.spec.ts`).

### M2.8 Checklist
- [ ] **2. Shuriken Refinement:** Tune blade sweep, hub detail, and panel lights against the mockup at turntable and arena scale.
- [ ] **3. Dagger Refinement:** The 1.3x extent cap scaled the Dagger to 0.77, so it reads thin in the arena. Win readability back inside the cap (wider blade, shorter grip, stronger fuller), never by growing past the role rings. Check nose alignment at 2x speed.
- [ ] **4. Disc Refinement:** Make the crescent rim blades read as hooked blades rather than ring segments.
- [ ] **5. Sphere Refinement:** Add panel breakup so the orb does not read as a plain ball at arena scale.
- [ ] **6. Ion-Edge Refinement:** Balance the plasma ring brightness against the other forms' glow.
- [ ] **7. Arena Lighting Pass:** The M2.7 "Arena Floor & Lighting Atmosphere Polish" item, tuned against the finished forms.

---

## Milestone 2.9: Gambit Depth

Gambits must decide fights, not decorate them. A headless measurement on the PR 15 combat code (commit `46df442`, 3,840 seeded solo fights plus 576 in a target-priority prototype; summary in `docs/research/gambit-impact-2026-12.md`) found:
- The default routines (`Target Acquired -> Hit & Run`, `Hull Critical -> Evasive Orbit`) are not measurably better than no Gambits (Tier II, 120 runs each: EM build 65% vs 61%, p = 0.5; Dagger build 44% vs 57%, p = 0.05, so Hit & Run likely hurts the Dagger).
- Hardware decides outcomes: on starter and mid gear, Tier I is a near-certain win and Tier III a near-certain loss for almost every loadout.
- On the starter kit, an always-on `Take Cover` or `Evasive Orbit` costs ~13 points; on mid builds the cost is ~4.
- One hidden combo is the strongest answer measured: EM Scanner + `Enemy Charging -> Shield Flare`. Alone it lifts Tier II from 65% to 80%; with the default routines kept it reaches 72%. At Tier III (Durasteel) it lifts 38% to 75%. No measured loadout clears an 80% bar at Tier III, and nothing beats the Phalanx (best 33% at Tier II).
- A throwaway player target-priority patch (Warden first) lifted Tier III on the high build from 37% to 52% (+14.6); lowest-HP-first changed nothing.

Caveat: the exploration grid used 6 runs per cell (12 at Tier III), and the 30-run confirmation reused the same seeds, so single-cell numbers carry wide intervals.

Root cause: the four hostiles differ in movement role, stats, and shields, but every fight asks the same question (absorb ranged fire while chewing through HP), so there is one answer, and the Base AI already gives most of it.

### Locked M2.9 Decisions
- **Threat Affixes Are The Main Lever:** Contracts roll visible affixes that change how existing hostiles behave. Each affix poses a question the Base AI answers wrong and a Gambit answers right. Why: an affix reuses an existing enemy's model and AI, so each new question costs far less than a new archetype.
- **Affix Count Is Part Of The Tier:** Tier I rolls none (clean onboarding), Tier II one, Tier III and above two, seeded per contract like the arena layout. A tier sets loot, enemy stats, and affix count, so this stays inside "Tier Is The Only Difficulty Knob" (M3). Affixes do not need `threatLevel`; once the M3 Threat Bar picks the tier, affixes follow it with no extra work.
- **Differentiate The Existing Four Before Affixes:** Each hostile gets one signature behavior with a visible tell that the Base AI handles badly and a Gambit answers. The EMP Warden already has one (pulse plus Arc Lash) and stays unchanged. A new archetype is added only for a question that no existing archetype plus affix can pose, and it must pass the same gate. Why: the models and AI already exist, so identity costs far less than new enemies.
- **The Win-Rate Gate:** A signature behavior (step 5) or an archetype-and-affix pairing (step 6) ships only if it passes this test.
  - *Scope:* Tier II and above. Tier I is exempt, and defaults may keep winning there.
  - *Unit:* one drone on the tier's reference build (step 1) against a contract whose waves contain the behavior or pairing under test. Mixed-wave and squad contracts are reported, not gated.
  - *Pass:* the default routines win `<= 50%`, and at least one loadout the reference build can run with any one sensor wins `>= 80%`. Both are measured on at least 100 runs per cell with confirmation seeds never used during the search, and the Wilson 95% bound must agree: default upper bound `<= 60%`, answer lower bound `>= 70%`.
  - *Search:* candidates are every one-slot loadout from the sensor's triggers times every action, then a greedy hill-climb up to the processor's slot count, capped at 200 loadouts per cell. Claims about "no loadout" cover only this searched set.
  - *Breadth:* no single loadout may pass against more than half of a tier's pairings.
  - Why: without a number, balance drifts back to "defaults win", and 6-run cells cannot certify 80% (a true 60% loadout shows 80% or more in 23% of 6-run cells).
- **Scarcity, Not Secrecy:** Affixes are shown on the board before launch, because combat is 100% passive and hidden affixes turn programming into guesswork. Routines are free to edit, so the answer to one affix is a lookup. Depth comes from scarcity instead: one sensor per drone, 2–5 slots, and two affixes per Tier III contract whose answers should often need different sensors. A single drone then has to trade one answer for another, or the squad has to split the sensors.
- **Do Not Weaken The Base AI:** A drone with zero Gambits must stay fully functional (`docs/game_design.md` Section 5). Making default play worse without telling the player why only punishes new players.
- **Processors Own Gambit Slots:** Abacus (2), Cortex (3), and Omni-Node (5) stay the only source of slots. The M3 NPC Programmer no longer grants slot capacity. Why: two systems granting the same resource need a stacking rule and add nothing a processor swap does not already do.
- **Hazards Wait:** Floor hazards (M2.7, deferred) return only as arena affixes that pass the gate and offer an upside, so "leave the zone" never becomes a free always-correct rule.
- **Squad Sensor Sharing Is Gambit-Gated:** Squads share no contacts by default; free automatic sharing is rejected because it flattens the one-sensor-per-drone scarcity the gate counts on. A Follower may receive the Leader's contact only through a Gambit that costs a slot (see step 8), so the trade-off stays. This is not a fix for the Tier I stall where drones and a Guardian never meet.
- **One Target Priority Per Drone (shipped, `core_mechanics.md` Section 7.4):** Each drone gets one Workshop setting, `targetPriority`: `NEAREST` (default, today's behavior) or one enemy archetype first, with nearest as the tie-break and fallback. It is a setting, not a Gambit slot, and it uses no slot. Why: Warden-first targeting measured +13 points at Tier III on the reference build (`33%` to `46%`, `200` runs) and a Phalanx rebalance alone cannot reach the Tier III target without it. Richer targeting rules (lowest HP, conditions) wait; lowest-HP-first measured no gain.

### M2.9 Checklist
- [ ] **1. Gambit Loadouts In The Simulator (do first):** `npm run sim` (`docs/development_protocols.md` Section 3) already plays builds, squads, and per-drone Gambit lists (`"gambits": [[triggerId, actionId], ...]`) under the fixed protocol. The seedable combat RNG shipped, and the sim gives every loadout the same seed per run index. Pairing is partial (fights decorrelate after the first differing action), so compare loadouts by Wilson intervals at `100+` runs per cell. Still missing: a loadout search driver (the gate's candidate enumeration and hill-climb) and confirmation seeds kept separate from search seeds. The reference builds per tier live in `scripts/sim/reference-builds.json`; revisit them after the M3 Economy Pacing Rework.
- [ ] **2. Gambit Balance Pass:** Remove dominant, trap, and dead loadouts before adding questions, or every affix collapses into "Flare on charge". Hygiene targets, separate from the gate: the default routines at least break even with no Gambits, `Hit & Run` no longer a net loss on the Dagger, and `Enemy Charging -> Shield Flare` no longer the best answer to every contract. `Flank Exposed` and `Flank Maneuver` are dead today: enemies set `rotation = atan2(toTarget)` every tick with no turn rate, so a solo drone is never behind its attacker. Add an enemy turn-rate model, documented in `core_mechanics.md` Section 8.3 first, so flanking can work. Document every changed number in `core_mechanics.md` Section 7.2 first. Also resolve two build dead ends the sim exposed (decided 2026-12-10, fix here rather than separately): *Sphere* only works with the Hammer (Energy builds belong on Disc, `core_mechanics.md` Section 2.D), and *Energy Blade* lost every Tier III Phalanx contract (partly fixed 2026-12-10 by the Phalanx rebalance in `core_mechanics.md` Section 6.3: the Tier III reference now wins about `79%` overall on fresh seeds (`80%` and `78%`, `400` runs each) with Warden-first targeting; Hammer builds and Sphere still lose Tier III). Retune the rest in this pass so each viable blade has a chassis and a contract mix it wins, then re-run the sim.
- [ ] **2b. Enraged Hostiles (measured option, decided 2026-12-10):** Build only if a Tier III or squad sim run (100+ runs per cell) finds unsettled fights; otherwise leave unbuilt. Design when triggered: When Overdrive starts, hostiles drop retreat and hold behavior (kiting, back-off, Phalanx/Guardian hold roles) and close in, with a visible tell. Enraged adds no damage beyond the existing Overdrive ramp. Design it in `core_mechanics.md` first and run it through the sim protocol with Wilson intervals, because it shifts every number that reaches Overdrive. Why: a backstop so no fight can idle through Overdrive. The Tier I stall itself is already fixed by the patrol progress watchdog (`core_mechanics.md` Section 8.15, PRs 23 and 24): the PR 25 sim run showed 0 unsettled fights in 600 (Tier I and II, 100 runs per cell, 3 builds). Re-check unsettled counts at Tier III before relying on that.
- [ ] **3. Per-Gambit Impact Readout:** The strike report shows, per drone and Gambit, activations plus damage dealt and damage avoided while it was committed (for example hits blocked by Shield Flare, evasions during Evasive Orbit). Why: players cannot learn which rule won a fight from `topGambitActionId` alone. Define the telemetry formulas in `core_mechanics.md` first.
- [ ] **5. Archetype Identity Pass:** Give each existing hostile one signature behavior with a tell, designed in `core_mechanics.md` first with its punish against the Base AI and its intended Gambit answer. Starting candidates:
  - *Scythe* dives at a drone after a short wind-up. Answer: Evasive Orbit or Shield Flare on Enemy Charging (EM).
  - *Guardian* trades its current 50-point all-round shield for a frontal shield arc that blocks hits from the front. This needs step 2's turn rate. Answer: Flank Exposed (Terahertz) into Hit & Run or Flank Maneuver.
  - *Phalanx* projects a shield over nearby allies. Answer: a Gambit or `targetPriority = PHALANX_TANK` to break the projector first. Measured 2026-12-10: Phalanx-first targeting is worse than nearest-first today (`28%` vs `33%`, Tier III reference) because no shield exists yet, so build the projector and re-measure before promising this answer.
  - *EMP Warden* keeps its pulse and Arc Lash.
  Add only the triggers a behavior needs. Each behavior must pass the gate at Tier II and III.
- [ ] **6. First Affix Set (after step 5):** Design 3–4 affixes in `core_mechanics.md` first, each with its tell, its punish against the Base AI, and its intended Gambit answer. Affixes change archetype behaviors rather than replace them. Starting candidates: *Reflective* (periodic reflect phase that bounces melee damage back; answer: disengage on a tell), *Volatile* (explodes on death; answer: extended Hit & Run retreat, not Kinetic Ram), *Mortar* (telegraphed ground AoE on the drone; answer: reposition on Incoming Fire, Thermal). Add only the triggers an affix needs (for example *Self: In Danger Zone*, *Enemy: Reflecting*). Keep each affix narrow: every archetype-and-affix pairing must pass the gate before it ships. Tier IV has no sim data yet; gate it once a Tier IV reference build exists.
- [ ] **7. Affix Roll & Board Display:** Roll affixes per contract by tier (count as locked above, seeded per contract), show them on the contract card and the pre-launch screen, and persist them with the contract.
- [ ] **8. Squad Contact Sharing Gambit (after step 6, optional):** Design in `core_mechanics.md` first, for example a Follower action "Engage Leader's Contact" that seeds the Follower's `lastSeenPos` from the Leader's lock while the Leader holds one. Prototype in the step 1 simulator with squads at Tier II and III first. Ship only if solo-reference results keep passing the win-rate gate and squad contracts do not collapse to "one sensor spots for all" (report squad numbers with run count and Wilson interval). If M2.9 is full, move to M3.

---

## Milestone 3: Full Roguelite & Sector Campaign

### Locked M3 Decisions
- **True Roguelike Hardcore Wipe (Zero Softlocks):** Losing 100% of run `Credits`, `Scrap`, equipped gear, and Overclock Mods on wipe preserves high stakes; keeping Bay 1's free Starter Kit, unlocked Drone Bays, and Blueprints ensures instant relaunch without dead-ends.
- **Why Go Again (`Zenith Data` + Escalating Squad Curve):** Earned per kill/wave/elite, permanent `Zenith Data` turns even failed runs into long-term power (unlocking Bays, NPCs, Blueprints, and **Zenith Data Fabricator** discounts). Steep Drone #2–5 costs keep a 5-drone squad an earned peak-run milestone rather than an automatic default.
- **Blueprints License, Parts Are Fabricated Per Drone:** A researched blueprint grants only the right to fabricate. Every part copy costs run-bound `Credits` + `Scrap` per drone; unequipped copies sit in a run-bound Part Stash; a wipe loses every copy. Why: free re-equipping of unlocked parts made a wipe cost nothing lasting and left Credits/Scrap with a single sink (drone fabrication, dead after ~2 Tier III wins).
- **Persistent Hull Damage, Scrap Repairs:** Hull damage carries between strikes; the Repair Deck restores HP for `Scrap` per HP. `Scrap` is the upkeep currency, `Credits` the build currency. Why: free full heals made Tier I farming risk-free. Per-HP price is `0.5` Scrap in the `core_mechanics.md` Section 6.8.3 proposal.
- **Destroyed Drone Is Lost With Its Parts:** A drone at `hp <= 0` after a strike the squad survives is scrapped with every equipped part; the bay stays unlocked and refills at fabrication cost. Bay 1 refills with a free Starter Kit drone (zero-softlock rule, same as wipe).
- **Fixed Loot Per Tier:** Strike loot no longer scales with `squadPower` or `successfulRuns`; each tier pays a fixed amount (a single value per resource, Section 6.8.2 proposal), harder tiers clearly more. Why: gear-scaled loot snowballed (better gear paid more).
- **Research Pacing Target ≈ 200 Strikes (decided 2026-12-10, was 12 hours):** Unlocking all research takes about 200 strikes, with `Polymer` and `Zenith Data` both gating (today `Polymer` income is ~25x `Zenith Data` per win against a 3.6x price ratio, so only ZD gates and everything unlocks in about 80 strikes). Interim target; restate in runs once the campaign map defines run length.
- **Threat Bar Gates Mission Tiers:** A run-bound `threatLevel` decides which tiers the contract board offers. A fresh run offers only Tier I. Every settled strike (win, loss, or retreat) adds one tick; it never drops during a run and resets to zero on a squad wipe. The board is a sliding window (current tier plus the one below), so Tier I leaves the board as threat climbs and Tier IV finally becomes reachable. Why: today the board offers Tier I–III from the first mission, and a hidden lifetime `successfulRuns` scaler raises enemy HP (up to 1.5x), loot, and Overdrive timers without ever resetting, so a wiped starter-kit drone faces harder enemies than a new player. Ticking on every strike stops endless Tier I farming; the wipe reset keeps the zero-softlock rule.
- **Tier Is The Only Difficulty Knob:** The tier sets fixed loot (see Fixed Loot Per Tier) and enemy stats. All `successfulRuns` scaling is deleted: `runScale` on enemy HP/shields, the `successfulRuns` terms in `tierMultiplier`, and contract `durationSeconds` growth. `successfulRuns` stays a career stat only. Threat itself adds no reward or stat bonus inside a tier.
- **Campaign Map Absorbs The Threat Bar:** When the Node-Based Liberation Campaign ships, sector depth drives `threatLevel` instead of a flat per-strike tick. Build the bar as one run-bound counter so the map can take it over without a second progress system.

### M3 Checklist
- [ ] **Economy Pacing Rework (do first):** *Design proposed in `core_mechanics.md` Section 6.8 (awaiting owner sign-off on every number; risks listed in 6.8.7).* Implement the five pacing decisions above. Document every formula and number in `core_mechanics.md` §6 first (fixed per-tier loot table, per-part fabrication prices from the blueprint Zenith Data price (6.8.4), Scrap-per-HP repair, retuned research income to hit the ~200 strike target), then code: Part Stash + per-drone fabrication in `WorkshopStore`, persisted hull HP + Repair Deck, destroyed-drone scrapping in `StrikeRewardService`, and a save-schema migration (existing saves get one free copy of each currently equipped part).
- [ ] **Threat Bar & Tier Gating (after Economy Pacing Rework):** Implement the three threat decisions above. Document in `core_mechanics.md` §6 first: `threatLevel` (run-bound integer, +1 per settled strike, reset on wipe in §6.7.3), `currentTier = min(IV, 1 + floor(threatLevel / STRIKES_PER_TIER))` with `STRIKES_PER_TIER` as a tunable constant (starting guess `3`, tune in playtests), board window `{currentTier - 1, currentTier}` (all Tier I at `threatLevel < STRIKES_PER_TIER`), and removal of every `successfulRuns` term from §6.2, §6.3, and §6.6. Then code: `threatLevel` in `PlayerStore` (persisted, reset in wipe resolution), tier selection in `MissionStore.refreshContracts` from the window instead of the fixed I/II/III index, deletion of `runScale` in `ShurikenStatsService` and `liberation-strike.ts`, a threat meter on `/liberation` showing ticks to the next tier, and a save migration that starts existing saves at `threatLevel = 0`. Coordinate with any in-flight change to `TIER_SCALING` combat multipliers; this item only changes which tiers are offered, not the per-tier stats. Keep `PHALANX_TANK` out of Tier I contracts as the primary enemy (today the fixed `index === 2` rule limits it to Tier III; preserve an equivalent `tier >= II` rule when tiers come from the window): a solo starter-kit drone wins only about half of its Tier I Phalanx fights on a fresh run.
- [ ] **Run-Specific Overclock Mods:** Buy temporary run-only Overclock Mods between nodes. (Persistent hull damage and the Scrap Repair Deck ship with the Economy Pacing Rework.)
- [ ] **Node-Based Liberation Campaign:** Slay-the-Spire style route selection across Mega-City sectors (Patrol, Alien Depot, SOS Signal, Elite, Workshop/Rest, Sector Boss).
- [ ] **Instanced ARPG Hardware Drops & Permadeath:** Drops add free part copies to the Part Stash (same instances the Economy Pacing Rework fabricates); Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed), NPC Programmer (Server Room; no longer grants Gambit slots, see M2.9, new upgrade TBD), and Zenith Data Fabricator (Drone #2–5 cost discounts); expand Auto-Scrap Filter rules.
- [ ] **Reverse-Engineering Mainframe:** Dismantle rare/alien hardware to permanently upload unique routines or earn permanent Component Mastery bonuses on common hardware classes.

---

## Milestone 4: Onboarding, PWA & Endgame Polish

- [ ] **Scheduled Balance-Sim Run & Formula Replay Tests:** The seedable combat RNG shipped (`core_mechanics.md` Section 8.18). Still open: a scheduled `npm run sim` run that flags drift against the committed reference numbers, and engine-level replay tests for the damage formulas once the damage-formula rework merges.
- [ ] **Optional `.glb` 3D Chassis Pipeline:** Add lazy Draco-compressed `.glb` mesh swap-in through `UnitMeshFactoryService` (`UnitVisualRig` anchors) following the asset contract in `docs/game_design.md` §9.1: material slots `face`/`edge`/`glow`/`grip` receive the hull finish and blade glow at load, a `core` node takes the role color, plus future cosmetic skin material hooks. Decide the art source (owner in Blender, artist, or AI text-to-3D plus cleanup) when this starts. Ship with an in-repo validator script (axes, radius, slot and node names, triangle budget, compression) and a Blender export script; add a Blender agent skill at that point that only tells agents how to run them.
- [ ] **Onboarding & Late-Game Balance:** Concise first-run Gambit/Workshop walkthrough and full campaign economy/difficulty tuning across M3 Sectors.
- [ ] **Bounded Recent Strikes History (Build Tuning):** Persist the last 5–10 `StrikeSettlement` snapshots (contract tier, outcome, and per-drone combat telemetry), accessible from `/liberation` or `/hub`, so players can compare build and gambit iterations across runs.
- [ ] **Mobile PWA & Ergonomics:** Installable PWA manifest, refined mobile touch targets, and save export/import in Settings.
- [ ] **Endgame — Endless Simulation Matrix:** Limit-testing endless wave mode unlocked after defeating the final Zenith Monolith.

---

## Milestone 5: Cloud Saves, Leaderboards & Async PvP (Firebase)

- [ ] **Firebase Auth & Cloud Save Sync:** Anonymous Auth (upgradeable to Google/Apple) syncing versioned `SAVE_SCHEMA_VERSION` snapshots via `storage.utils.ts` into Firestore for cross-device mobile persistence.
- [ ] **Endless Matrix Leaderboards:** Firestore leaderboard recording top Endless Simulation Matrix wave clears and winning squad builds.
- [ ] **Asynchronous PvP (Ghost Squads):** Upload 1–5 Shuriken loadouts + Gambit routines to Firestore; challengers pull opponent snapshots and simulate battles locally in `CombatEngineService`.
- [ ] **Headless Match Verification (Optional Anti-Cheat):** Run pure-TypeScript combat validation in Firebase Cloud Functions if ranked PvP requires server-authoritative verification.
