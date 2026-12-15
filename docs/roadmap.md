# Rogue:BLADE Roadmap

This document tracks **only unfinished** development milestones and the locked constraints required for session continuity. When a wave or milestone completes, delete its section from this file (git history is the archive) and update `README.md` whenever player-visible features ship.

## Locked Baseline Constraints

- **Pure Passive Auto-Battler:** Gambits drive 100% of combat behavior; no manual combat overrides. Arena controls stay limited to Pause/Play, `1x`/`2x` speed, and tactical overlays.
- **Mobile-First Responsive UI:** Target `375x812` portrait through desktop with zero horizontal overflow, sticky `TopBar` (`CR / PLY / SCR / ZD`), and lightweight CSS styling.
- **SSoT Mechanics Sync:** Update `docs/core_mechanics.md` before or concurrently with any math/mechanics code change.
- **Save Schema Discipline:** Version persisted state (`rogueBlade_saveVersion`) and migrate cleanly when introducing breaking schema changes.

---

## Sequence (decided 2026-12-14, revised after owner call)

Work the milestones in this order. The visual track is independent and the owner interleaves it as they see fit.

1. **M2.5 Roster & Campaign Design (design only):** node types, run length, Elites and Bosses, one specialty per drone form, the visual language for special Gambit attacks, and the mobile performance budget. Why (owner, 2026-12-14): decide what the game must be tuned for before tuning Gambits.
2. **M2.9 Gambit Foundation:** build the roster from M2.5, then fix dead and dominant loadouts, add the impact readout, and ship hostile identity and form specialties with their visuals. Affixes wait.
3. **M3 Campaign:** first-run walkthrough, then the map and everything that rides on it.
4. **M3.5 Gambit Affixes:** built against the real roster and map.
5. **M4 Polish**, then **M5 Firebase** (needs the cross-device determinism check first).
- **Visual track (parallel):** M2.8 drone forms, then the arena lighting pass. Land the M2.7 Tactical Shroud before M3.5, because sensor scarcity must read on screen.

---

## Milestone 2.5: Roster & Campaign Design (design only, do first)

Nothing here ships code. Each item ends as an owner-approved section in `core_mechanics.md` and `game_design.md`. M2.9 then builds and tunes against it, so no number is tuned twice.

### Locked M2.5 Decisions
- **Design Before Tuning (owner, 2026-12-14):** Elites, Bosses, and the map are designed before the Gambit balance pass, so the balance work targets the real roster.
- **Every Form Has One Specialty (owner, 2026-12-14):** Each of the five forms (Shuriken, Disc, Dagger, Sphere, Ion-Edge) is very good against one enemy and ordinary against the rest. Why: a form choice then answers a question the contract poses, on top of what hardware alone decides. **Balance model (owner, 2026-12-14): a specialty needs the right Gambit.** The form only shines against its enemy when paired with a matching Gambit action, so form choice and programming both matter; without the Gambit the form is ordinary. Risks to design against: (1) a strict counter table turns the Workshop into a lookup, which defeats the scarcity decision in M3.5, so every other form must stay able to win and the specialty Gambit must cost a slot; (2) the fifth form has no matching hostile, which the Ion-Edge decision below resolves; (3) contracts must mix enemies so no form is dead weight.
- **Ion-Edge Is The Plasma Lightsaber (owner, 2026-12-14):** Ion-Edge is not a counter to one enemy. It cuts through almost anything (it ignores most armor and shield, as the Energy/Plasma blade does against Zenith shields in `game_design.md` §7) and is extremely energy hungry, so its power is limited by the reactor and by how long the drone stays engaged. Its specialty is the trade-off, not a prey enemy. Design constraints: (1) the energy cost must really bind, or Ion-Edge plus Energy Blade becomes the dominant build; (2) it must differ from Dagger, whose crit armor penetration already covers anti-armor, so Dagger stays a flanking crit specialist and Ion-Edge a sustained, energy-gated cutter; (3) a Gambit that powers the edge up or down gives the energy cost a decision; (4) the visual is an igniting plasma blade whose glow shows its charge state. **Energy model (owner, 2026-12-14): ignite and power down by Gambit.** The blade is unlit by default; a Gambit action lights it and another powers it down, and energy burns only while it is lit. Conflict to resolve in the design: a drone with zero Gambits must stay functional (M2.9 "Do Not Weaken The Base AI"), so an unlit Ion-Edge needs a usable fallback edge, and the default routines must not leave it dark. Mechanism and numbers are designed in `core_mechanics.md` first (M2.5 step 3).
- **Specialties Are Guarded By Measurement, Not A Cap (owner, 2026-12-14):** Specialties ship only if the sim shows no single form-and-Gambit pair wins more than half of a tier's mixed contracts (the existing Breadth rule, `100+` runs per cell, Wilson 95%). There is no cap on specialty Gambits per squad; the slot cost is the only limit. Revisit the cap if the sim fails the check.
- **Every Form Stays Useful (owner, 2026-12-14):** Two measures together. The contract generator guarantees each enemy type appears often enough per tier that no specialty is dead weight, and the contract board shows the enemy mix before launch so the player picks forms to match (consistent with M3.5 "Scarcity, Not Secrecy").
- **Campaign Map Shape (owner, 2026-12-14; design in `core_mechanics.md` Section 6.9):** one run is the whole city, `3` sectors of `10` layers (about `30` nodes, `24` fights, `75-90` min); five node types (Combat, Elite, Depot, Rest, Boss), SOS Signal dropped to avoid an NPC dependency; a random branching map with `3` layers of fog lookahead and guaranteed Rest and Depot spacing; repair only at Rest (free up to `50%` of max HP) and Depot (`0.5` Scrap per HP); depth sets the tier at about `8` layers per tier, side branches show one tier up or down. Why: gear and currency are run-bound, so the run must span the whole tier ladder, and gated repair is what gives a route a cost. Elite and Boss enemies are designed in their own thread; Rest value, the ladder compression and hull attrition are unmeasured (Section 6.9.7).
- **Elites And Bosses (owner, 2026-12-14; design in `core_mechanics.md` Section 6.10):** Elites are new Elite-only archetypes, not stat variants (a stat multiplier breaks Tier Is The Only Difficulty Knob and repeats the finding that stats make Gambits irrelevant). Two at launch: `CARRIER` (launches Scythe adds, capped alive and per fight) and `STALKER` (locks one drone). An Elite node is the layer's tier with `1` Elite plus escorts, `2-3` per sector, always avoidable. Elites pay a pick of `1` of `3` parts plus bonus Credits and Scrap. Bosses are three unique units (Slums Warlord, Foundry Colossus, Zenith Monolith), each testing one skill; a Boss pays a better pick plus Zenith Data and gives no heal. Why: stat variants make fights longer only, one Elite type is solved by the third node, and a heal at the sector gate undoes gated repair. Risks: nothing is measured; the Tier IV cliff may make an Elite node a trap; `6-9` part picks per run are an untested economy input; three bespoke bosses are a large build; Decided with it: picks offer only researched blueprints; the Stalker locks the lowest-HP drone; the Colossus wears `3-4` discrete plates; a Boss loss allows one retry and a second loss with survivors ends the run; sim targets are Elite `55-70%` and Boss `40-60%` win at carried-over hull. Also decided: a lost Combat or Elite node stays uncleared and the player takes another branch (Section 6.9.6); the Phalanx projected shield is built in M2.9 so Disc Shield Breaker keeps its prey, gated by a fresh-seed Tier III sim. The sim starts Elite and Boss fights at about `60%` hull (working figure, the attrition re-sim may replace it). No open design points remain in this section.
- **Special Gambit Attacks Need Their Own Visuals (owner, 2026-12-14):** Every special Gambit action gets a telegraph and an effect readable at arena scale (about `30 px` per drone on a phone). Why: the game is passive, so the player learns what a Gambit did only by seeing it. Readability uses both hard limits and review (owner, 2026-12-14): a cap on effect radius, duration and simultaneous effects, set in step 4, plus phone-scale screenshot review and a multi-seed contact sheet in the first PR. This stays inside the M2.8 locks: no new model slots, the `3000` triangle budget, and the mobile budget below.

### M2.5 Checklist
- [ ] **3. Drone Form Specialties (designed 2026-12-14/15 in `core_mechanics.md` Section 2.D2; owner chose margin `+25`, Backstab crit plus `1.5x` plus frontal-arc bypass, Scythe packs of `3` at Tier II+, Ion-Edge default routines ignite; every number is a placeholder for the M2.9 sim; remove this item once PR 42 merges):** Pick one enemy per form and write the mechanic behind it in `core_mechanics.md` Section 2.D. The form stats already hint at roles: Dagger has `2x` crit chance and `50%` crit armor penetration (anti-armor), Shuriken is fast with `1.1x` damage, Sphere is slow with `1.7x` armor and `0.3x` crit, Disc has `1.3x` armor, Ion-Edge `1.2x` crit. Signature mechanics chosen by the owner on 2026-12-14 (numbers and exact triggers still to be designed in `core_mechanics.md`, each with its unlocking Gambit and visual):
  - *Dagger, Backstab:* the first hit from behind a target's facing is a guaranteed crit. Unlock: Flank Maneuver. Prey: Guardian. Needs the enemy turn-rate model from M2.9 step 2.
  - *Shuriken, Bladestorm:* a Piercing Dash variant that hits several enemies in one pass. Prey: Scythe swarms. Visual: spinning star trail. Must differ clearly from `act_piercing_dash`, or it is a reskin.
  - *Disc, Shield Breaker:* a rim sweep that strips a shield or the Phalanx's projected shield in one pass. Unlock: a new Shield Strip action. Prey: Phalanx. Must not overlap Shield Flare.
  - *Sphere, Stun Anchor:* a slam that cannot be stunned for `2s` and breaks an EMP stun on nearby allies. Unlock: a new Brace action. Prey: EMP Warden.
  - *Ion-Edge* has no prey enemy: it follows the plasma-lightsaber decision above, with the ignite-by-Gambit energy model chosen by the owner.
  Each specialty also names its matching Gambit action. Each specialty needs a measurable target (for example, the specialty form with its Gambit beats its enemy by a set margin over the average form on equal hardware, and without the Gambit it does not, `100+` runs per cell, Wilson 95%; the margin is the owner's call) and a stated reason it does not trap the other forms.
- [ ] **4. Special Gambit Attack Visuals (design):** For every special Gambit action and form specialty, define the telegraph, the effect, the colour and the duration, per `core_mechanics.md` Section 8. Reuse the existing material slots and effect pools; no new per-frame allocations. Review on screenshots at phone scale before building, with a multi-seed contact sheet, per the Look Before PR rule.
- [ ] **5. Performance Budget:** Set a target frame rate and battery/thermal budget on a mid-range phone (5 drones, Shroud, special-attack effects, Elites on screen) and measure the current arena as the baseline. The triangle cap alone does not bound frame time.

### M2.5 Alternatives Parked For Later (considered 2026-12-14, not chosen)
Revisit these if a chosen design fails its measurable target or reads badly on screen.
- **Dagger, Execute:** crits on targets below `30%` HP are doubled. No clear prey enemy.
- **Shuriken, Ricochet:** a thrown blade bounces between nearby enemies. Strong vs clusters, but ranged and against the melee fantasy.
- **Disc, Guard Spin:** blocks melee damage for `1.5s`. Overlaps Shield Flare, no clear prey.
- **Sphere, Seismic Slam:** area knockback after a Hammer hit. Strong vs groups, no clear prey.
- **Ion-Edge energy models:** (a) drain every second while engaged, weak fallback edge at zero energy; (b) a large energy cost per hit, giving a burst rhythm. The owner chose ignite and power down by Gambit.
- **Fifth-form options (before the lightsaber decision):** specialize against Elite variants; add a fifth hostile archetype; counter a trait that two hostiles share (shields or stuns); leave Ion-Edge as the generalist.
- **Balance models:** a strong lead with every form still viable; a hard counter per enemy. The owner chose "needs the right Gambit".
- **Anti-lookup, cap on specialty Gambits per squad:** not adopted; the sim check below is the only guard for now.

---

## Visual Track A: Milestone 2.8 Drone Visual Identity (Sequential)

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
Form specialties (M2.5 step 3) add effects per form. Keep each refinement's silhouette and glow work independent of them, and expect a later pass to add the specialty effect once M2.9 step 4 builds it.
- [ ] **2. Shuriken Refinement:** Tune blade sweep, hub detail, and panel lights against the mockup at turntable and arena scale.
- [ ] **3. Dagger Refinement:** The 1.3x extent cap scaled the Dagger to 0.77, so it reads thin in the arena. Win readability back inside the cap (wider blade, shorter grip, stronger fuller), never by growing past the role rings. Check nose alignment at 2x speed.
- [ ] **4. Disc Refinement:** Make the crescent rim blades read as hooked blades rather than ring segments.
- [ ] **5. Sphere Refinement:** Add panel breakup so the orb does not read as a plain ball at arena scale.
- [ ] **6. Ion-Edge Refinement:** Balance the plasma ring brightness against the other forms' glow. The Ion-Edge now has an unlit and a lit state (M2.5, plasma lightsaber), so tune both and the ignite transition, not one steady glow.
- [ ] **7. Arena Lighting Pass:** The M2.7 "Arena Floor & Lighting Atmosphere Polish" item, tuned against the finished forms.

---
## Visual Track B: Milestone 2.7 Tactical Arena Overhaul (Obstacle Physics, Procedural Maps & Hindrances)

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
## Milestone 2.9: Gambit Foundation

Gambits must decide fights, not decorate them. Reordered 2026-12-14: it now follows M2.5 (design). It builds the roster, then holds the balance, readout, archetype-identity and form-specialty work; the affix steps moved to M3.5. A headless measurement on the PR 15 combat code (commit `46df442`, 3,840 seeded solo fights plus 576 in a target-priority prototype; summary in `docs/research/gambit-impact-2026-12.md`) found:
- The default routines (`Target Acquired -> Hit & Run`, `Hull Critical -> Evasive Orbit`) are not measurably better than no Gambits (Tier II, 120 runs each: EM build 65% vs 61%, p = 0.5; Dagger build 44% vs 57%, p = 0.05, so Hit & Run likely hurts the Dagger).
- Hardware decides outcomes: on starter and mid gear, Tier I is a near-certain win and Tier III a near-certain loss for almost every loadout.
- On the starter kit, an always-on `Take Cover` or `Evasive Orbit` costs ~13 points; on mid builds the cost is ~4.
- One hidden combo is the strongest answer measured: EM Scanner + `Enemy Charging -> Shield Flare`. Alone it lifts Tier II from 65% to 80%; with the default routines kept it reaches 72%. At Tier III (Durasteel) it lifts 38% to 75%. No measured loadout clears an 80% bar at Tier III, and nothing beats the Phalanx (best 33% at Tier II).
- A throwaway player target-priority patch (Warden first) lifted Tier III on the high build from 37% to 52% (+14.6); lowest-HP-first changed nothing.

Caveat: the exploration grid used 6 runs per cell (12 at Tier III), and the 30-run confirmation reused the same seeds, so single-cell numbers carry wide intervals.

Root cause: the four hostiles differ in movement role, stats, and shields, but every fight asks the same question (absorb ranged fire while chewing through HP), so there is one answer, and the Base AI already gives most of it.

### Locked M2.9 Decisions
- **Differentiate The Existing Four Before Affixes:** Each hostile gets one signature behavior with a visible tell that the Base AI handles badly and a Gambit answers. The EMP Warden already has one (pulse plus Arc Lash) and stays unchanged. A new archetype is added only for a question that no existing archetype plus affix can pose, and it must pass the same gate. Why: the models and AI already exist, so identity costs far less than new enemies.
- **The Win-Rate Gate:** A signature behavior (step 5) or an archetype-and-affix pairing (M3.5 step 1) ships only if it passes this test.
  - *Scope:* Tier II and above. Tier I is exempt, and defaults may keep winning there.
  - *Unit:* one drone on the tier's reference build (step 1) against a contract whose waves contain the behavior or pairing under test. Mixed-wave and squad contracts are reported, not gated.
  - *Pass:* the default routines win `<= 50%`, and at least one loadout the reference build can run with any one sensor wins `>= 80%`. Both are measured on at least 100 runs per cell with confirmation seeds never used during the search, and the Wilson 95% bound must agree: default upper bound `<= 60%`, answer lower bound `>= 70%`.
  - *Search:* candidates are every one-slot loadout from the sensor's triggers times every action, then a greedy hill-climb up to the processor's slot count, capped at 200 loadouts per cell. Claims about "no loadout" cover only this searched set.
  - *Breadth:* no single loadout may pass against more than half of a tier's pairings.
  - Why: without a number, balance drifts back to "defaults win", and 6-run cells cannot certify 80% (a true 60% loadout shows 80% or more in 23% of 6-run cells).
- **Do Not Weaken The Base AI:** A drone with zero Gambits must stay fully functional (`docs/game_design.md` Section 5). Making default play worse without telling the player why only punishes new players.
- **Processors Own Gambit Slots:** Abacus (2), Cortex (3), and Omni-Node (5) stay the only source of slots. The M3 NPC Programmer no longer grants slot capacity. Why: two systems granting the same resource need a stacking rule and add nothing a processor swap does not already do.
- **One Target Priority Per Drone (shipped, `core_mechanics.md` Section 7.4):** Each drone gets one Workshop setting, `targetPriority`: `NEAREST` (default, today's behavior) or one enemy archetype first, with nearest as the tie-break and fallback. It is a setting, not a Gambit slot, and it uses no slot. Why: Warden-first targeting measured +13 points at Tier III on the reference build (`33%` to `46%`, `200` runs) and a Phalanx rebalance alone cannot reach the Tier III target without it. Richer targeting rules (lowest HP, conditions) wait; lowest-HP-first measured no gain.

### M2.9 Checklist
- [ ] **0. Roster Build (first, from M2.5):** Implement the Elite archetypes (`CARRIER`, `STALKER`), the three Sector Bosses (`core_mechanics.md` Section 6.10; build order Warlord, Colossus, Monolith) and the form specialties as designed in M2.5, plus their sim support (`npm run sim` mixes, reference builds). Why: tuning needs the real enemies in the sim. Each ships only once it passes the gate below.
- [ ] **1. Gambit Loadouts In The Simulator:** `npm run sim` (`docs/development_protocols.md` Section 3) already plays builds, squads, and per-drone Gambit lists (`"gambits": [[triggerId, actionId], ...]`) under the fixed protocol. The seedable combat RNG shipped, and the sim gives every loadout the same seed per run index. Pairing is partial (fights decorrelate after the first differing action), so compare loadouts by Wilson intervals at `100+` runs per cell. The loadout search driver and confirmation seeds shipped as `npm run sim:search` (`docs/development_protocols.md` Section 3). Still open: the reference builds per tier live in `scripts/sim/reference-builds.json`; revisit them now that the Economy Pacing Rework and the Threat Bar have shipped (price them in Credits and Scrap, `core_mechanics.md` Section 6.8.7 point 8).
- [ ] **2. Gambit Balance Pass:** Remove dominant, trap, and dead loadouts before adding questions, or every affix collapses into "Flare on charge". Hygiene targets, separate from the gate: the default routines at least break even with no Gambits, `Hit & Run` no longer a net loss on the Dagger, and `Enemy Charging -> Shield Flare` no longer the best answer to every contract. `Flank Exposed` and `Flank Maneuver` are dead today: enemies set `rotation = atan2(toTarget)` every tick with no turn rate, so a solo drone is never behind its attacker. Add an enemy turn-rate model, documented in `core_mechanics.md` Section 8.3 first, so flanking can work. Document every changed number in `core_mechanics.md` Section 7.2 first. Also resolve two build dead ends the sim exposed (decided 2026-12-10, fix here rather than separately): *Sphere* only works with the Hammer (Energy builds belong on Disc, `core_mechanics.md` Section 2.D), and *Energy Blade* lost every Tier III Phalanx contract (partly fixed 2026-12-10 by the Phalanx rebalance in `core_mechanics.md` Section 6.3: the Tier III reference now wins about `79%` overall on fresh seeds (`80%` and `78%`, `400` runs each) with Warden-first targeting; Hammer builds and Sphere still lose Tier III). Retune the rest in this pass so each viable blade has a chassis and a contract mix it wins, then re-run the sim.
- [ ] **2b. Enraged Hostiles (measured option, decided 2026-12-10):** Build only if a Tier III or squad sim run (100+ runs per cell) finds unsettled fights; otherwise leave unbuilt. Design when triggered: When Overdrive starts, hostiles drop retreat and hold behavior (kiting, back-off, Phalanx/Guardian hold roles) and close in, with a visible tell. Enraged adds no damage beyond the existing Overdrive ramp. Design it in `core_mechanics.md` first and run it through the sim protocol with Wilson intervals, because it shifts every number that reaches Overdrive. Why: a backstop so no fight can idle through Overdrive. The Tier I stall itself is already fixed by the patrol progress watchdog (`core_mechanics.md` Section 8.15, PRs 23 and 24): the PR 25 sim run showed 0 unsettled fights in 600 (Tier I and II, 100 runs per cell, 3 builds). Re-check unsettled counts at Tier III before relying on that.
- [ ] **3. Per-Gambit Impact Readout:** The strike report shows, per drone and Gambit, activations plus damage dealt and damage avoided while it was committed (for example hits blocked by Shield Flare, evasions during Evasive Orbit). Why: players cannot learn which rule won a fight from `topGambitActionId` alone. Define the telemetry formulas in `core_mechanics.md` first.
- [ ] **5. Archetype Identity Pass:** Give each existing hostile one signature behavior with a tell, designed in `core_mechanics.md` first with its punish against the Base AI and its intended Gambit answer. Starting candidates:
  - *Scythe* dives at a drone after a short wind-up. Answer: Evasive Orbit or Shield Flare on Enemy Charging (EM).
  - *Guardian* trades its current 50-point all-round shield for a frontal shield arc that blocks hits from the front. This needs step 2's turn rate. Answer: Flank Exposed (Terahertz) into Hit & Run or Flank Maneuver.
  - *Phalanx* projects a shield over nearby allies. Answer: a Gambit or `targetPriority = PHALANX_TANK` to break the projector first. Measured 2026-12-10: Phalanx-first targeting is worse than nearest-first today (`28%` vs `33%`, Tier III reference) because no shield exists yet, so build the projector and re-measure before promising this answer.
  - *EMP Warden* keeps its pulse and Arc Lash.
  Add only the triggers a behavior needs. Each behavior must pass the gate at Tier II and III.
- [ ] **4. Form Specialties & Special Gambit Attack Visuals (build):** Ship the M2.5 specialties and the special-attack telegraphs and effects. Each specialty meets its M2.5 measurable target, and each effect reads at arena scale on the phone viewport. Order after step 5 so effects land with the behaviors they show.
- [ ] **Hazard Decision (owner, 2026-12-14): keep deferred.** Floor hazards return only as affixes that pass the gate and offer an upside. Decide again after the first affix set (M3.5 step 1) is measured; until then no hazard work.


---

## Milestone 3: Full Roguelite & Sector Campaign

### Locked M3 Decisions
- **True Roguelike Hardcore Wipe (Zero Softlocks):** Losing 100% of run `Credits`, `Scrap`, equipped gear, and Overclock Mods on wipe preserves high stakes; keeping Bay 1's free Starter Kit, unlocked Drone Bays, and Blueprints ensures instant relaunch without dead-ends.
- **Why Go Again (`Zenith Data` + Escalating Squad Curve):** Earned per kill/wave/elite, permanent `Zenith Data` turns even failed runs into long-term power (unlocking Bays, NPCs, Blueprints, and **Zenith Data Fabricator** discounts). Steep Drone #2–5 costs keep a 5-drone squad an earned peak-run milestone rather than an automatic default.
- **Blueprints License, Parts Are Fabricated Per Drone:** A researched blueprint grants only the right to fabricate. Every part copy costs run-bound `Credits` + `Scrap` per drone; unequipped copies sit in a run-bound Part Stash; a wipe loses every copy, except the parts the player salvages (core_mechanics.md Section 6.7.3 step 7). Why: free re-equipping of unlocked parts made a wipe cost nothing lasting and left Credits/Scrap with a single sink (drone fabrication, dead after ~2 Tier III wins).
- **Persistent Hull Damage, Scrap Repairs:** Hull damage carries between strikes; the Repair Deck restores HP for `Scrap` per HP. `Scrap` is the upkeep currency, `Credits` the build currency. Why: free full heals made Tier I farming risk-free. Per-HP price is `0.5` Scrap in the `core_mechanics.md` Section 6.8.3 proposal.
- **Destroyed Drone Is Lost With Its Parts:** A drone at `hp <= 0` after a strike the squad survives is scrapped with every equipped part; the bay stays unlocked and refills at fabrication cost. Bay 1 refills with a free Starter Kit drone (zero-softlock rule, same as wipe).
- **Fixed Loot Per Tier:** Strike loot no longer scales with `squadPower` or `successfulRuns`; each tier pays a fixed mean amount, varied ±20% per currency per win (a single table value per resource, Section 6.8.2, shipped), harder tiers clearly more. Why: gear-scaled loot snowballed (better gear paid more).
- **Research Pacing Target ≈ 200 Strikes (decided 2026-12-10, was 12 hours):** Unlocking all research takes about 200 strikes, with `Polymer` and `Zenith Data` both gating. The Threat Bar's narrow board (about `85 / 14 / 1` Tier I / II / III) stretched it to about `380-400` in the run model, so research prices were halved on 2026-12-14 (`core_mechanics.md` Section 6.8.5) and the model gave about `203`. After Tungsten-Weave (30 projects) it gives about `209` (`p10` `170`, `p90` `227`); no change made (`core_mechanics.md` Section 6.8.5). Interim target; restate in runs once the campaign map defines run length.
- **Campaign Map Absorbs The Threat Bar:** The Threat Bar shipped (`core_mechanics.md` Section 6.0, `STRIKES_PER_TIER = 10`). When the Node-Based Liberation Campaign ships, map depth drives `threatLevel` (layers cleared, `LAYERS_PER_TIER = 8`, Section 6.9.5) instead of a flat per-strike tick. It stays one run-bound counter so the map can take it over without a second progress system.
- **Elites And Bosses Are Missing Today (found 2026-12-14):** M3 drops, Elite nodes, the Sector Boss, the Zenith Monolith final boss, and the elite loot bonus in `core_mechanics.md` (Section 6.8, "deferred until elites exist") all assume enemies that do not exist. They are designed in M2.5 and built in M2.9, before the map.
- **Design Before Build:** Node types, run length, and Elite/Boss behavior are written into `core_mechanics.md` in M2.5 and tried in the sim first. The research pacing target is restated in runs only after the map defines run length.

### M3 Checklist
Work in order. Campaign design, Elites and Bosses, and the performance budget moved to M2.5 (design) and M2.9 (build).
- [ ] **1. First-Run Walkthrough (moved up from M4):** A concise Gambit/Workshop walkthrough must ship before the affix board UI, or new players meet the deepest systems untaught. Late-game balance stays in M4.
- [ ] **2. Node-Based Liberation Campaign:** Build `core_mechanics.md` Section 6.9: seeded branching map generator (`3` sectors, `10` layers, `3` layers of fog), the five node types, mid-run resume with a schema bump, gated repair at Rest and Depot, and layer-driven `threatLevel` with `LAYERS_PER_TIER = 8`. **Before building:** (a) re-run the run model with the map, `8` layers per tier and carried hull damage between stops, and set `REST_FREE_REPAIR_SHARE`, the Rest and Depot counts, and `LAYERS_PER_TIER` from it; (b) decide failed-node handling (Section 6.9.6) and whether the contract board survives in a run; (c) design Depot stock and prices; (d) restate the research pacing target in runs.
- [ ] **3. Run-Specific Overclock Mods:** Buy temporary run-only Overclock Mods at Depot nodes (Section 6.9.3). (Persistent hull damage and the Scrap Repair Deck ship with the Economy Pacing Rework.)
- [ ] **4. Instanced ARPG Hardware Drops & Permadeath:** Drops add free part copies to the Part Stash (same instances the Economy Pacing Rework fabricates); Elites and Bosses drop tiered/conditioned gear (`Scavenged`, `Overclocked`, `Mil-Spec`, `Zenith-Tech`) with randomized stat rolls; total squad wipe loses equipped run hardware.
- [ ] **5. Workshop NPC Meta-Upgrades:** Rescue and upgrade NPC Mechanic (Repair Deck / Nanite speed), NPC Programmer (Server Room; no longer grants Gambit slots, see M2.9, new upgrade TBD), and Zenith Data Fabricator (Drone #2–5 cost discounts); expand Auto-Scrap Filter rules.
- [ ] **6. Reverse-Engineering Mainframe:** Dismantle rare/alien hardware to permanently upload unique routines or earn permanent Component Mastery bonuses on common hardware classes.
- [ ] **7. Drone Experience Pool (Nanite XP, `game_design.md` §11):** Owner decided 2026-12-14: not now, revisit after M3 once the map and drops exist. If revisited, design it in `core_mechanics.md` first and check it against the Fixed Loot decision so it is not a second power curve.


---

## Milestone 3.5: Gambit Affixes (after M3 Map)

Moved from M2.9 on 2026-12-14. Affixes are the main lever for making Gambits decide fights; they wait until the Elite/Boss roster and the map exist so each pairing is gated once, against the real enemies. The measurements that motivate them are in M2.9's introduction and `docs/research/gambit-impact-2026-12.md`.

### Locked M3.5 Decisions
- **Threat Affixes Are The Main Lever:** Contracts roll visible affixes that change how existing hostiles behave. Each affix poses a question the Base AI answers wrong and a Gambit answers right. Why: an affix reuses an existing enemy's model and AI, so each new question costs far less than a new archetype.
- **Affix Count Is Part Of The Tier:** Tier I rolls none (clean onboarding), Tier II one, Tier III and above two, seeded per contract like the arena layout. A tier sets loot, enemy stats, and affix count, so this stays inside "Tier Is The Only Difficulty Knob" (M3). Affixes do not need `threatLevel`; once the M3 Threat Bar picks the tier, affixes follow it with no extra work.
- **Scarcity, Not Secrecy:** Affixes are shown on the board before launch, because combat is 100% passive and hidden affixes turn programming into guesswork. Routines are free to edit, so the answer to one affix is a lookup. Depth comes from scarcity instead: one sensor per drone, 2–5 slots, and two affixes per Tier III contract whose answers should often need different sensors. A single drone then has to trade one answer for another, or the squad has to split the sensors.
- **Hazards Wait:** Floor hazards (M2.7, deferred) return only as arena affixes that pass the gate and offer an upside, so "leave the zone" never becomes a free always-correct rule.
- **Squad Sensor Sharing Is Gambit-Gated:** Squads share no contacts by default; free automatic sharing is rejected because it flattens the one-sensor-per-drone scarcity the gate counts on. A Follower may receive the Leader's contact only through a Gambit that costs a slot (see M3.5 step 3), so the trade-off stays. This is not a fix for the Tier I stall where drones and a Guardian never meet.

### M3.5 Checklist
- [ ] **1. First Affix Set:** Design 3–4 affixes in `core_mechanics.md` first, each with its tell, its punish against the Base AI, and its intended Gambit answer. Affixes change archetype behaviors rather than replace them. Starting candidates: *Reflective* (periodic reflect phase that bounces melee damage back; answer: disengage on a tell), *Volatile* (explodes on death; answer: extended Hit & Run retreat, not Kinetic Ram), *Mortar* (telegraphed ground AoE on the drone; answer: reposition on Incoming Fire, Thermal). Add only the triggers an affix needs (for example *Self: In Danger Zone*, *Enemy: Reflecting*). Keep each affix narrow: every archetype-and-affix pairing must pass the gate before it ships. The Tier IV reference build now exists (`scripts/sim/reference-builds.json`, Neutronium Disc, about `79%` pooled at Tier IV, `core_mechanics.md` Section 6.3), so gate Tier IV pairings against it. The mid hull shipped (Tungsten-Weave, PR 37, about `40%` at Tier IV pooled, `core_mechanics.md` Section 6.3); re-measure the Tier IV reference and pairings with it before gating. Include Elite and Boss pairings, and decide the hazard question (M2.9 Hazard Decision).
- [ ] **2. Affix Roll & Board Display:** Roll affixes per contract by tier (count as locked above, seeded per contract), show them on the contract card and the pre-launch screen, and persist them with the contract.
- [ ] **3. Squad Contact Sharing Gambit (after step 1, optional):** Design in `core_mechanics.md` first, for example a Follower action "Engage Leader's Contact" that seeds the Follower's `lastSeenPos` from the Leader's lock while the Leader holds one. Prototype in the step 1 simulator with squads at Tier II and III first. Ship only if solo-reference results keep passing the win-rate gate and squad contracts do not collapse to "one sensor spots for all" (report squad numbers with run count and Wilson interval). Drop it if squad numbers collapse.

---

## Milestone 4: PWA & Endgame Polish

- [ ] **Scheduled Balance-Sim Run & Formula Replay Tests:** The seedable combat RNG shipped (`core_mechanics.md` Section 8.18). Still open: a scheduled `npm run sim` run that flags drift against the committed reference numbers, and engine-level replay tests for the damage formulas once the damage-formula rework merges. Add a cross-device determinism check: the same seeded fight must give identical results at different frame rates and on different browsers, which M5 PvP relies on.
- [ ] **Optional `.glb` 3D Chassis Pipeline:** Add lazy Draco-compressed `.glb` mesh swap-in through `UnitMeshFactoryService` (`UnitVisualRig` anchors) following the asset contract in `docs/game_design.md` §9.1: material slots `face`/`edge`/`glow`/`grip` receive the hull finish and blade glow at load, a `core` node takes the role color, plus future cosmetic skin material hooks. Decide the art source (owner in Blender, artist, or AI text-to-3D plus cleanup) when this starts. Ship with an in-repo validator script (axes, radius, slot and node names, triangle budget, compression) and a Blender export script; add a Blender agent skill at that point that only tells agents how to run them.
- [ ] **Late-Game Balance:** Full campaign economy and difficulty tuning across M3 Sectors. (The first-run walkthrough moved to M3 step 3.)
- [ ] **Bounded Recent Strikes History (Build Tuning):** Persist the last 5–10 `StrikeSettlement` snapshots (contract tier, outcome, and per-drone combat telemetry), accessible from `/liberation` or `/hub`, so players can compare build and gambit iterations across runs.
- [ ] **Mobile PWA & Ergonomics:** Installable PWA manifest, refined mobile touch targets, and save export/import in Settings. Pull save export/import forward if M3 ships before the PWA, because a campaign save is expensive to lose.
- [ ] **Endgame — Endless Simulation Matrix:** Limit-testing endless wave mode unlocked after defeating the final Zenith Monolith.
- [ ] **Cosmetic Drone Skins (`game_design.md` §10):** Owner decided 2026-12-14: decide after the core loop ships. The glTF material slots `face`/`edge`/`glow`/`grip` are the natural hook; no skin work before then.


---

## Milestone 5: Cloud Saves, Leaderboards & Async PvP (Firebase)

- [ ] **Firebase Auth & Cloud Save Sync:** Anonymous Auth (upgradeable to Google/Apple) syncing versioned `SAVE_SCHEMA_VERSION` snapshots via `storage.utils.ts` into Firestore for cross-device mobile persistence.
- [ ] **Endless Matrix Leaderboards:** Firestore leaderboard recording top Endless Simulation Matrix wave clears and winning squad builds.
- [ ] **Asynchronous PvP (Ghost Squads):** Upload 1–5 Shuriken loadouts + Gambit routines to Firestore; challengers pull opponent snapshots and simulate battles locally in `CombatEngineService`. Blocked on the M4 cross-device determinism check.
- [ ] **Headless Match Verification (Optional Anti-Cheat):** Run pure-TypeScript combat validation in Firebase Cloud Functions if ranked PvP requires server-authoritative verification.
