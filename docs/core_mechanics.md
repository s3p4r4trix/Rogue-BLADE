This document serves as the absolute source of truth for all mathematicalcalculations, stat distributions, and combat mechanics in the game. It isformatted to be easily parsable into TypeScript Interfaces and Data Models.

1\. Global Shuriken Stats
-------------------------

When a Shuriken is fully assembled, its components calculate these final attributes:

### Survival & Defense

*   **maxHp** (Integer): Total health points.
    *   **Formula:** maxHp = hull.maxHp + engine.maxHpBonus
*   **shields** (Integer): Current energy shield points. Regenerates via Shield Generators.
*   **maxShields** (Integer): Maximum capacity of the energy shield.
*   **armorValue** (Integer): Armor rating. Reduces hull damage by a ratio, not a flat amount (Section 5.1, step 5).
    *   **Formula:** armorValue = round((hull.armorValue + engine.armorBonus) \* formDesign.armorMult)
*   **evasionRate** (Float 0.0 - 1.0): Percentage chance to completely dodge an attack.    
*   **stealthValue** (Integer): Reduces enemy detection radius. Higher is better.
    *   **Formula:** stealthValue = engine.stealthValue + reactor.stealthValue (a hot reactor's heat signature gives the drone away)
    

### Mobility

*   **baseWeight** (Integer): Total combined mass of all equipped components. Affects acceleration and kinetic damage.
    *   **Formula:** baseWeight = (hullWeight \* formDesignWeightMult) + engineWeight + energyCellWeight + reactorWeight + sensorWeight + bladeWeight + processorWeight + aiWeight + shieldWeight
*   **topSpeed** (Integer): Maximum pixels/units moved per second.    
*   **acceleration** (Float): How quickly topSpeed is reached. Affected heavily by weight.
    

### Energy & Compute

*   **maxEnergy** (Integer): Maximum energy pool. Provided by the Energy Cell.    
*   **energyRegen** (Integer): Energy recovered per second. Provided by the Reactor.
*   **energyDrain** (Integer): Passive energy consumed per second while flying/attacking.
    *   **Formula:** energyDrain = engine.energyDrain + processor.energyDrain
*   **routineCapacity** (Integer): Total IF/THEN routines available.    
*   **reactionTime** (Float): Milliseconds of delay between a Trigger (IF) happening and the Action (THEN) executing. Lower is better.

### Offensive

*   **baseDamage** (Integer): Raw damage number before multipliers.    
*   **damageType** (Enum): KINETIC, SLASHING, ENERGY, EMP.    
*   **critChance** (Float 0.0 - 1.0): Probability to deal critical damage.    
*   **critMultiplier** (Float): Standard is 1.5x (150%).    

2\. Component Modifiers (How parts affect global stats)
-------------------------------------------------------

### Tuning Constants (machine-checked)

Every value in this table is asserted against the code by `src/app/data/docs-sync.spec.ts`. When you change one of these numbers in code, change it here in the same commit or `npm run check` fails. Prose elsewhere in this document that quotes a number should match this table.

| Key | Value |
|---|---|
| `ARMOR_HALF_VALUE` | 25 |
| `MAX_ARMOR_REDUCTION` | 0.75 |
| `MAX_MOMENTUM_MULTIPLIER` | 3 |
| `MOMENTUM_DIVISOR` | 30000 |
| `SPHERE_DAMAGE_MULT` | 1.2 |
| `TUNGSTEN_MAX_HP` | 700 |
| `TUNGSTEN_ARMOR` | 50 |
| `NEUTRONIUM_MAX_HP` | 1000 |
| `NEUTRONIUM_ARMOR` | 60 |
| `TIER_I_DAMAGE_MULT` | 1 |
| `TIER_II_DAMAGE_MULT` | 1.25 |
| `TIER_III_DAMAGE_MULT` | 1.6 |
| `TIER_IV_DAMAGE_MULT` | 2.9 |
| `ZENITH_DATA_PER_KILL` | 1 |
| `ZENITH_DATA_PER_WAVE` | 2 |
| `REPAIR_SCRAP_PER_HP` | 0.5 |
| `WIPE_SALVAGE_MAX_PARTS` | 3 |
| `DRONE_REBUILD_POLYMER_BAY_2` | 25 |
| `DRONE_REBUILD_POLYMER_BAY_3` | 55 |
| `DRONE_REBUILD_POLYMER_BAY_4` | 105 |
| `DRONE_REBUILD_POLYMER_BAY_5` | 188 |
| `LOOT_VARIANCE` | 0.2 |
| `FABRICATION_CREDITS_PER_ZD` | 8 |
| `FABRICATION_SCRAP_PER_ZD` | 4 |
| `TIER_I_WIN_CREDITS` | 60 |
| `TIER_I_WIN_SCRAP` | 40 |
| `TIER_I_WIN_POLYMER` | 12 |
| `TIER_II_WIN_CREDITS` | 150 |
| `TIER_II_WIN_SCRAP` | 100 |
| `TIER_II_WIN_POLYMER` | 30 |
| `TIER_III_WIN_CREDITS` | 320 |
| `TIER_III_WIN_SCRAP` | 220 |
| `TIER_III_WIN_POLYMER` | 60 |
| `TIER_IV_WIN_CREDITS` | 600 |
| `TIER_IV_WIN_SCRAP` | 600 |
| `TIER_IV_WIN_POLYMER` | 110 |
| `CARRIER_MAX_HP` | 200 |
| `CARRIER_BASE_DAMAGE` | 6 |
| `CARRIER_ARMOR` | 4 |
| `CARRIER_MAX_SPEED` | 100 |
| `STALKER_MAX_HP` | 160 |
| `STALKER_BASE_DAMAGE` | 12 |
| `STALKER_MAX_SPEED` | 250 |
| `STALKER_CLAW_RANGE` | 34 |
| `STALKER_CLAW_COOLDOWN_SECONDS` | 1 |
| `STALKER_LOCK_BREAK_SECONDS` | 8 |
| `CARRIER_MAX_ADDS_ALIVE` | 3 |
| `CARRIER_MAX_ADDS_PER_FIGHT` | 6 |
| `CARRIER_FIRST_LAUNCH_DELAY_SECONDS` | 3 |
| `CARRIER_LAUNCH_COOLDOWN_SECONDS` | 5 |

### A. Anti-Grav Engines

Unlisted `maxHpBonus` and `armorBonus` are `0`.

*   **Drifter (Basic):** speed: +340, acceleration: +620, evasionRate: +0.05, energyDrain: 3, stealthValue: 10, weight: 10
*   **Hauler (Tank):** speed: +280, acceleration: +420, evasionRate: +0.0, energyDrain: 3, stealthValue: 0, weight: 25, maxHpBonus: 60, armorBonus: 6
*   **Screamer (Speed):** speed: +580, acceleration: +920, evasionRate: +0.15, energyDrain: 10, stealthValue: -20, weight: 8
*   **Ghost (Stealth):** speed: +420, acceleration: +660, evasionRate: +0.10, energyDrain: 5, stealthValue: 50, weight: 12

### B. Hull Materials

*   **Scrap-Metal (Tier I):** hp: 80, armorValue: 2, weight: 25
*   **Carbon-Composite (Tier I):** hp: 100, armorValue: 5, weight: 15
*   **Durasteel (Tier II):** hp: 300, armorValue: 25, weight: 60
*   **Tungsten-Weave (Tier III):** hp: 700, armorValue: 50, weight: 200
*   **Neutronium-Cast (Tier III):** hp: 1000, armorValue: 60, weight: 300

**Why Tungsten-Weave is 700 / 50 / 200 (decided 2026-12-14):** after the Tier IV damage rework every Durasteel build won `0%` [0-4%] at Tier IV while Neutronium won about `79%`, a cliff with no hull in between. Measured with `npm run sim` (Tier IV reference build with the candidate hull swapped in through `overrides`, default routines, fresh run, board enemy mix, `100` runs per cell, Wilson 95%): `400 / 32 / 90` won `1%` [0-5%]; `500 / 40 / 120` `8%` [4-15%]; `600 / 45 / 150` `24%` [17-33%]; `700 / 50 / 200` `39%` [30-49%] (offset `0`) and `44%` [35-54%] (offset `1000`); `800 / 55 / 250` `64%` [54-73%] and `63%` [53-72%]. The owner picked `700 / 50 / 200`: a real Tier IV chance for about `40%` of fights while Neutronium stays about `35` points better, whereas `800` would leave Neutronium only about `15` points ahead for a `400` Credit price. **Known trade-off:** every candidate from `400` HP up wins Tier III `99-100%` [95-100%] (the Durasteel Tier III reference wins about `79%`), so Tier III becomes easy as soon as a player owns this hull; a hull alone cannot fix Tier IV and keep Tier III hard. Tungsten-Weave wins only `0-5` of `50` Tier IV Phalanx contracts (Phalanx is the main Tier IV killer), and the build loses about `90%` of its hull per Tier IV fight. **Confirmation with the real part** (`hull-tungsten`, not an override, offset `2000`, `100` runs): Tier IV `37%` [28-47%] (Phalanx `0/50`, EMP Warden `12/25`, Scythe `25/25`), Tier III `100%`; pooled over three seed sets about `40%`. Chassis and engine matter: in a 100-run interrogate sweep (offset `0`, default routines) Tungsten won Disc/Drifter `39%`, Disc/Screamer `74%`, Sphere/Drifter `63%`, Sphere/Screamer `96%`, Shuriken/Drifter `35%`, Shuriken/Screamer `57%`, always below Neutronium on the same pair (`76%`, `98%`, `74%`, `100%`, `73%`, `95%`), so a Screamer or Sphere build gets far more than the `40%` headline from this hull. **Limits:** one build (Energy Blade, Disc), default routines, no Gambit search; the Tier III figures come from the same runs at offset `0` only.

**Why Neutronium is 1000 / 60 (was 1500 / 150):** With ratio armor (Section 5.1), `150` armor sat on the `75%` cap on every chassis, so 1500 HP soaked 6000 effective damage and the hull never died at Tier I-III. At `60` armor (`48` on Shuriken, about `66%` reduction) and `1000` HP it keeps the highest HP and armor of any hull. On `Disc`, `Sphere`, or with the `Hauler` engine its armor reaches the `75` cap, so those armor bonuses add nothing on Neutronium; the cap is the hull's ceiling by design.

**Balance Measurement Setup:** New win and death rates in this document must come from `npm run sim` (`scripts/sim.mjs`, protocol in `docs/development_protocols.md` Section 3): a fresh run (no `runScale` or Overdrive timer growth exists since the Threat Bar, Section 6.0), starter parts in every slot not named, `createDefaultRoutines()` Gambits, `1/30 s` ticks, seeded arena layouts, the contract board's enemy mix and contract length, every fight run to settlement, at least `100` runs per build and tier, and Wilson 95% intervals. The figures below and in Section 6.3 predate the tool: same fresh-run setup and settlement, but only 5-8 runs per enemy type (roughly `±15` points), and these figures predate the Tier IV rework (Tier IV enemy damage `2.0` to `2.9`; `scripts/sim.mjs` now maps Tier IV): treat every Tier IV rate in this paragraph as historical and use Section 6.3 for current Tier IV numbers. Measured that way with Neutronium at 1000 / 60 and Sphere at `1.2x` damage: a plain Neutronium drone (starter blade) loses every Tier III strike once Overdrive ramps up; `Energy Blade + Disc + Voltiac + Antimatter` wins every Tier III strike and (historical, at Tier IV damage `2.0`) about `69%` at Tier IV; `Hammer + Sphere + Neutronium` and `Hammer + Disc + Neutronium` win every Tier III strike and (historical) about `84%` and `88%` at Tier IV, losing about `80%` of their hull there.

### C. Blades & Edges

Every blade has `critMultiplier = 1.5` except the Hammer Profile (`2.0`, so its rare crits pay for the low crit chance). Blades have `0` passive flight drain; `energyDrain` is spent per impact (both full strikes and glancing blows). If `currentEnergy < bladeEnergyCost`, the strike deals `0.5x` (`UNPOWERED_BLADE_DAMAGE_MULT`) unpowered damage and spends `0 EU` so blade hits never trigger a surprise Emergency Reboot.

*   **Sharpened Edge:** damage: 20, type: SLASHING, critChance: 0.05, energyDrain: 0/hit, weight: 5
*   **Hammer Profile:** damage: 40, type: KINETIC, critChance: 0.02, critMultiplier: 2.0, energyDrain: 0/hit, weight: 15
*   **Vibro-Blade:** damage: 50, type: SLASHING, critChance: 0.12, energyDrain: 5/hit, weight: 5
*   **Energy Blade:** damage: 100, type: ENERGY, critChance: 0.15, energyDrain: 15/hit, weight: 12

### D. Form Designs (Chassis Multipliers)

Forms apply a global multiplier to the final stats.

*   **Shuriken:** speedMult: 1.0, weightMult: 0.7, damageMult: 1.1, armorMult: 0.8
*   **Disc:** speedMult: 1.0, weightMult: 1.1, damageMult: 1.0, armorMult: 1.3
*   **Dagger:** speedMult: 1.25, weightMult: 0.7, damageMult: 0.75, armorMult: 0.5, critChanceMult: 2.0, critArmorPenetration: 0.50
*   **Sphere:** speedMult: 0.7, weightMult: 1.5, damageMult: 1.2, armorMult: 1.7, critChanceMult: 0.3
*   **Ion-Edge:** speedMult: 1.1, weightMult: 0.9, damageMult: 0.9, armorMult: 0.9, critChanceMult: 1.2

**Why Sphere is `1.2x` damage (was `2.0x`):** Sphere's weight already pushes Hammer momentum to the `3.0x` cap (Section 4.2), so `2.0x` damage on top made Hammer + Sphere hit for `170-200` and win every Tier IV strike with half its hull left. It also let regular crits one-shot full-health Tier I primaries on Sphere builds with a Hammer or Energy Blade. At `1.3x`, Hammer + Sphere + Neutronium still led Tier IV (about `95%` win vs `80%` for Hammer + Disc + Neutronium). At `1.2x` no regular crit one-shots a Tier I primary, Sphere keeps the highest non-critical hit of any chassis (`122` vs Shuriken's `114` on a Guardian), and Hammer + Sphere + Neutronium matches Hammer + Disc + Neutronium at Tier IV (about `84%` vs `88%`, inside the measurement noise). On Neutronium both chassis reach the `75%` armor cap and the `3.0x` momentum cap, so the trade is Sphere's bigger hits against its `0.7x` speed. Sphere is a kinetic chassis: with the Energy Blade it gains no momentum and loses every Tier IV strike, so Energy builds belong on Disc.

### D2. Form Specialties (design only, not built)

> **Status:** designed in M2.5 step 3 (2026-12-14). Nothing here is in code; M2.9 step 0 builds it. Each bullet is tagged **Owner** (chosen by Timmy), **Proposal** (my recommended option on a decision card, awaiting the answer) or **Open** (not decided). **Every number is a *placeholder***: none is measured, none is tuned, and each is fixed by the sim before it ships (D2.8). Visuals (telegraph, colour, duration) are M2.5 step 4 and are only named here as hooks.

#### D2.1 Common rules (Owner unless marked)
*   **One specialty per form, unlocked by one Gambit action (Owner).** The form is ordinary without the action. The action is `requiredFormId`-locked to its form (like `act_piercing_dash`): on another chassis the rule is skipped. It costs a Gambit slot, energy and a cooldown, so the specialty is paid for twice (Workshop form choice plus Rogue OS slot).
*   **Specialty margin (Owner, 2026-12-15: `+25` points):** `SPECIALTY_TARGET_MARGIN = 25` is the win-rate gap, in points, between the specialty form with its Gambit and the average of the other forms on equal hardware, on a contract whose primary enemy is the prey. Without the Gambit the form must sit within `5` points of the average (Wilson intervals overlap). **Measurement limit:** at `100` runs per cell a single cell carries about `±9` points and a difference of two cells about `±13`, so a `+15` margin is not resolvable at `100` runs (needs `200+`), and a prey contract whose baseline already wins `>90%` or loses `<10%` cannot show any margin. Measure only on prey contracts whose average-form win rate is `30-70%`, which means Tier II-III and mostly the Phalanx (Tier III) and Warden contracts.
*   **Margin is one knob per specialty.** Each form has one effect constant (`BACKSTAB_DAMAGE_MULT`, `BLADESTORM_LINK_DAMAGE_MULT`, `PROJECTOR_DOWN_SECONDS`, `BRACE_STUN_IMMUNITY_SECONDS`) that the sim turns to hit the margin. No other number is tuned per form.
*   **No new math beyond this section.** Every effect resolves through the Section 5.1 pipeline; no new formula is added elsewhere.

#### D2.2 Summary

| Form | Specialty | Unlock (new = *) | Prey | Why it is not a reskin | Honest risk |
|---|---|---|---|---|---|
| Dagger | Backstab | `act_flank_maneuver` (exists, `15 EU`) | Guardian | Crit from behind that a frontal arc cannot block | Duplicates `act_piercing_dash` unless facing matters |
| Shuriken | Bladestorm | `act_bladestorm`* | Scythe packs, Carrier adds | Chains `4` targets at lower damage, no crit, no armor ignore | No contract fields more than `2` Scythes today |
| Disc | Shield Breaker | `act_shield_strip`* | Phalanx projector | Zeroes shields, no damage absorbed | Energy Blade already does `2.0x` to shields |
| Sphere | Stun Anchor | `act_brace`* | EMP Warden | Protects and cures allies, not only itself | Shield Flare already blocks stun alone |
| Ion-Edge | Plasma Edge | `act_ignite_plasma`*, `act_plasma_powerdown`* | none (trade-off) | Armor and shield bypass on every hit, energy-gated | Energy cost must really bind |

#### D2.3 Dagger: Backstab (prey: Guardian)
*   **Rule (Owner, 2026-12-15: crit + `1.5x` + frontal arc cannot block it):** the first full strike (`STRIKING`, not a glancing blow) within `BACKSTAB_WINDOW_SECONDS = 2.0` of a committed `act_flank_maneuver` activation, while `dot(toAttacker, targetForward) < 0` (the `trig_flank_exposed` test), is a Backstab. Flank Maneuver lasts `1.5s`, so the window runs `0.5s` past the commit end. A Backstab hit: `critChance = 1.0` for that hit, existing Dagger `critArmorPenetration = 0.50` applies, and damage is multiplied by `BACKSTAB_DAMAGE_MULT = 1.5` on top of `critMultiplier`. It is consumed on the first hit or window end. The Flank Maneuver cooldown (`3.5s`) is the only rate limit.
*   **Why this much (Owner choice):** a guaranteed crit alone is `act_piercing_dash` again (Dagger already has `+100%` crit and `100%` armor ignore there) and is worth only about `+10%` damage over the Dagger's `2x` crit chance. The extra `1.5x` and the facing requirement are what make it a different decision: Piercing Dash is a straight charge that works anywhere, Backstab pays only where the target faces away. Expected hit: about `2.1x` a normal hit (`1.5 crit x 1.5 backstab`, minus the normal crit share), on a form with `0.75x` damage, so about `1.6x` a Shuriken hit. Unmeasured.
*   **Prey link (Owner choice, dependent):** Backstab has a prey only if facing matters. It needs two M2.9 changes: the enemy turn-rate model (step 2; Flank Maneuver and `trig_flank_exposed` are dead today because enemies set `rotation = atan2(toTarget)` every tick) and the Guardian frontal shield arc (step 5, replacing its all-round `50` shield). With both, a Backstab lands where the arc does not reach. Without them Backstab is a damage bonus with no prey; do not build it before them.
*   **Trigger pairing:** `trig_flank_exposed` (Terahertz Array, `4` weight, `350` range) into `act_flank_maneuver`. Without the Terahertz the Gambit still runs on `trig_target_acquired` but wastes `15 EU` when the target already faces the drone; the sensor is the real cost, which is the intended slot-plus-hardware price.
*   **Visual hook (step 4):** a rear-hit mark and a crit flash distinct from a normal crit; needle trail (Section 8.19).
*   **Not a trap for other forms:** Flank Maneuver and `trig_flank_exposed` stay usable by every form (no `requiredFormId`); only the Backstab bonus is Dagger-only. A Shuriken can still flank, it just does not get the bonus.

#### D2.4 Shuriken: Bladestorm (prey: Scythe packs and Carrier adds)
*   **Action `act_bladestorm` (Proposal):** `Execute: Bladestorm`, Shuriken only (`requiredFormId = form-shuriken`), `30 EU`, duration `2.0s`, cooldown `6.0s`. Pursues the nearest hostile at `1.40x` maxSpeed with no post-hit deflection, then **chains**: after each connected link it retargets to the nearest hostile not yet hit this cast within `BLADESTORM_CHAIN_RANGE = 180u`, up to `BLADESTORM_MAX_LINKS = 4` links, ending when no hostile is in range or the duration expires. Each link is a full strike at `BLADESTORM_LINK_DAMAGE_MULT = 0.8x` damage with the per-link `bladeEnergyCost` charged normally; links bypass `STRIKE_COOLDOWN` between each other. No crit bonus and no armor ignore.
*   **Why it is not a Piercing Dash reskin (Proposal):**

    | | `act_piercing_dash` | `act_bladestorm` |
    |---|---|---|
    | Chassis | Dagger only | Shuriken only |
    | Targets per cast | `1` | up to `4` |
    | Crit / armor | `+100%` crit, `100%` armor ignore | none |
    | Per-target damage | `1.0x` plus crit | `0.8x` |
    | Good against | one armored target | `3+` soft targets |
    | Vs one heavy target | strong | weak (a trap by design) |

    Total on `3` linked targets is `2.4` hit-equivalents in `<= 2.0s`; on one Guardian it is a single `0.8x` hit and loses to plain Hit & Run. The two never compete for the same job, and Bladestorm is deliberately bad against armor so it does not become the generic answer (Dagger keeps the anti-armor role).
*   **Chain, not area, because Scythes kite (Proposal):** Scythes hold `[210, 300]u` and strafe independently, so a fixed radius around the drone rarely holds three. Chaining to the next one within `180u` follows them.
*   **Needs a swarm to exist (Owner, 2026-12-15: packs of 3 at Tier II+):** no contract fields more than `2` Scythes at once today (`WaveManagerService.buildWavePlan`: Tier II `[primary, SCYTHE]`, Tier III wave 2 `[primary, GUARDIAN, SCYTHE]`). Scythe-primary contracts at Tier II and above field `3` Scythes per wave (Tier I unchanged) and Carrier adds (Section 6.10.1, cap `3` alive) count as a swarm. This is a wave-plan change; the Section 6.9 sim retunes it. Without a swarm Bladestorm has no prey.
*   **Trigger pairing (Proposal):** a new trigger `trig_enemy_swarm`: `true` if `>= 3` hostiles are within `260u` of the locked target; `reqSensor` Proximity Array (starter, no extra hardware). The swarm change is approved.
*   **Visual hook (step 4):** spinning star trail between links.

#### D2.5 Disc: Shield Breaker (prey: Phalanx projector)
*   **Action `act_shield_strip` (Proposal):** `Execute: Shield Strip`, Disc only, `25 EU`, duration `1.5s`, cooldown `5.0s`. Steers at `1.30x` maxSpeed to the nearest hostile with `shields > 0` (or a live Phalanx projector) and flags the next full strike a **rim sweep**: on connect the target's `shields` go to `0` **without absorbing damage** (the strike's full gross damage goes to hull through Section 5.1 step 5), and every hostile within `SHIELD_STRIP_RADIUS = 70u` of the impact also loses its shields. Swept hostiles take no damage. If the target is a Phalanx projector, its projected shield collapses and cannot regenerate for `PROJECTOR_DOWN_SECONDS = 5.0` (*the margin knob*).
*   **Phalanx projector contract (Owner: built in M2.9 step 5; shape here is Proposal):** one projector per Phalanx, one shield pool covering living allies within a radius, absorbing damage for them before their own shields. This section assumes only that the pool is breakable and regenerates. Its size must make chewing through it without the strip clearly worse (Owner, 2026-12-15: strip works on every shield and the pool is at least `3x` a Guardian shield). If the pool is small, Shield Strip is a worse Energy Blade.
*   **No overlap with Shield Flare (Proposal):** Flare is a self-immunity window; Strip is an offensive zeroing. **Overlap with Energy Blade is real:** the Energy Blade already deals `2.0x` to shields and Disc is its reference chassis. Strip's edge is speed and bypass of a large pool, not a bigger multiplier. It also works on Guardian and Warden shields, so Disc becomes a general anti-shield form, not a Phalanx specialist, unless the projector pool is the only shield large enough to matter. **Owner accepted this (2026-12-15): Disc is a broad anti-shield form, Phalanx stays its best prey through the large pool.** Flagged for the sim: if Strip wins more Warden and Guardian contracts than Phalanx ones, the prey is wrong, not the number.
*   **Trigger pairing:** `trig_enemy_shielded` (EM Scanner; extended to read true on a Phalanx with a live projector) into `act_shield_strip`.
*   **Visual hook (step 4):** a rim arc flash and a shield-shatter ring; the projector shield visible on the Phalanx so the break reads.

#### D2.6 Sphere: Stun Anchor (prey: EMP Warden)
*   **Action `act_brace` (Proposal):** `Execute: Brace`, Sphere only, `30 EU`, duration `2.0s`, cooldown `8.0s`. On commit, instantly: (1) the Sphere and every allied drone within `BRACE_RADIUS = 160u` (above the Warden `aoeRadius = 150`) gain stun immunity for `BRACE_STUN_IMMUNITY_SECONDS = 2.0` (*the margin knob*), the same flag as `empGroundingTimer`; (2) allied drones in radius that are `STUNNED` recover at once and gain the same immunity; (3) hostiles within `BRACE_SLAM_RADIUS = 90u` take one KINETIC hit of `baseDamage x BRACE_SLAM_DAMAGE_MULT (1.0)` through Section 5.1 (no momentum, no crit). Brace does **not** stop shield collapse and does not block damage.
*   **Honest overlap with Shield Flare (Owner, 2026-12-15: squad specialty, tested in a squad):** for a solo Sphere, `act_shield_flare` (`40 EU`, `6.0s` cooldown) also blocks stun and also all damage including the Arc Lash for `1.5s`; Brace is cheaper, longer and slams but weaker. The specialty only shows in a squad: Flare is self-only, Brace covers and cures allies. **The sim target for the Sphere therefore has to be a `3`-drone squad with one Sphere against Warden contracts, not a solo.** A solo measurement will show no specialty.
*   **Late-trigger risk:** a Sphere is heavy (`1.5x` weight) and its reaction time scales with weight (Section 5.2), so Brace on `trig_enemy_charging` (`0.5s` window) may land after the pulse. The stun-cure in (2) is the fallback and is what a second Sphere or a Radar-equipped squad uses (`trig_ally_stunned`, a new trigger: any ally `STUNNED`, `reqSensor` Radar Array like `trig_ally_critical`). A `STUNNED` drone cannot trigger its own Brace (Gambits are suspended, Section 4.4).
*   **Trigger pairing:** `trig_enemy_charging` (EM Scanner) as primary, `trig_ally_stunned` as reactive.
*   **Visual hook (step 4):** a ground-slam ring at `BRACE_SLAM_RADIUS` and a dashed guard field at `BRACE_RADIUS` (Section 8.19), sphere pins to the floor.

#### D2.7 Ion-Edge: Plasma Edge (no prey, energy trade-off) (Owner concept; mechanism Proposal)
*   **State (Proposal):** `plasmaLit` boolean, default `false`. Two new actions: `act_ignite_plasma` (`Execute: Ignite Plasma`, `PLASMA_IGNITION_ENERGY = 25 EU` once, no steering override, cooldown `1.0s`) and `act_plasma_powerdown` (`Execute: Power Down`, `0 EU`, cooldown `1.0s`). Ion-Edge only.
*   **Lit effect (Proposal):** while `plasmaLit`, every full strike and glancing blow (a) skips the target's **personal** shield (damage goes straight to hull; the strike does not strip the shield), (b) uses `effectivenessMatrix = 1.0` against every armor type, and (c) sets `armorPenetration = PLASMA_ARMOR_PEN = 0.75` on every hit (not only crits). A **projected** shield (Phalanx projector, D2.5) still absorbs, so Ion-Edge does not erase the Disc specialty. Why not a damage multiplier: the plasma identity is bypass, and a bigger number would stack with the Hammer's momentum.
*   **Energy (Owner, 2026-12-15: `30 EU/s`, adjusted by the sim):** while lit, `PLASMA_LIT_DRAIN = 30 EU/s` on top of `energyDrain` and per-hit `bladeEnergyCost`; energy regeneration continues. Auto power-down at `energy <= PLASMA_AUTO_OFF_ENERGY = 20` (so it never causes an Emergency Reboot, Section 4.3) and after `PLASMA_IDLE_AUTO_OFF_SECONDS = 1.5` with no locked target. Relight only when `energy >= PLASMA_RELIGHT_FRACTION (0.40) x maxEnergy`, so a drone cannot flicker on and off each tick. Sustained lit time from a full cell, `lit seconds = (maxEnergy - 20) / (30 + engineDrain - energyRegen)`:

    | Build | Lit seconds (one ignite) | Of a `120s` contract |
    |---|---|---|
    | Dynamo `100`, Atomic `4`, Drifter `3` | about `2.8s` | `2%` |
    | Voltiac `300`, Fusion `9`, Drifter `3` | about `11.7s` | `10%` |
    | Voltiac `300`, Antimatter `18`, Drifter `3` | about `18.7s` | `16%` |

    The best reactor/cell pair is a real constraint, not a rounding one: at a drain of `12` the Antimatter build would stay lit `~50s`. `30` is the smallest round number that keeps the best kit under about a fifth of a Tier III contract. Unmeasured; the sim sets it.
*   **Fallback edge (Owner constraint; default ignition Owner, 2026-12-15):** unlit, the Ion-Edge strikes as its equipped blade with the existing form multipliers (`speedMult 1.1`, `damageMult 0.9`, `critChanceMult 1.2`) and nothing else. This is a plain, slightly fast, slightly weak chassis, usable with zero Gambits and with no per-tick cost. **Honest:** that makes an unprogrammed Ion-Edge the weakest form on damage (`0.9x`). Owner choice for the "default routines must not leave it dark" constraint: `createDefaultRoutines()` for an Ion-Edge swaps `Target Acquired -> Hit & Run` for `Target Acquired -> Ignite Plasma` (the measured finding that Hit & Run is not better than nothing supports this). A zero-Gambit drone stays unlit and plain.
*   **Gambit decision (Proposal):** ignite on `trig_enemy_shielded` or `trig_enemy_charging` (burn plasma only on a target it helps against), power down on `trig_self_hull_critical` to keep energy for Shield Flare. A new trigger `trig_self_energy_low` (`energy / maxEnergy <= 0.30`, no sensor) lets a Gambit power down before the auto threshold. All of these are optional; the auto rules keep an unprogrammed lit edge safe.
*   **Differences from Dagger (Owner constraint 2):** Dagger bypasses `50%` armor on crits only, costs nothing, and needs a flank. Ion-Edge bypasses `75%` armor and personal shields on every hit, costs `30 EU/s`, and needs no facing. Neither dominates: Dagger is cheap burst, Ion-Edge is metered sustain.
*   **Dominance guard (Owner constraint 1):** the likely dominant build is Ion-Edge + Energy Blade + Voltiac + Antimatter. Energy Blade already pays `15 EU` per hit on top of the drain, which is why per-hit cost is not waived while lit. If the sim shows this build winning `>50%` of a tier's contracts, raise `PLASMA_LIT_DRAIN` first, then lower `PLASMA_ARMOR_PEN`.
*   **Monolith (Section 6.10.4):** its Zenith core shield is a personal shield, so lit Ion-Edge is a real answer; confirm the Monolith's phase shield is not projected before assuming it.
*   **Visual hook (step 4):** an unlit hilt, an igniting plasma blade whose glow strength is the energy state; the Section 8 ring is the Ion-Edge Refinement item (roadmap M2.8 step 6).

#### D2.8 Measurable target and sim protocol
1.  **Per-specialty test (Proposal):** on the tier's prey contract (Dagger: Guardian, Tier II-III; Shuriken: Scythe pack, Tier II-III; Disc: Phalanx, Tier III; Sphere: Warden, Tier II-III, `3`-drone squad; Ion-Edge: no prey, see item 3), `4` conditions, same hardware, same seeds: specialty form with its Gambit, specialty form without it, each other form with a generic best answer. Pass: specialty-with-Gambit beats the other-form average by `SPECIALTY_TARGET_MARGIN` with the Wilson lower bounds of the two cells apart, and specialty-without-Gambit is within `5` points of the average. `100+` runs per cell, `200+` if the margin is `15`, fresh run, enemy mix from the contract generator, every fight run to settlement.
2.  **Breadth (Owner):** no single form-and-Gambit pair wins more than half of a tier's mixed contracts, measured with the existing sim (`npm run sim`, Wilson 95%).
3.  **Ion-Edge has no prey; its gate is the dominance guard** above plus: the unlit fallback wins within `5` points of the average chassis on equal hardware, and lit Ion-Edge does not exceed `50%` of mixed contracts.
4.  **Contract mix (Owner, "Every Form Stays Useful"):** the generator offers each enemy type often enough per tier that no specialty is dead weight, and the board shows the mix. Tier I is exempt from specialty gates (starter kit near-certain win).

#### D2.9 Why this does not trap the other forms
Every form keeps winning mixed contracts on hardware alone (the roadmap Breadth rule, D2.8 item 2). A specialty is one slot, one action and one cooldown on one enemy type per contract wave, and contracts mix `2-3` enemy types at Tier II-IV (Section 6.4), so a specialty form meets its prey in only part of a contract. The risk the sim must check is the opposite one: a **dominant** specialty (Ion-Edge, Disc if Strip wins every shield fight). Dagger and Shuriken specialties are intentionally narrow and may measure as small gains.

#### D2.10 Tuning constants (all *placeholder*)
`SPECIALTY_TARGET_MARGIN`, `BACKSTAB_WINDOW_SECONDS`, `BACKSTAB_DAMAGE_MULT`, `BLADESTORM_CHAIN_RANGE`, `BLADESTORM_MAX_LINKS`, `BLADESTORM_LINK_DAMAGE_MULT`, `SHIELD_STRIP_RADIUS`, `PROJECTOR_DOWN_SECONDS`, `BRACE_RADIUS`, `BRACE_SLAM_RADIUS`, `BRACE_SLAM_DAMAGE_MULT`, `BRACE_STUN_IMMUNITY_SECONDS`, `PLASMA_IGNITION_ENERGY`, `PLASMA_LIT_DRAIN`, `PLASMA_ARMOR_PEN`, `PLASMA_AUTO_OFF_ENERGY`, `PLASMA_IDLE_AUTO_OFF_SECONDS`, `PLASMA_RELIGHT_FRACTION`, plus action energy, duration and cooldown. Add to the machine-checked constants table when built; none is set by this section.

#### D2.11 What this section does not decide
Telegraphs, colours and durations (designed in Section 8.19); the Phalanx projector's size and regeneration (M2.9 step 5); the Guardian frontal arc and enemy turn rate (M2.9 steps 2 and 5); the swarm change to the wave plan (approved, Owner); the performance cost of chained and area effects (M2.5 step 5).

### E. Processors & AI

Processors draw passive power (`energyDrain`, EU/s), added to the engine drain.

*   **Abacus Chip:** slots: 2, reactionTime: 0.5s, processorSpeed: 5, energyDrain: 0, weight: 1
*   **Cortex CPU:** slots: 3, reactionTime: 0.2s, processorSpeed: 15, energyDrain: 0, weight: 1
*   **Omni-Node Core:** slots: 5, reactionTime: 0.05s, processorSpeed: 40, energyDrain: 3, weight: 2

### F. Energy Systems

*   **Energy Cells (Capacity):**
    *   Scrap Dynamo: maxEnergy: 100, weight: 15
    *   Voltiac Cell: maxEnergy: 300, weight: 10
*   **Reactors (Regeneration):** `stealthValue` is the reactor's heat signature.
    *   Atomic Reactor: energyRegen: 4, stealthValue: -10, weight: 5
    *   Fusion Reactor: energyRegen: 9, stealthValue: 0, weight: 5
    *   Antimatter Reactor: energyRegen: 18, stealthValue: -25, weight: 15

### F2. Sensors

*   **Proximity Array:** range: 300, weight: 1
*   **EM Scanner:** range: 450, unlocks Enemy Shielded and Enemy Charging, weight: 1
*   **Thermal/Lidar Matrix:** range: 500, unlocks Incoming Fire and Enemy Vulnerable, weight: 3
*   **Terahertz Array:** range: 350, LOS bypass, unlocks Flank Exposed, weight: 4
*   **Radar Array:** range: 800, unlocks Ally Critical, weight: 5

### G. Shield Generators

*   **Scrap-Capacitor:** shieldCapacity: 50, regenRate: 2, energyCostPerRegen: 5, weight: 10

### H. Semi-AI (The Brain - OPTIONAL)

Every Shuriken is assigned a `SquadRole`: `SOLO`, `MASTER`, or `SLAVE`. These enum names are the internal terms used throughout this document; the player-facing UI labels them `Solo`, `Leader`, and `Follower` (Swarm Leader / Follower drones). The rename is presentation only and changes no mechanics. Only a Shuriken with an equipped Semi-AI can be designated as `MASTER`; a `MASTER` can link up to `4` `SLAVE` drones (all other unlocked bays). All unlocked Drone Bays auto-deploy together in Milestone 2.

*   **Scrap-Code "Feral":** `reactionTimeMult: 0.85`, `iffAccuracy: 70`, `weight: 1`
*   **Aegis "Guardian":** `reactionTimeMult: 0.90`, `iffAccuracy: 95`, `weight: 1`
*   **Processor Synergy:** Equipping a Semi-AI on a `MASTER` multiplies its internal Processor `effectiveReactionTime` by `semiAI.reactionTimeMult`.
*   **Slave Latency Reduction:** Active linked `SLAVE` drones receive `slaveLatencyMult = 0.85` (`15%` latency reduction) on `effectiveReactionTime` while their `MASTER` is active (alive and not `WITHDRAWN`).
*   **IFF Accuracy & `0.5s` Glitch Fallback:** Friendly fire is disabled. Whenever a `SLAVE` executes a Master-relayed command (`act_focus_master_target`), it rolls `u = random(0, 100)`:
    *   If `u <= master.semiAI.iffAccuracy`: the `SLAVE` locks onto the `MASTER`'s active `targetId`.
    *   If `u > master.semiAI.iffAccuracy`: the `SLAVE` enters `iffGlitchTimer = 0.5s` (`IFF_GLITCH_DURATION = 0.5`), holding current velocity to hesitate on target lock before falling back to the nearest valid enemy.
*   **Operational Risk (`5.0s` Chaos Mode):** Triggered **only** when a `MASTER` is **destroyed** (`hp <= 0`). Linked `SLAVE` drones enter `chaosTimer = 5.0s` (`CHAOS_MODE_DURATION = 5.0`): erratic movement, Base AI attacks only, and both Gambits and Master buffs suspended. After `5.0s`, surviving Slaves revert to `SOLO` base stats. If a `MASTER` instead extracts via `WITHDRAWN`, linked Slaves cleanly revert to `SOLO` base stats without triggering Chaos Mode.


### I. Build Identity (Starter Kit vs. Upgrades)

Part B *dominates* part A when, on the same build, B is at least as good as A on every stat the Workshop compares (Section 1 plus acceleration and crit multiplier) and strictly better on one, and B also keeps every trait A has (damage type, unlocked triggers and actions, LOS bypass, armor class, chassis armor penetration).

**Rule 1 (starter kit is the floor):** Each starter part (`STARTER_UNLOCKED_COMPONENT_IDS`) is the worst choice in its slot. It has no unique advantage: on every stat some upgrade matches or beats it, and every trait it has is also on some upgrade. Any upgrade is a step forward.

**Rule 2 (upgrades are side-grades to each other):** No upgrade is dominated by any other part. Each one improves a build in its own way, so picking between them is a build decision, not a tier list.

`part-balance.spec.ts` enforces both rules against the live catalog.

| Slot | Starter (floor) | Upgrade | Specific way it improves a build |
| :--- | :--- | :--- | :--- |
| Engine | Drifter | Hauler | Only engine that adds hull (+60 HP, +6 armor); heaviest for Kinetic momentum |
| | | Screamer | Highest speed, acceleration, evasion |
| | | Ghost | Highest stealth |
| Hull | Scrap-Metal | Carbon-Composite | Lightest hull |
| | | Durasteel | Tier II HP and armor at moderate weight |
| | | Tungsten-Weave | Between Durasteel and Neutronium: Tier IV entry hull |
| | | Neutronium-Cast | Maximum HP and armor |
| Energy Cell | Scrap Dynamo | Voltiac Cell | 3x energy pool, lighter |
| Reactor | Atomic | Fusion | No heat signature (stealth builds), light |
| | | Antimatter | Highest regen |
| Sensor | Proximity Array | EM / Thermal / Terahertz / Radar | Unique Gambit triggers, plus range or LOS bypass |
| Blade | Sharpened Edge | Hammer Profile | Kinetic momentum scaling, free hits |
| | | Vibro-Blade | High Slashing damage and crit, lightest |
| | | Energy Blade | Energy damage (2.0x vs shields) |
| Form | Shuriken | Disc / Dagger / Sphere / Ion-Edge | Distinct multiplier profiles; Disc is the armored all-rounder (1.3x armor) |
| Processor | Abacus Chip | Cortex CPU | 3 slots with no power draw |
| | | Omni-Node Core | 5 slots, fastest reaction, draws 3 EU/s |

3\. Deployment Constraints
--------------------------

*   **Mandatory Hardware:** All slots (Engine, Hull, Sensor, Blade, Processor, Energy Cell, Form Design) MUST be filled for deployment.    
*   **Mass Controllability:** All components contribute to the total baseWeight.    
*   **Optional Slot:** semiAI is the only slot that may remain empty. Units without an AI function as autonomous "Dumb-Drones" with base stats.

4\. Combat Mechanics & Math Formulas
------------------------------------

### 4.1 Acceleration, FPV Thrust-Vectoring & Velocity Caps

**Logic:** Actual velocity in combat is not instantaneous. Mass scales acceleration downward through `weightFactor`, so heavy builds accelerate and carve more slowly than lightweight hulls. Player drones use FPV thrust-vectoring to brake and snap across turns aggressively while preserving weighty kinetic drift on heavy hulls (`Sphere`/`Neutronium`).

*   **Weight Factor:** `weightFactor = max(0, 1 - (baseWeight / 1000))`
*   **Constraint:** `baseWeight <= 999` (strictly `< 1000`) for valid deployment. Acceleration reaches `0` at `1000` mass.
*   **FPV Braking / Turn-Snap Multiplier (`PLAYER` only):** Given current velocity $\mathbf{v}$ (with $\|\mathbf{v}\| > 0.01$) and required velocity change $\Delta\mathbf{v} = \mathbf{v}_{\text{steered}} - \mathbf{v}$:
    *   $\text{alignment} = \hat{\mathbf{v}} \cdot \widehat{\Delta\mathbf{v}} \in [-1, 1]$ (`+1` pure forward thrust, `0` perpendicular cut-across, `-1` direct braking/reversal).
    *   $\text{turnSnapBlend} = \text{clamp}(1 - \max(0, \text{alignment}), 0, 1)$.
    *   $\text{turnSnapMult} = 1 + (\text{TURN\_SNAP\_ACCEL\_MULT} - 1) \times \text{turnSnapBlend} \times \text{weightFactor}$, where `TURN_SNAP_ACCEL_MULT = 2.2`.
    *   Enemies and stationary entities (`||v|| <= 0.01`) use `turnSnapMult = 1.0`.
*   **Effective Acceleration:** `effectiveAcceleration = acceleration * weightFactor * turnSnapMult`
*   **Velocity Integration:** $\mathbf{v}_{\text{next}} = \mathbf{v} + \widehat{\Delta\mathbf{v}} \times \min(\|\Delta\mathbf{v}\|, \text{effectiveAcceleration} \times \Delta t)$
*   **Velocity Speed Cap (`resolveEntitySpeedCap`):** Shared by `SteeringService` and `MovementPhysicsService` so active Gambit speed boosts are never clamped back to `1.0x`:
    *   If `state === 'FLEEING'`: `speedCap = maxSpeed * FLEE_SPEED_MULT` (`1.20x`).
    *   Else if `activeGambit` has `remainingDuration > 0`: `speedCap = maxSpeed * max(1.0, GAMBIT_ACTIONS[activeGambit.actionId].speedMult)` (`1.50x` Piercing Dash, `1.25x` Hit & Run, `1.35x` Kinetic Ram, `1.15x` Flank / Evasive Orbit / Intercept / Focus Fire, `1.10x` Take Cover).
    *   Otherwise: `speedCap = maxSpeed`.
    *   While an enemy has an active hit-recoil window (`recoilTimer > 0`, `ENEMY_HIT_RECOIL_DURATION = 0.18s`), `MovementPhysicsService` allows temporary overspeed up to `max(speedCap, ||v||)` so weight-scaled knockback impulses visibly displace moving/kiting targets as inertia decelerates them.
    *   Final velocity is limited to the effective speed cap: $\mathbf{v}_{\text{clamped}} = \text{limit}(\mathbf{v}_{\text{next}}, \text{effectiveSpeedCap})$.

### 4.2 Kinetic Damage Scaling (Momentum)

Blunt/Kinetic weapons deal more damage the heavier and faster the Shuriken is.

**Logic:** Calculate force: Rewards heavy objects that manage to build up speed.
*   **Example:** A shuriken with currentSpeed of 300 and baseWeight of 100 will have a momentumMultiplier of 2.0. A starter-weight Hammer drone (baseWeight ~65) striking at 340 has a momentumMultiplier of ~1.74.
*   **Formula:** momentumMultiplier = min(MAX_MOMENTUM_MULTIPLIER, 1.0 + ((currentSpeed \* baseWeight) / MOMENTUM_DIVISOR)), with `MAX_MOMENTUM_MULTIPLIER = 3.0` and `MOMENTUM_DIVISOR = 30000`.
*   **Balance Rationale:** The earlier divisor of `10000` and cap of `5.0` gave `3-4x` at normal flight speed, so Hammer hits of `200-260` one-shot Tier I hostiles and dealt `72-97%` of squad damage in measured strikes. The new values keep Hammer the best blade against heavy armor (free hits, `1.5x` vs `HEAVY_ARMOR`) without non-critical one-shots of full-health Tier I primaries. Regular critical hits never one-shot a full-health Tier I primary on any chassis since Sphere dropped to `1.2x` damage (Section 2.D); at `2.0x`, Sphere crits with a Hammer (`0.6%` crit chance) or Energy Blade (`4.5%`) did. Piercing Dash runs only on the Dagger chassis (Section 7.2), because on Sphere + Hammer its guaranteed `2.0x` crit and full armor ignore one-shot full-health Tier I primaries (64 blade, chassis, hull, and engine combinations; 0 with the Dagger gate).
*   **Formula:** finalKineticDamage = baseDamage \* momentumMultiplier
*   **Note:** Tangential fly-bys (see Section 8.6) help drones retain their `momentumMultiplier` between strikes by preserving velocity directionality rather than reversing it.

### 4.3 Energy Exhaustion (Emergency Reboot)

To prevent the "Death Spiral" of doing zero damage and moving slowly until death: If currentEnergy drops to 0, the drone initiates an Emergency Reboot.

*   **Phase 1 (Shutdown):** The drone shuts down completely for 3 seconds (topSpeed = 0, evasionRate = 0 against all incoming strikes, glancing blows, and projectiles).
*   **Phase 2 (Vulnerability):** During Shutdown, the drone takes +50% incoming damage (`1.5x` gross multiplier).
*   **Phase 3 (Restoration):** After 3 seconds, energy instantly restores to 30% of maximum.
*   **Phase 4 (Post-Reboot Surge):** Energy systems recharge at 150% efficiency for 3 seconds *following* the instant restoration.

### 4.4 STUNNED Status Effect

Triggered by specialized AoE attacks (e.g., EMP Pulse) when a drone has no active shields.
*   **Behavior**: The drone enters a state of total paralysis.
*   **Duration**: 1.5 seconds.
*   **Mechanics**:
    *   Velocity is immediately set to 0.
    *   AI routine evaluation (Gambits) is suspended.
    *   Default state machine behavior is disabled.
*   **Recovery**: After the duration, the drone reverts to its `PATROLLING` routine.
*   **Immunity**: Upon recovery, the drone gains **EMP Grounding** for 3.0 seconds, rendering it immune to further `STUNNED` effects.
    

5\. Damage Types vs. Armor Types (Effectiveness Matrix)
-------------------------------------------------------

When a Shuriken attacks an enemy, the damageType is checked against the enemy's armorType. The resulting damage is multiplied by the effectiveness factor.

| Damage Type | vs UNARMORED (Flesh/Light) | vs HEAVY ARMOR (Mechs) | vs ENERGY SHIELD |
|-------------|----------------------------|------------------------|------------------|
| SLASHING (Razor) | 1.5x (150%) | 0.6x (60%) | 0.8x (80%) |
| KINETIC (Blunt) | 1.0x (100%) | 1.5x (150%) | 0.5x (50%) |
| ENERGY (Plasma) | 1.0x (100%) | 1.0x (100%) | 2.0x (200%) |
| EMP (Utility) | 0.0x (Stun only) | 0.0x (Stun only) | Shield Collapse (100%) |

### 5.1 Unified Incoming Damage Calculation

All incoming attacks (strikes, glancing blows, and projectiles) resolve through one pipeline:

1.  **Immunity Check (Shield Flare):** If `damageImmunityTimer > 0`, negate all damage and EMP stun effects (`netDamage = 0`).
2.  **Evasion Check:** Compute `effectiveEvasion = (state === 'REBOOTING') ? 0 : min(0.75, evasionRate + evasionBonus)`. If `Math.random() <= effectiveEvasion`, the attack misses (`netDamage = 0`).
3.  **Reboot Vulnerability:** If `state === 'REBOOTING'`, multiply `grossDamage` by `1.5`.
4.  **Shield Absorption & Overflow:** If `shields > 0`, compute `shieldDamage = round(grossDamage * effectivenessMatrix[damageType]['ENERGY_SHIELD'])` (`armorValue` does NOT mitigate shield damage). Deduct from `shields`:
    *   If `shieldDamage <= shields`: `shields -= shieldDamage`, hull takes `0` damage.
    *   If `shieldDamage > shields`: `shields = 0`, and the unabsorbed fraction `remainingGross = grossDamage * ((shieldDamage - previousShields) / shieldDamage)` passes into hull damage.
5.  **Hull Damage & Armor Ratio:** If hull takes remaining damage:
    *   `effectiveArmor = armorValue * (1 - armorPenetration)`
    *   `armorReduction = min(MAX_ARMOR_REDUCTION, effectiveArmor / (effectiveArmor + ARMOR_HALF_VALUE))`, with `ARMOR_HALF_VALUE = 25` and `MAX_ARMOR_REDUCTION = 0.75`.
    *   `hullDamage = max(1, round(remainingGross * effectivenessMatrix[damageType][armorType] * (1 - armorReduction)))`
    *   **Plain English:** `25` armor halves hull damage, `8` armor cuts it by about a quarter, and no armor ever blocks more than `75%`.
    *   **Rationale:** Flat subtraction (`gross - armor`) made armor binary. Enemy shots of `5-10` against Durasteel's `20` armor were all floored to `1`, so drones never died, and starter Slashing hits of `8.8` against Guardian (`8`) and Phalanx (`20`) armor were also floored to `1`. A ratio shrinks every hit by the same share, so armor matters against small and large hits alike, and the cap keeps every hull mortal.
    *   `Dagger` chassis (`form-dagger`) grants `critArmorPenetration = 0.50` (ignores `50%` of `armorValue` on critical hits).
    *   `act_piercing_dash` grants `+1.0` (`+100%`) crit chance and `armorPenetration = 1.0` (`100%` armor ignore) on the pass-through strike.

_(Note: Unblocked, un-evaded hull hits always deal at least 1 point of damage to prevent zero-damage infinite loops)._

### 5.2 Combat Frequency & Cooldowns

Combat uses a continuous real-time simulation loop driven by `deltaTime`.

*   **Shuriken Reaction Time Scaling:** A Shuriken's `baseReactionTime` scales with inertia (Weight), acceleration, processing power (Processor Speed), Semi-AI integration, and active Slave linking:
    *   **Formula:** `effectiveReactionTime = baseReactionTime * (1.0 + (baseWeight / 250) - (acceleration / 1000)) / (1.0 + (processorSpeed / 20)) * semiAiMultiplier * slaveLatencyMult`
    *   **Multipliers:** `semiAiMultiplier` is `semiAI.reactionTimeMult` for a `MASTER` (`1.0` otherwise); `slaveLatencyMult` is `0.85` for a `SLAVE` with an active `MASTER` (`1.0` otherwise).
    *   **Minimum Floor:** `effectiveReactionTime` cannot drop below `0.15 * baseReactionTime`.
*   **Hostile Attack Speed (Tiered Cooldowns):** Hostile weapon cooldowns scale deterministically by Mission Tier:
    *   **Tier I (Low):** `2.0s` cooldown (`FIRE_RATE`).
    *   **Tier II (Moderate):** `1.3s` cooldown.
    *   **Tier III (High):** `0.7s` cooldown.
*   **Targeting:** Hostiles acquire valid targets within radar range, FOV cone (120 degrees), and clear LOS.

### 5.3 Glancing Blows (Low-Speed Collisions)

If a **Player-owned Shuriken** collides with an enemy while NOT in the `STRIKING` state (`currentSpeed < MIN_STRIKE_SPEED`), it deals a "Glancing Blow". Zenith hostiles do not deal collision damage and rely entirely on ranged projectiles or AoE pulses.

*   **Logic:** Baseline contact damage using `baseDamage` without Kinetic Momentum or Critical Hit multipliers, applying per-hit `bladeEnergyCost` (or `0.5x` unpowered fallback if `currentEnergy < bladeEnergyCost`), resolved through Section 5.1 (immunity, evasion, shields, armor).
*   **Post-Contact:** Attacker immediately enters `ORBITING` state and deflects tangentially (Section 8.6) to prepare for a proper strike pass.

### 5.4 Shield Capacity & Regeneration

*   **Total Shield Capacity:** `maxShields = shieldGenerator ? shieldGenerator.shieldCapacity : 0` (hulls grant no shields; an empty Shield slot means `maxShields = 0`).
*   **Per-Tick Shield Regeneration:** When `shields < maxShields`, `shieldRegenRate > 0`, and `state` is neither `REBOOTING` nor `STUNNED`:
    *   `deltaShield = min(maxShields - shields, shieldRegenRate * deltaTime)`
    *   `energyCost = deltaShield * shieldEnergyCostPerRegen`
    *   If `currentEnergy >= energyCost`: add `deltaShield` to `shields` and subtract `energyCost` from `currentEnergy`.

6\. Mission Difficulty & Scaling
--------------------------------

Mission resistance scales with mission tier only. The Threat Bar (Section 6.0) decides which tiers the board offers; loot is fixed per tier (Section 6.2). Run history (`successfulRuns`) is a career stat and changes no enemy, loot, or timer.

### 6.0 Threat Bar & Tier Gating

A run-bound counter, `threatLevel`, decides which tiers the contract board offers. It replaces the hidden lifetime `successfulRuns` scaling (deleted, see the last bullet).

*   **State:** `threatLevel` is a non-negative integer in `PlayerStore`, persisted under `rogueBlade_threatLevel`. An absent key loads as `0`, so every existing save starts at `0` and `SAVE_SCHEMA_VERSION` does not change.
*   **Tick:** every settled strike adds `1`: a win, a loss that leaves a drone alive, or a retreat. It never drops during a run. A total squad wipe resets it to `0` in the wipe resolution (Section 6.7.3 step 6b), and so does `resetProgress`. Ticking on every strike (not only wins) stops endless Tier I farming; the wipe reset keeps the zero-softlock rule.
*   **Tier:** `currentTier = min(IV, 1 + floor(threatLevel / STRIKES_PER_TIER))` with `STRIKES_PER_TIER = 10` (`ECONOMY_CONFIG`, tunable). Threat `0-9` is Tier I, `10-19` Tier II, `20-29` Tier III, `30+` Tier IV.
*   **Board window:** the board always shows `3` contracts. Slot `0` is tier `max(I, currentTier - 1)`; slots `1` and `2` are `currentTier`. So the whole board is Tier I below threat `10`, Tier I leaves the board at threat `20`, and Tier IV (slots `1-2`, with Tier III in slot `0`) appears at threat `30`. The slot split is a layout choice, not a balance number.
*   **Fixed contract length:** `durationSeconds` is `60 / 90 / 120 / 120` for Tier I / II / III / IV and also the Overdrive start (Section 6.6). Tier IV still reuses `120`; the Tier IV reference now exists and its fights average `106-160 s`, so the length is a candidate for retuning, not yet tuned.
*   **Primary enemy:** `PHALANX_TANK` is offered only from Tier III (heavy armor at Tier III and IV); `UNARMORED` maps to `SCYTHE_DRONE`, `ENERGY_SHIELD` to `EMP_WARDEN`, other armor to `GUARDIAN_UNIT`. A fresh starter drone wins about half of its Tier I Phalanx fights, so it stays off Tier I and II (guarded by `combat-balance.spec.ts`).
*   **Tier Is The Only Difficulty Knob:** the tier sets loot and enemy stats and nothing else. `runScale` (Section 6.3), Overdrive timer growth (Section 6.6), and the `successfulRuns >= 1` Tier I `SCYTHE_DRONE` escort (Section 6.4) are deleted. Threat adds no reward or stat bonus inside a tier.
*   **Why `STRIKES_PER_TIER = 10` (decided 2026-12-13):** Tier I is the only tier a starter drone can win (`98%` [93-99%] at Tier I, `0%` [0-4%] at Tier II and III; `npm run sim`, `100` runs per cell, fresh run, board enemy mix, `--seedOffset 0`). The Tier II reference build (`77%` [68-84%] at Tier II, `0%` at Tier III) costs about `808` Credits and `404` Scrap to fabricate (Section 6.8.4), and a Tier I win nets `60` Credits and about `22` Scrap after repair (`18` Scrap of repair, Section 6.8.3), so it takes about `14` to `18` Tier I wins. A run-level model that picks the highest tier whose win rate is `>= 50%` found: at `STRIKES_PER_TIER = 3` to `8`, `72%` to `92%` of wipes were forced lockouts, because the starter faces a board of Tier II and III only; at `10` or higher there were none, the median run lasted about `20` strikes, `68%` of runs reached a Tier II build, and `6%` a Tier III build. **Uncertainty:** the model is a single throwaway script (`200` careers of `3,000` strikes) that uses point estimates of the win rates, buys only the two full reference builds, and ignores partial upgrades, wipe salvage (one part for a solo drone), and the Tier IV win rate (assumed `50%` in the model). A one-off interrogate run of the sim with Tier IV temporarily mapped (`100` runs, fresh run, board enemy mix) measured the Tier III reference at `1%` [0-5%] and every other reference at `0%`, so Tier IV slots `1-2` were effectively unwinnable for Durasteel builds (since measured: a Neutronium build won `98-100%` there, and Tier IV damage was raised to `2.9`, Section 6.3); slot `0` stays Tier III, so the board never locks out. Tier IV needs its own balance pass before the campaign relies on it. Treat `10` as the smallest value that removes the lockout in that model, not as a tuned value; retune from real sessions.
*   **Research pacing consequence (resolved 2026-12-14):** with this narrow board the model projected about `380` to `400` strikes to unlock all research instead of the `200` target, with Polymer and Zenith Data both gating. Research prices were halved (Section 6.8.5) and the model now gives about `203`.
*   **Campaign map:** when the Node-Based Liberation Campaign ships, sector depth drives `threatLevel` instead of the per-strike tick (`docs/roadmap.md`, M3).

### 6.1 Squad Power Calculation

*   **Formula:** `squadPower = (routineCapacity * 25) + (baseDamage * 15) + (maxHP * 0.5)`
*   **Averaging:** The average over all available shurikens. Nothing reads it for rewards since Section 6.2 became a per-tier table.

### 6.2 Contract Loot (Fixed Per Tier)

Loot no longer reads `squadPower`, `successfulRuns`, or `threatLevel`. The old `baseLoot = squadPower * tierMultiplier` formula is deleted (Section 6.8.1 explains why). Each win pays the Section 6.8.2 table as its mean, keyed only by the contract's tier, with ±20% variance per currency. `squadPower` (Section 6.1) no longer feeds any reward.

### 6.3 Archetype-Preserving Enemy Scaling

Enemy durability scales from each template's baseline in `ENEMY_TEMPLATES` (`SCYTHE_DRONE`, `GUARDIAN_UNIT`, `PHALANX_TANK`, `EMP_WARDEN`) so enemy archetypes preserve their armor/shield identities across tiers:

*   **Tier Multipliers (`TIER_SCALING`):**
    *   **Tier I (Low):** `hpMult = 1.0`, `shieldMult = 1.0`, `fireRateSeconds = 2.0`, `leadAimRatio = 0.25` (25%), `damageMult = 1.0`
    *   **Tier II (Moderate):** `hpMult = 1.4`, `shieldMult = 1.4`, `fireRateSeconds = 1.3`, `leadAimRatio = 0.40` (40%), `damageMult = 1.25`
    *   **Tier III (High):** `hpMult = 1.85`, `shieldMult = 1.85`, `fireRateSeconds = 0.7`, `leadAimRatio = 0.55` (55%), `damageMult = 1.6`
    *   **Tier IV (Extreme):** `hpMult = 2.3`, `shieldMult = 2.3`, `fireRateSeconds = 0.5`, `leadAimRatio = 0.70` (70%), `damageMult = 2.9`
*   **Phalanx Base HP (`PHALANX_TANK`):** `maxHp = 175` (was `400`), so `finalMaxHp = 323` at Tier III. Armor stays `20` (`44%` reduction against hull damage). **Why:** the Tier III reference (Energy Blade, Cortex, Voltiac, Antimatter, Durasteel, EM Scanner) won `0/100` Phalanx contracts, and a Phalanx contract fields four Phalanx over three waves (`1 + 1 + 2`; wave 3 is `2` Phalanx plus a Warden). Measured alone at `200` runs (Tier III, fresh run, default routines), Phalanx base HP `300` wins `40%` [33-46%], `250` wins `48%`, `200` wins `64%` [57-70%], `150` wins `80%` [73-85%]; removing Phalanx armor entirely reached only `57%`, and one Phalanx instead of two in wave 3 only `37%`. HP `175` was chosen by the owner (2026-12-10) and is paired with Warden-first targeting (Section 7.4). Both `200` and `175` were tested with Warden-first on unseen seeds: `200` won `73%` [68-77%] (below the `70%` lower-bound gate), `175` won `80%` [75-83%] and `78%` [74-82%] on two separate fresh seed sets, `150` won `86%` [82-89%]. Armor-adjusted, a `175` HP Phalanx (`175 / (1 - 0.44)` = about `315` effective HP before tier scaling) is now no tankier than a Guardian (`250` HP at `8` armor, about `330`, plus a `50` shield), so it remains the heaviest-armored hostile but no longer the most durable. The Phalanx is offered only from Tier III (`contractEnemyTypeId`); it must stay off Tier I and II, where a Hammer crit would one-shot it (guarded by `combat-balance.spec.ts`).
*   **Final Enemy Vitals:**
    *   `finalMaxHp = floor(template.stats.maxHp * tier.hpMult)`
    *   `finalMaxShields = floor(template.stats.maxShields * tier.shieldMult)`
    *   `finalBaseDamage = template.stats.baseDamage * tier.damageMult` (projectile damage) and `finalArcLashDamage = template.stats.arcLashDamage * tier.damageMult`. Nothing scales with run history (Section 6.0).
*   **Why Tier IV `damageMult = 2.9` (was `2.0`, decided 2026-12-14):** Tier IV was an untuned placeholder. Measured with `npm run sim` (`100` runs per cell, fresh run, board enemy mix, Wilson 95%), a Neutronium build (Energy Blade or Hammer, Disc, Cortex, Voltiac, Antimatter, EM Scanner) won Tier IV `98-100%` and lost about `50%` hull, while every Durasteel build won `0%` [0-4%] (four builds). Tier III already gives a Neutronium build `100%` with under `20%` hull lost, so the owner chose to tune the Tier IV enemy numbers and leave the Neutronium hull (`1000 / 60`) and Tier I-III alone. Options measured on the Energy/Disc Neutronium reference: Neutronium HP `800` won `95%`, `650` won `67%` (about `10` points per `50` HP); HP and shield `2.8x` with damage `2.0` won `93%`; damage `2.9` at `2.3x` HP won `76%`; HP and shield `2.5x` with damage `2.7` and `2.8x` with `2.4` won `74%` each; HP and shield `2.3x` with damage `3.4` won `49%`; `3.0x` with `3.0` won `33%`. The owner picked damage only (`2.9`, HP and shield stay `2.3x`) because it changes one number and keeps fights shortest (Overdrive time stays low). **Result** (the Tier IV reference build in `scripts/sim/reference-builds.json`, `100` runs per cell, three seed sets): Energy/Disc/Neutronium `76%` [67-83%] (offset `0`, the tuning seeds), `78%` [69-85%] (offset `1000`), `84%` [76-90%] (offset `2000`), about `79%` pooled over `300` runs; a one-off Hammer/Disc/Neutronium variant (same parts, Hammer Profile; not committed as a build) `80%`, `83%`, `82%`. About `75%` hull is lost per fight. **Weak spots:** the Energy build loses mostly Phalanx contracts (`26-34` of `50` won), the Hammer build mostly EMP Warden contracts (`10-16` of `25` won). **Uncertainty and limits:** the pooled rate sits about `9` points above the `70%` goal and the response is steep (`0.5` damage moved the Energy build about `10-25` points), so retune from real play; only the Neutronium reference and one Hammer variant were measured, with default routines and no Gambit search, and Durasteel builds still win `0%` at Tier IV. A hull between Durasteel and Neutronium is a separate decision (roadmap).
*   **Why `damageMult`:** Fire rate alone left per-hit damage at `5-10`, which mid-tier hulls shrugged off. Measured in headless strikes, `1.0 / 1.25 / 1.6` lets a 3-drone Durasteel squad (one Hammer) clear Tier II every time while Tier III costs it about `60%` of its hull and occasionally a drone (`~94%` win). A solo starter-blade Durasteel drone dies in more than half of its Tier II strikes (`~41%` win) instead of never. Setup: see Section 2.B, Balance Measurement Setup.

### 6.4 Multi-Enemy Tiered Wave Compositions & Wave Transitions

`CombatStore` tracks `enemyEntities[]`, `currentWave`, and `totalWaves` across sequential waves:

*   **Tiered Wave Compositions:**
    *   **Tier I (Low):** `1` wave, `1` hostile (the primary template matching mission resistance; the old veteran `SCYTHE_DRONE` escort is deleted, Section 6.0).
    *   **Tier II (Moderate):** `2` waves, `2` hostiles per wave (mixed resistance + support).
    *   **Tier III (High):** `3` waves, `2–3` hostiles per wave (mixed Zenith squads including `PHALANX_TANK` / `EMP_WARDEN`).
    *   **Tier IV (Extreme):** `3` waves, `3` hostiles per wave (elite mixed squads).
*   **Wave-Clear Transition (`WAVE_TRANSITION_DURATION = 1.5s`):** When all `enemyEntities` in the current wave are defeated and `currentWave < totalWaves`:
    1. Clear all stale projectiles.
    2. Run a `1.5s` transition beat during which normal energy and shield regeneration tick.
    3. Increment `currentWave` and spawn the next wave at far-edge arena slots.
    4. Any `WITHDRAWN` player drones remain withdrawn for the remainder of the strike.
*   **Multi-Wave Rewards:** Victory loot is the per-tier table with ±20% variance (Sections 6.2 and 6.8.2). Defeat salvage scales with completed waves: `defeatWaveMult = 1 + (wavesCleared * 0.20)` (`WAVE_DEFEAT_SALVAGE_BONUS = 0.20`), on the base given in Section 6.8.2.

### 6.5 Drone Bay 2–5 & Semi-AI Genesis Chamber Progression

Hardware blueprints (`unlockedComponentIds`) are shared across all `1–5` Drone Bays. Genesis research is paid only in the **permanent** currencies (Section 6.7): `Polymer` and `Zenith Data`. Every blueprint's Zenith Data price is its former Credits price divided by `10`; its former Scrap price is dropped. Completing a Drone Bay project unlocks the bay permanently; the drone inside it must still be fabricated with run-bound currency (Section 6.7.4).

| Project | Polymer | Zenith Data | Decode Timer | Prerequisites |
| :--- | :---: | :---: | :---: | :--- |
| Drone Bay 2 | 50 | 13 | 8s | None |
| Drone Bay 3 | 110 | 30 | 12s | Drone Bay 2 |
| Drone Bay 4 | 210 | 55 | 15s | Drone Bay 3 |
| Drone Bay 5 | 375 | 100 | 20s | Drone Bay 4 |
| `res-semi-feral` / Scrap-Code "Feral" | 30 | 9 | 7s | Drone Bay 2 |
| Aegis "Guardian" | 80 | 23 | 12s | Scrap-Code "Feral" + Cortex CPU |

Blueprint prices (`research-projects.data.ts`; `Polymer` / `Zenith Data` / decode seconds). A project is `Available` once all its prerequisites are `Done`.

| Blueprint | Polymer | Zenith Data | Decode Timer | Prerequisites |
| :--- | :---: | :---: | :---: | :--- |
| Carbon-Composite, Hauler, Ghost | 25 / 23 / 30 | 6 / 7 / 8 | 5s / 6s / 7s | None |
| Hammer Profile, EM Scanner, Thermal/Lidar Matrix | 28 / 20 / 25 | 8 / 7 / 8 | 6s / 5s / 6s | None |
| Disc, Dagger, Fusion Reactor | 23 / 28 / 35 | 7 / 8 / 10 | 5s / 6s / 8s | None |
| Durasteel | 65 | 18 | 10s | Carbon-Composite |
| Cortex CPU | 60 | 19 | 10s | EM Scanner |
| Vibro-Blade | 63 | 18 | 10s | Hammer Profile |
| Voltiac Cell | 70 | 20 | 10s | Fusion Reactor |
| Terahertz Array | 68 | 20 | 11s | Thermal/Lidar Matrix |
| Radar Array | 55 | 17 | 10s | Thermal/Lidar Matrix |
| Sphere | 70 | 20 | 11s | Disc |
| Ion-Edge | 65 | 19 | 11s | Dagger |
| Scrap-Capacitor (shield generator) | 80 | 23 | 12s | Fusion Reactor |
| Tungsten-Weave | 100 | 30 | 12s | Durasteel |
| Neutronium-Cast | 180 | 50 | 15s | Tungsten-Weave |
| Omni-Node Core | 160 | 48 | 15s | Cortex CPU |
| Energy Blade | 170 | 45 | 15s | Vibro-Blade |
| Screamer | 150 | 43 | 15s | Ghost |
| Antimatter Reactor | 190 | 55 | 15s | Scrap-Capacitor |

The starter kit (Section 2.I) needs no blueprint. Bay and Semi-AI projects are in the table above.

### 6.6 Sudden-Death Overdrive (Anti-Stalemate)

Instead of an abrupt mission timeout cancel, long engagements enter **Sudden-Death Overdrive** once `timeElapsed >= mission.durationSeconds` (`Tier I: 60s`, `Tier II: 90s`, `Tier III: 120s`, `Tier IV: 120s`, not yet retuned; fixed, no growth with run history, Section 6.0).

*   **Escalation:** `overdriveStep = floor((timeElapsed - overdriveStartSeconds) / OVERDRIVE_STEP_SECONDS) + 1`, `overdriveDamageMult = 1 + overdriveStep * OVERDRIVE_DAMAGE_STEP` (`OVERDRIVE_STEP_SECONDS = 10`, `OVERDRIVE_DAMAGE_STEP = 0.25`, yielding `1.25x`, `1.50x`, `1.75x`, ...).
*   **Effects:** All incoming combat damage (strikes, glancing blows, and projectiles) is multiplied by `overdriveDamageMult`, and per-tick shield regeneration is disabled while Overdrive is active until the battle resolves or the player retreats.

### 6.7 Two-Tier Economy & Hardcore Squad Wipe

Resources split into two tiers so a lost run hurts without ever blocking a relaunch.

1.  **Run-Bound (lost on wipe):** `Credits`, `Scrap`, every fabricated drone in Bays 2–5, and the hardware equipped on Bay 1. Spent on in-run drone fabrication (6.7.4).
2.  **Permanent (kept on wipe):** `Zenith Data`, `Polymer`, unlocked Drone Bay count, unlocked blueprints (`unlockedComponentIds`), Genesis research progress, Gambit routines (`routinesMap`), and career stats. Spent on Genesis research (6.5).

#### 6.7.1 Zenith Data Income
Zenith Data is awarded after every settled strike, win or loss, so even a failed run moves long-term progress forward:

*   `zenithDataEarned = squadKills * ZENITH_DATA_PER_KILL + wavesCleared * ZENITH_DATA_PER_WAVE`
*   `ZENITH_DATA_PER_KILL = 1`, `ZENITH_DATA_PER_WAVE = 2` (was `2` / `5`; retuned by Section 6.8.5).
*   `squadKills` is the sum of `telemetry.kills` across all deployed drones. `wavesCleared` is the Section 6.4 counter (equal to `totalWaves` on victory).
*   Zenith Data bypasses the Auto-Scrap Filter. Elite and Boss Zenith Data bonuses are designed in Section 6.10.3 (*placeholder*, not built).

#### 6.7.2 Wipe Condition
A **total squad wipe** happens only when a strike is lost (`success = false`) AND every deployed drone has `hp <= 0`. A tactical retreat, or a defeat where any drone ended `WITHDRAWN` with `hp > 0`, loses the contract but keeps the run.

#### 6.7.2b Partial Loss (Section 6.8.3)
A strike that is not a total wipe can still destroy individual drones (`hp <= 0` at settlement). Each destroyed drone is scrapped with every part it carries; the others keep their remaining hull HP. Section 6.8.3 holds the rules.

#### 6.7.3 Wipe Resolution
Applied once during strike settlement, after career stats are recorded:
1.  Defeat salvage `Credits` and `Scrap` (Section 6.4) is forfeited, not awarded. `Polymer` and `Zenith Data` earnings are still awarded.
2.  `credits = 0`, `scrap = 0`.
3.  Bay 1 keeps its id, name, career stats, and `targetPriority` (a program setting, like its Gambit routines), but its hardware resets to the free Starter Kit (Section 2.I), with `coordinationMode = SOLO`.
4.  Drones in Bays 2–5 are scrapped. The bays stay unlocked and empty.
5.  The active drone becomes Bay 1.
6.  The Part Stash is emptied (decided 2026-12-10).
6b. `threatLevel = 0` (Section 6.0), so the board offers Tier I only again.
7.  **Wipe salvage (decided 2026-12-10):** before step 4 destroys them, every drone in the hangar offers the non-starter parts it carries (one entry per distinct part, any slot). The player picks **at most one part per drone and at most `WIPE_SALVAGE_MAX_PARTS = 3` parts in total**; each picked part goes into the empty stash as one copy. The offers are stored (`pendingSalvage`, persisted) until the player claims or skips, and a later wipe merges new offers over any unclaimed ones (a drone's new offer replaces its old one), so closing the app cannot lose the choice. Drones with only starter parts offer nothing. Why the cap: one part per drone on a five-drone squad keeps most of a Tier III build (Section 6.8.7 point 7). Blueprints, unlocked bays, Polymer, and Zenith Data are untouched.

#### 6.7.4 In-Run Drone Fabrication (Escalating Squad Curve)
An unlocked, empty Bay `n` (`2 <= n <= unlockedBayCount`) is filled by fabricating a fresh Starter Kit drone. Cost is paid in run-bound currency on a steep curve so a 5-drone squad is a peak-run milestone:

| Drone | Credits | Scrap |
| :--- | :---: | :---: |
| Bay 2 | 200 | 100 |
| Bay 3 | 500 | 250 |
| Bay 4 | 1000 | 500 |
| Bay 5 | 2000 | 1000 |

*   `fabricationScrap(n) = fabricationCredits(n) / 2`. Each fabrication also costs Polymer (see the Polymer rebuild bullet below); the table lists the run-bound part only.
*   **Polymer rebuild cost (decided 2026-12-10):** every drone fabrication in Bay 2-5 also costs permanent `Polymer`, `50%` of that bay's research Polymer price (Section 6.5, halved on 2026-12-14; it was `25%` of the old price, so the amounts did not move), rounded: Bay 2 `25`, Bay 3 `55`, Bay 4 `105`, Bay 5 `188`. It applies to every fabrication of those bays, so rebuilding after a destroyed drone or a wipe costs Polymer, which slows research. The rule does not separate a first build from a rebuild (the game does not track which bay was ever built); owner can ask for that later. Bay 1 stays free (zero-softlock rule). Why Polymer: it is the one currency a wipe does not erase, so losing a drone costs lasting progress as well as the run's Credits. At `60` Polymer per Tier III win (Section 6.8.2) Bay 5 is about three wins of Polymer.
*   Fabrication fails without partial charge when the bay is locked, already filled, or the player cannot pay both costs.
*   A fabricated drone restores the bay's saved Gambit routines if any exist; otherwise it gets the default routines.
*   Zenith Data Fabricator discounts (up to 40%) arrive with Workshop NPC Meta-Upgrades and are not applied yet.

### 6.8 Economy Pacing Rework (implemented)

> **Status:** the owner signed off every number on 2026-12-10, and all of it is in code: fixed loot (6.8.2), repair, persistent hull HP and scrapping (6.8.3), the Part Stash and per-drone fabrication (6.8.4), the Zenith Data constants (6.8.5), and the save migration (6.8.6). Sections 6.2 and 6.7.1 are replaced; Section 6.4 keeps its wave plans and its defeat multiplier. Sections 6.8.1 and 6.8.7 stay as the design rationale and open risks.

#### 6.8.1 Why the current economy cannot pace
*   **Loot snowballs with gear.** Before the rework, `baseLoot = squadPower * tierMultiplier`. A starter drone has `squadPower` of about `420` (`2*25 + 22*15 + 80*0.5`, estimated from Section 6.1), so a Tier I win pays about `85-135` Polymer. A Tier III reference build (Energy Blade, Cortex, Durasteel) has `squadPower` of about `1,900` (estimated, Section 6.1), so one fresh-run Tier III win (`2.5x`) pays about `2,400-3,800` Polymer against a full research tree price of `5,070` Polymer. Better gear pays far more, the loop the Fixed Loot decision removes.
*   **Polymer never gates.** The whole tree costs `5,070` Polymer and `1,417` Zenith Data. At about `17` Zenith Data per win (kills `*2` plus waves `*5`, averaged over a Tier I/II/III mix) Zenith Data alone unlocks everything in about `83` strikes, and Polymer is cleared within a handful of mid-tier wins.
*   **Hull damage is currently free.** Measured in `npm run sim` (fresh run, 100 runs per cell, board enemy mix, Wilson 95%): the starter drone wins Tier I `98%` [93%-99%] but loses `46%` of its hull per fight; the Tier II reference loses `67%` at Tier II; the Tier III reference loses `90%` at Tier III. Once hull damage persists, repair is the main upkeep cost from the first strike.

#### 6.8.2 Fixed loot per win
Loot no longer reads `squadPower`, `successfulRuns`, or `threatLevel`. Each win pays the amounts below as a mean, varied ±20% per currency (see the variance bullet). `Credits` and `Scrap` are run-bound, `Polymer` is permanent (Section 6.7).

| Tier | Credits | Scrap | Polymer |
| :--- | :---: | :---: | :---: |
| I | 60 | 40 | 12 |
| II | 150 | 100 | 30 |
| III | 320 | 220 | 60 |
| IV | 600 | 600 | 110 |

*   **Tier IV Scrap is `600` (was `400`, decided 2026-12-14):** after the Tier IV damage rework (Section 6.3) the Neutronium reference loses about `66%` of its `1000` HP hull per win, so repair costs about `330` Scrap (Section 6.8.3, `0.5` per HP) against `400` loot: `26%` of wins netted negative Scrap at the mean and `43%` at a `-20%` roll (`82` wins of one `100`-run cell, post-processed from `--out`; one seed set, so treat as indicative). At `600` the mean net is about `+270` Scrap per win. Credits (`600`) and Polymer (`110`) are unchanged; Polymer and Zenith Data gate research, so research pace (Section 6.8.5) is unaffected, but Tier IV defeat salvage rises with it (`floor(0.25 * 600) = 150` Scrap). The other Tier IV loot values stay placeholders and the research-pace run model was re-run after Tungsten-Weave with Tier IV at `600` Scrap (Section 6.8.5).
*   **Per-win variance (decided 2026-12-10):** the table is the **mean**. Each win rolls every currency on its own: `payout = round(tableValue * (1 + u))` with `u` uniform in `[-LOOT_VARIANCE, +LOOT_VARIANCE]` and `LOOT_VARIANCE = 0.20`. Rounding to nearest keeps the mean at the table value, so the research pace in 6.8.5 holds on average; over `200` strikes the spread of the total is about `1%` (one strike has a standard deviation of about `11.5%` per currency). The roll happens at settlement, not when the contract is generated, so the board card shows the range (for example Tier I Credits `48-72`) and rerolling contracts cannot farm rich payouts. Defeat salvage uses the table mean, not a roll. Rolls are independent per currency, so a win can pay lean Credits and rich Polymer.
*   **Defeat salvage** keeps the Section 6.4 shape with the new base: `credits = floor(max(10, floor(0.15 * winCredits)) * defeatWaveMult)`, `scrap = floor(max(15, floor(0.25 * winScrap)) * defeatWaveMult)`, where `winCredits` and `winScrap` come from the fixed table above (not from the per-contract `scrapMin` and `creditsBonus` that code derives today), no Polymer. A wipe still forfeits both (Section 6.7.3).
*   The Auto-Scrap Filter still converts a share of Polymer into Scrap. It lowers Polymer income by its conversion rate, so the research target below assumes the filter is off.

#### 6.8.3 Repairs
*   Hull HP persists between strikes. A new run, a fabricated drone, and a migrated save start at full HP.
*   `repairScrapCost = ceil((maxHp - hp) * REPAIR_SCRAP_PER_HP)` with `REPAIR_SCRAP_PER_HP = 0.5`.
*   Repair is per drone, in the Workshop, all at once or partial by HP. It fails without a partial charge when Scrap is short.
*   **Why `0.5`:** a flat per-HP price is fair across hulls because enemies deal absolute damage, not a share of hull. Repair is only paid on drones that survive, so the cost uses hull lost in **won** fights (sim, same protocol as Section 6.8.1): the starter drone at Tier I loses `45%` of `80` HP, about `36` HP or `18` Scrap against `40` Scrap of loot (`45%`). The Tier II reference at Tier II loses `57%` of `80` HP, about `45` HP or `23` Scrap against `100` (`23%`). The Tier III reference on Durasteel (`300` HP) at Tier III loses `71%` in its wins, about `214` HP or `107` Scrap against `220` (`49%`). Upkeep is felt at every tier without making a win unprofitable.
*   **Implementation:** `Shuriken.hp` is optional; absent means full HP, which is how every pre-rework save loads, so PR 1 needs no schema bump. Repair is `DroneRepairService`, and `StrikeRewardService` writes the settled HP back. `lostHealth` in career stats counts HP actually lost in the strike (start HP minus end HP), not `maxHp - hp`.
*   **Stored HP:** `hp` is stored as an absolute value on the drone (raw, not rounded; settlement rounds for display only, and the destroyed test uses the raw value). When the hull or engine changes, `hp = min(hp, newMaxHp)`: a bigger hull leaves the deficit to repair at the normal price, and a smaller one clamps. Swapping parts therefore never heals.
*   **Destroyed drone:** at `hp <= 0` after a strike (win or loss) the squad survives, the drone and every equipped part is scrapped. Bay 1 refills at once with a free Starter Kit drone at full HP (Section 6.7.3 step 3, zero-softlock rule). Bays 2-5 stay empty and refill at the Section 6.7.4 fabrication cost. As in `wipeSquad` today, scrapping clears any MASTER/SLAVE link to the lost drone and moves `activeShurikenId` to Bay 1 if the lost drone was active.

#### 6.8.4 Part Stash and per-drone fabrication
*   A researched blueprint grants only the right to fabricate. Each fabricated copy is a **part instance** in the run-bound Part Stash. Equipping moves a copy from the stash onto a drone, unequipping moves it back. A wipe empties the stash and every drone's parts, except the salvage of Section 6.7.3 step 7.
*   Starter-kit parts need no blueprint, cost nothing, and have an unlimited copy count (zero-softlock rule, Section 2.I).
*   `fabricationCredits(part) = FABRICATION_CREDITS_PER_ZD * blueprintZenithData`, `fabricationScrap(part) = FABRICATION_SCRAP_PER_ZD * blueprintZenithData`, with `FABRICATION_CREDITS_PER_ZD = 8` and `FABRICATION_SCRAP_PER_ZD = 4` (were `4` / `2` before research prices were halved, Section 6.8.5; doubled so part prices did not move). Pricing off the blueprint's Zenith Data keeps every part ranked the way research already ranks it, with no second price table to maintain. Odd blueprint costs round when halved, so a part price can differ from the old one by at most `4` Credits and `2` Scrap.
*   Examples (blueprint ZD after halving): Carbon-Composite (`6` ZD) `48 CR / 24 Scrap`; Hammer Profile (`8`) `64 / 32` (was `60 / 30`); Durasteel (`18`) `144 / 72`; Tungsten-Weave (`30`) `240 / 120`; Energy Blade (`45`) `360 / 180`; Neutronium-Cast (`50`) `400 / 200`; Antimatter Reactor (`55`) `440 / 220`. The Tier III reference build (Energy Blade, Cortex CPU, Voltiac Cell, Antimatter Reactor, EM Scanner, Durasteel) costs `1,312 CR / 656 Scrap`, which is four Tier III wins of Credits; the Tier II reference (Energy Blade, Cortex CPU, Voltiac Cell, Fusion Reactor, EM Scanner) costs `808 CR / 404 Scrap`.
*   No refunds: unequipped copies stay in the stash until used or lost to a wipe.
*   **Implementation:** `WorkshopStore.partStash` maps component id to unequipped copies (starter parts are never stored). `equipPart` is the only player-facing equip path: equipping a non-starter part takes one copy from the stash and fails when there is none; the part it replaces returns to the stash (starter parts return nothing). `PartFabricationService` charges `fabricationCredits` and `fabricationScrap` and adds one copy; it never charges when the part is a starter part, has no blueprint price, or the player is short. The Workshop picker shows stash copies per part, or the price when none is held, and one tap fabricates and equips. Chassis (Form Design) is a part like any other. Scrapping a drone or a wipe destroys the copies it carries and empties the stash on a wipe, apart from the parts the player claims from the wipe salvage (6.7.3 step 7). The raw `equipComponent` stays as an internal primitive for tests and the simulator and ignores the stash.
*   **Required slots never go empty:** only `shield` and `semiAI` may be unequipped to the stash. `equipPart` rejects `null` for every other slot.
*   Drone Bay fabrication stays as in Section 6.7.4.

#### 6.8.5 Research income target
*   **Target (decided 2026-12-10):** unlocking all `30` projects takes about `200` strikes, with Polymer and Zenith Data both gating. Hours are only a note: the strike cycle (board, launch, fight, report, repair, rebuild) is unmeasured, and at `3` minutes `200` strikes is about `10` hours (`7` at `2` minutes, `17` at `5`). The sim verifies strikes, not hours.
*   Polymer is the fixed per-win table above. Zenith Data constants drop to `ZENITH_DATA_PER_KILL = 1` and `ZENITH_DATA_PER_WAVE = 2`. The Section 6.4 wave plan (`WaveManager.buildWavePlan`) gives Tier I `1` hostile in `1` wave, Tier II `2+2` hostiles in `2` waves, and Tier III `2+3+3` = `8` hostiles in `3` waves, so a win pays `3 / 8 / 14` ZD at Tier I / II / III.
*   **Tier I plan (decided 2026-12-13):** the one-hostile plan is the plan for everyone; the `successfulRuns >= 1` second hostile (`SCYTHE_DRONE`) is deleted (Section 6.0). For the record, the veteran plan had the starter at Tier I `87%` [79-92%] with `13%` any-death and `57%` hull lost against `98%` / `2%` / `46%`.
*   **Projected strikes to finish (original prices, before the Threat Bar and the 2026-12-14 halving; see the last bullet)** with a Tier I/II/III strike mix of `40% / 35% / 25%`: Zenith Data `1,417 / (0.4*3 + 0.35*8 + 0.25*14) = 1,417 / 7.5` = `189` strikes (`179` if Tier I pays `4`). Polymer at an `80%` win rate: `5,070 / (0.8 * (0.4*12 + 0.35*30 + 0.25*60)) = 5,070 / 24.2` = `209` strikes. Both land near the `200` strike target, within `16%` of each other. Failed strikes earn Zenith Data but no Polymer, so Polymer is the slightly later gate.
*   **The `80%` win rate is not a given.** Blending the sim's per-tier win rates with the same mix gives `39%` for the starter build (Polymer in about `427` strikes), `67%` for the Tier II reference (`250`), and `95%` for the Tier III reference (`188`, with its Tier III win rate at `79%` after the Phalanx rebalance; was `83%` / `201` at `33%`). Only a Tier III-capable build reaches the target, so a weaker build is Polymer-gated for longer. That is the intended "better builds progress faster", but it means the `200` strike target holds only for a strong player.
*   **Research prices halved (decided 2026-12-14):** the Threat Bar (Section 6.0) narrows the board, so the strike mix is about `85 / 14 / 1` Tier I / II / III and the run model projected about `380-400` strikes to unlock everything, with Polymer **and** Zenith Data both gating (raising Tier I Polymer alone left the model at `398`; Zenith Data at `3` per Tier I win gated just as hard). Every research project's Polymer and Zenith Data cost is now half the old price, rounded to nearest (full tree `2,538` Polymer and `714` Zenith Data, was `5,070` and `1,417`; Tungsten-Weave later added `100` and `30`, so the tree is `2,638` and `744`; re-measured below); income, decode timers, and Drone Bay rebuild prices are unchanged. The same model gives a median of about `203` strikes at `STRIKES_PER_TIER = 10`. **Uncertainty:** same throwaway run model as Section 6.0 (`200` careers of `3,000` strikes, point-estimate win rates, only the two full reference builds, no partial upgrades or salvage); it measures the gate arithmetic, not real play. Hours stay unmeasured. Restate the target per tier once the campaign map defines run length.
*   **Re-measured after Tungsten-Weave (2026-12-14, main `58569d6`):** the model gives a median of about `209` strikes (`p10` `170`, `p90` `227`, `200` careers of `3,000` strikes, `STRIKES_PER_TIER = 10`), against `203` before Tungsten-Weave; the old model inputs with only the new totals give `210`. That is `+3%` on a `200` target and inside the career spread, so no price changed. Inputs refreshed from `npm run sim` (`100` runs per cell, fresh run, board enemy mix): the Tier III reference wins Tier III `86%` and Tier IV `0%` (the old model assumed `50%`), and the Tier IV reference wins Tier IV `76%` [67-83%]. Tier IV pays `15` Zenith Data per win (`9` hostiles plus `3` waves `*2`; the old model used `20`). Adding the Neutronium build (`1,624` Credits, `812` Scrap) as a fourth purchase changes the median by `0` strikes, because the board mix is about `84 / 14 / 2 / 0` Tier I / II / III / IV and almost no strike reaches Tier IV before a wipe. The Tungsten-Weave mid build (about `40%` at Tier IV) sits below the model's `50%` pick threshold, so the model never buys it. Same caveats as above: point-estimate win rates, full reference builds only, no salvage, no real play; hours stay unmeasured. Script: `research-tungsten/run-model-tungsten.mjs` in the project files.

#### 6.8.6 Save migration
*   `SAVE_SCHEMA_VERSION` becomes `'m3-2'` and `'m3-1'` joins on the `ensureSaveSchemaVersion` migrate list alongside `'mvp-1'`, `'m2-1'`, and `'m2-2'`. **Required:** any version not on that list with data present hits `clearAllSavedData()`, so a bare bump wipes every existing save (reproduced by seeding an `m3-1` save and running the function with the version changed). The migration has a spec that loads an `m3-1` fixture and asserts nothing is lost. The stash is persisted under `rogueBlade_partStash`; the migration only writes it when the key is absent, so it can never grant the spares twice.
*   Hull HP needs no migration: an absent `hp` already loads as a full hull (Section 6.8.3).
*   **One instance per equipped slot, plus one spare per blueprint (decided 2026-12-10).** Saves today equip the same part on several drones, so each drone keeps one instance of every part it has equipped. On top of that the Part Stash gets **one spare copy of every unlocked blueprint**, so a migrated player can rebuild or swap one drone without paying at once. No build is broken. This replaces the earlier rule that the stash starts empty. Cost to the design: every migrated save gets a free spare of each unlocked part (at most the full catalog, a one-time gift), and the stash must hold the spare even for a blueprint that is also equipped.
*   **Required slots never go empty.** Only `shield` and `semiAI` can be unequipped to the stash. Equipping into a required slot returns the old part to the stash (a starter part returns nothing, since starter parts are unlimited).
*   Credits, Scrap, Polymer, and Zenith Data balances are kept as they are. A save sitting on a large old-formula Polymer balance finishes research faster than a fresh player. This is accepted, because clamping a balance would take progress the player already earned.

#### 6.8.7 Risks the owner should weigh before approving
1.  **Tier III survivability (Phalanx rebalance shipped, decided 2026-12-10).** Before: the Tier III reference won `33%` [27-40%] (`200` runs) with `67%` any-death, `0/100` Phalanx contracts, `21/50` EMP Warden, `45/50` Scythe. After Phalanx base HP `175` plus Warden-first targeting (Section 6.3, Section 7.4), measured on seeds the HP was **not** tuned on (`--seedOffset 1000` and `2000`, `400` runs each): `80%` [75-83%] with `20%` [17-24%] any-death, and `78%` [74-82%] with `22%` [18-26%] any-death (second set: Phalanx `126/200`, Warden `88/100`, Scythe `98/100`, `2` unsettled). Pooled `800` fresh runs: about `79%` win and `21%` any-death, above the `70%` Wilson gate with any-death under `30%`. Seeds the number is tuned on overstate it by about five points (HP `200` read `78%` tuned and `73%` fresh), so quote only fresh-seed figures. With scrapping, about one in five Tier III strikes still ends in a dead drone, so Tier III stays costly, which is intended; check the Scrap-per-HP price (`6.8.3`) against a `~73%` hull loss. The setting is not automatic: a drone left on `NEAREST` wins far less (HP `200`: `60%` [55-65%] on the same fresh seeds; not re-measured at `175`). A few fresh-seed Phalanx fights per `400` never settled (`1-2`); re-check Tier III unsettled counts before relying on the Overdrive backstop (roadmap M2.9 2b).
2.  **The Tier I reference dies at Tier II and III (`0%` wins, `100%` hull lost).** Persistent damage plus scrapping punishes a player who takes a contract above their build far harder than today. The Threat Bar (Section 6.0) keeps new runs on Tier I for `10` strikes.
3.  **Loot no longer rewards gear.** Fixed loot removes the snowball, but also makes a well-built drone no richer per strike than a starter drone. Gear pays off only in survival and win rate, not income.
4.  **Hours are unmeasured.** The target is in strikes. Real Workshop time per strike decides how many hours that is.
5.  **Tier I and II farming is unbounded until the Threat Bar ships.** A Tier III-capable build farming Tier II won `100/100` with about `17` Scrap of hull lost against `100` Scrap of loot, and finishes research in about `170-180` strikes. Fixed loot cannot stop that; only the Threat Bar's sliding window does, and it now ships (Section 6.0).
6.  **Tier I plan (decided 2026-12-13, shipped with the Threat Bar).** The second Tier I hostile is deleted for everyone, so Tier I stays clean onboarding at the measured `98%`.
7.  **Wipe salvage and rebuild cost (decided 2026-12-10).** Salvage is capped at `3` parts because a five-drone squad's best parts are most of a Tier III build. The Polymer rebuild price is a guess from Polymer income, not measured in play: the owner found same-tier loot and one-spare saves too soft in testing, so retune with real sessions.
8.  **Sim reference builds shift.** Reference builds (`scripts/sim/reference-builds.json`) are stat sets, not priced builds. After this lands, price them in Credits and re-pick the Tier II and III references as builds a player can afford at that point in a run.

### 6.9 Campaign Map (design only, not built)

> **Status:** designed in M2.5 (owner decisions 2026-12-14). Nothing here is in code; M3 step 2 builds it. Each bullet is tagged **Owner** (chosen on a decision card) or **Proposal** (my reading, still to approve). Numbers marked *placeholder* are set by the sim before they ship (Section 6.9.7).

#### 6.9.1 Run shape
*   **One run is the whole city (Owner).** A run is `3` sectors of `10` layers each, about `30` nodes, about `24` fights, estimated `75-90` minutes at `2-3` minutes per strike (strike cycle unmeasured, Section 6.8.5). Why: gear, Credits and Scrap are run-bound (Section 6.7), and the sim shows a starter drone needs about `14-18` Tier I wins to afford a Tier II build (Section 6.0). A shorter run would need a faster tier ladder or a carry-in bonus, which is a second power curve against Fixed Loot. A wipe still ends the run (Section 6.7.3).
*   `NODES_PER_SECTOR = 10` and `SECTORS_PER_RUN = 3` are tunable constants (*placeholder*), so M3 can shorten the run once the sim says so. Layer `10` of each sector is that sector's Boss; the sector `3` Boss is the Zenith Monolith.
*   **Mid-run resume (Proposal):** the map, position and visited nodes persist with the run state, so closing the app loses nothing. Needs a save key and a schema bump (Locked Baseline: version persisted state).

#### 6.9.2 Node types (Owner: five types, no SOS Signal)
| Node | What it is |
| :--- | :--- |
| **Combat** | A contract fight at the layer's tier (Section 6.9.4). Pays the Section 6.8.2 loot table. |
| **Elite** | A harder fight against Elite enemies with better loot. Enemies, loot and frequency are in Section 6.10.1-6.10.3. |
| **Depot** | An Alien Depot. Repair at full price plus a shop (Section 6.9.3). |
| **Rest** | A cheap repair stop (Section 6.9.3). No loot, no shop. |
| **Boss** | The last layer of a sector. Bosses are in Section 6.10.4. |
*   **SOS Signal is out (Owner):** it was a harder fight with a permanent NPC rescue payoff, and the owner does not want a second variable from NPCs yet. It can return as one more node type once NPC meta-upgrades exist.
*   Combat, Elite and Boss nodes are fights; Rest and Depot are not.

#### 6.9.3 Repair and the Workshop between nodes
*   **Repair is gated (Owner).** The Repair Deck works only at Rest and Depot nodes. Hull damage carries across fights. Gambit programming and part fabrication stay open anywhere in the Workshop. Why: with free repair anywhere every route choice is safe and the map is only a menu; gating repair gives a route a cost. Swapping parts still never heals (Section 6.8.3).
*   **Rest (Owner):** every drone heals up to `REST_FREE_REPAIR_SHARE * maxHp` HP for no Scrap, with `REST_FREE_REPAIR_SHARE = 0.5` (*placeholder*, capped at `maxHp`). The player may then repair the remainder at the Section 6.8.3 price, `0.5` Scrap per HP (Proposal, asked in thread, not on a card).
*   **Depot (Proposal):** repairs any amount at `0.5` Scrap per HP with no free part. Its reason to visit is the shop: run-only Overclock Mods (M3 step 3) and one-off alien parts that need no blueprint (a way to reach gear before its research). Stock, prices and rotation are not designed yet.
*   **Open (Proposal):** Rest and Depot also sell the same repair, so the choice between them is free heal against shop. If playtests show Depots are only visited for the shop, drop the repair there.

#### 6.9.4 Map layout (Owner)
*   **Full branching map, new and random per run (Owner).** Layers of `2-4` nodes each, every node linked to `1-2` nodes in the next layer, seeded like the arena layouts (Section 8.16) so a run is reproducible from its seed.
*   **Fog (Owner):** the player sees the next `VISIBLE_LAYERS_AHEAD = 3` layers (*placeholder*, `3-4` chosen) plus the sector Boss. Beyond that, nodes show as fog. Why: planning a Rest stop against hull loss needs lookahead, but a fully readable map is rigid.
*   **Guaranteed spacing (Owner: guarantee, Proposal: numbers):** every sector holds at least one Rest and one Depot reachable by every path before its Boss. No Rest or Depot in layer `1` of a sector (nothing to repair yet), and no two non-fight nodes in a row on one path. The generator must never produce a path with no Rest or Depot in a sector.

#### 6.9.5 Depth drives the tier (Owner)
*   **One curve:** a node's base tier follows its global layer, replacing `STRIKES_PER_TIER = 10` with `LAYERS_PER_TIER = 8` (*placeholder*): layers `1-8` Tier I, `9-16` Tier II, `17-24` Tier III, `25-30` Tier IV. `threatLevel` stays the single run-bound counter and now counts layers cleared, so `currentTier = min(IV, 1 + floor(threatLevel / LAYERS_PER_TIER))` (Section 6.0). Rest and Depot also count as a layer.
*   **Branches differ by one tier (Owner):** a Combat node on a layer may show the base tier, one tier up or one down, shown on the node before the player commits. Higher tier pays that tier's loot (Section 6.8.2) and costs more hull. The tier is clamped to `I..IV`, and Tier IV is not offered before layer `25` (Proposal: a `+1` branch on layers `22-24` stays Tier III, so no build meets Tier IV earlier). This reproduces the old board's one-tier-lower slot, so a hurt squad can take the safer fight.
*   Tier Is The Only Difficulty Knob (Section 6.0) still holds. Elite and Boss nodes use the layer's base tier as set in Sections 6.10.2 (Elites) and 6.10.4 (Bosses).
*   **The contract board is replaced by the map in a run (Proposal, not asked):** each node is its own contract. Whether rerolling or a pre-run board survives is open for M3.

#### 6.9.6 Failed nodes (Owner for Combat and Elite; Boss in Section 6.10.6)
*   **Decided (Owner, 2026-12-14):** a Combat or Elite node lost with survivors stays uncleared, pays no loot, and keeps the hull damage taken. The player picks another branch on that layer. Why: the map exists for route choice, so a loss reroutes instead of trapping. Risk: the generator must always offer an alternative node on every layer (extend the Section 6.9.4 guarantee), and a retreat from an Elite costs only the missed pick and the hull. Boss nodes follow Section 6.10.6 item 5.
*   **Original options considered (kept for the record):**
Not decided. Today a loss that leaves a drone alive, or a retreat, loses the contract but keeps the run and ticks threat (Section 6.0, 6.7.2). With a map the open options are: the node is cleared with no loot, the player may retry once at a cost, or the player cannot pass the layer. Decide before M3 step 2.

#### 6.9.7 Risks and re-sim (what is not measured)
1.  **The ladder compresses.** Tier steps move from `10` strikes to `8` layers, and `3` layers per sector are Rest, Depot or Boss. A `STRIKES_PER_TIER` of `8` or less produced lockouts in the old model (`72-92%` of wipes forced, Section 6.0). Rest and Depot give no loot, so Elite loot and branch tiers must fill the gap. Re-run the run model with the map.
2.  **Attrition is unmeasured.** Every sim number assumes a fresh hull (Section 6.8.1). With gated repair, fights start damaged. The re-sim must model hull carried over `3-5` fights between stops, per tier.
3.  **Run length vs the mobile pillar.** `75-90` minutes is long for "short on-the-go sessions" (`game_design.md`). Resume (6.9.1) is the mitigation; a wipe late in a run is expensive and is the main retention risk.
4.  **Research pacing in runs.** About `200` strikes (Section 6.8.5) is about `8` clean runs at `24` fights each, and more in practice because wipes end runs early. Restate the target in runs after the re-sim.
5.  **Rest value.** At `3-6` Rest stops per run the free `50%` heal is the main sustain. If Rest is always taken, route choice collapses to "go to Rest"; tune `REST_FREE_REPAIR_SHARE` and the Rest count with the sim, not by feel.

### 6.10 Elites and Bosses (Carrier built, rest design only)

> **Status:** designed in M2.5 (decisions 2026-12-14). Nothing here is in code; M2.9 step 0 builds the enemies and their sim support, M3 step 2 places them on the map (Section 6.9). Each bullet is tagged **Owner** (chosen on a decision card) or **Proposal** (my reading, still to approve). Every number is *placeholder*: no stat, cadence or reward value is set here, and each is fixed by the sim before it ships (Section 6.10.6). Form specialties (M2.5 step 3) are separate and do not depend on this section.

#### 6.10.1 What an Elite is (Owner)
*   **New Elite-only archetypes, not stat variants (Owner).** An Elite is a new `EnemyArchetype` that appears only at Elite nodes, with its own AI role (Section 8.10), model and signature mechanic. Why: a stat multiplier on an existing hostile makes fights longer and nothing else, breaks Tier Is The Only Difficulty Knob (Section 6.0), and repeats the finding that raw stats make Gambits irrelevant (`docs/research/gambit-impact-2026-12.md`).
*   **Two archetypes at launch (Owner):** `CARRIER` and `STALKER`. Why two: one is solved by the third Elite node of a run; one per form would recreate the counter-table risk (roadmap M2.5, "Every Form Has One Specialty"). More Elite-only types can be added later by the same rules.
*   **`CARRIER` (Owner: concept and capped adds; Proposal: details).** A slow support unit with a weak ranged shot (owner, 2026-12-18) that holds back behind its escorts and launches `SCYTHE_DRONE`-class adds from a bay on a fixed cadence until killed.
    *   **Capped (Owner):** at most `CARRIER_MAX_ADDS_ALIVE` adds alive at once (*placeholder*, `3` proposed) and at most `CARRIER_MAX_ADDS_PER_FIGHT` launched in total (*placeholder*). Why: arena crowding on a phone is unmeasured (roadmap M2.5 step 5), and an uncapped spawner can stop a fight from ever settling.
    *   **Adds pay nothing (Proposal):** adds give no kill count toward `squadKills` (Section 6.7.1) and no loot, so a Carrier cannot be farmed.
    *   **Intended answer (Proposal):** kill the Carrier first (Section 7.4 gains a `CARRIER` target-priority option; a dead Carrier launches nothing more, its living adds stay), or sweep the adds with an area form specialty. This gives Shuriken Bladestorm a real target besides a plain Scythe swarm.
*   **`STALKER` (Owner: concept; Proposal: details).** A fast melee hunter that locks one drone and chases it.
    *   **Lock (Proposal):** on first contact it locks the nearest drone and ignores all others until the locked drone dies or withdraws, or `STALKER_LOCK_BREAK_SECONDS` pass without a hit (*placeholder*). The lock is shown on screen as a line from the Stalker to its target before its first strike (visual language of M2.5 step 4).
    *   **Why this design (Proposal):** the Stalker turns a fight into a damage race on one drone while the rest of the squad hits it freely. The answer is a Gambit that moves or covers the locked drone, or a squad that out-damages it. It is the opposite of the Carrier (kill priority vs time pressure), which is why this pair gives variety.
    *   **Lock target (Owner):** the lowest-HP living drone at contact, over the nearest-drone option I recommended. Consequence: with gated repair a hurt squad draws the lock onto its weakest drone, so the Stalker punishes attrition and the sim must test it at carried-over hull (Section 6.10.6). Challenge on record: lowest-HP is harder to read on screen, so the lock line (above) is mandatory, not optional.
*   **Phalanx shield is a separate change.** The missing Phalanx projected shield (Section 7.4) is a separate Phalanx change that the Disc Shield Breaker specialty needs. It is not part of the Elite roster, and neither Elite replaces it. **Decided (Owner, 2026-12-14): build it** in M2.9 so Disc Shield Breaker keeps the Phalanx as prey. Risk: it changes Tier III, where Phalanx fights are the main killer (Section 6.3); gate it with a fresh-seed sim before it ships, and re-check the Warden-first setting (Section 7.4).

##### 6.10.1a Carrier as built (M2.9 step 0, PR A)
*   **Template (`ENEMY_TEMPLATES.CARRIER`, all *placeholder*):** `200` HP, no shield, armor `4` (`UNARMORED`), `100` max speed, weight `300`, radius `24`, and a weak ranged shot (`baseDamage 6`, owner choice 2026-12-18 over the unarmed concept; fires on the shared tier fire cadence like any Zenith ranged unit, damage scaled by the tier row). Tier scaling (`hpMult`) applies as for every hostile (Section 6.3).
*   **Movement (`ARCHETYPE_AI.CARRIER`):** holds a `260-340` px band from its target: backs off at `0.8` speed inside the band, advances at `0.5` outside it, sways sideways inside it. It does not seek cover or escorts explicitly; the band keeps it behind escorts that close in.
*   **Bay (`WaveManagerService.advanceCarrierBays`):** first launch `3 s` after spawn, then one `SCYTHE_DRONE` add every `5 s`, spawned `30` px from the Carrier. At most `3` adds of one Carrier alive and `6` launched per fight; when capped the timer holds at the threshold, so a freed slot launches on the next tick. A Carrier killed in a tick launches nothing that tick and its living adds stay.
*   **Adds pay nothing:** an add carries `carrierParentId`; kills of it do not increase `telemetry.kills`, so no Zenith Data (`ZENITH_DATA_PER_KILL`, 6.7.1). Adds still block wave clear until dead, so the caps also bound fight length.
*   **Target priority:** `CARRIER` is a legal `targetPriority` (Section 7.4: sim files and saves accept it) but the Workshop selector does not list it until Elite nodes exist (M3), so players are not offered a priority for an enemy they cannot meet.
*   **Not built yet:** placement in contracts (Elite nodes are M3), Elite loot, and the per-form specialty effects. The Carrier appears in no generated contract; the sim reaches it through `whatIf.wavePlans`.

*   **First measurement (2026-12-18, placeholder numbers above, NOT a gate pass).** Setup: one wave `[CARRIER, primary, GUARDIAN_UNIT]` per contract through `whatIf.wavePlans`, fresh hull (not the owner's `60%` carried hull), fights to settlement, `100` runs per cell, seed offset `1000`, enemy mix from the contract generator, Wilson 95%. Each tier's own reference build: Tier I starter kit `4%` [2-10%] (target: beatable at a margin below a Tier I Combat node); Tier II reference `63%` [53-72%] (target `55-70%`, lower bound just under); Tier III reference `100%` [96-100%] (target `55-70%`). Raw output: project file `carrier-elite/sim-results.txt`. Reading: with three hostiles in one wave the same Elite composition is a wall at Tier I and a walkover at Tier III, so one fixed composition cannot hit the target at every tier. The Carrier's own stats are not the lever; escort count and escort type per tier are. Tier IV and the carried-hull start are not measured yet. **Second measurement (owner chose escorts scaled by tier, 2026-12-18; same setup otherwise):** Tier I Carrier alone, Tier II Carrier plus the contract's primary, Tier III Carrier plus primary plus Guardian. Each tier's own reference build: Tier I starter kit `100%` [96-100%], Tier II `96%` [90-98%], Tier III `100%` [96-100%]; all far above the `55-70%` target (project file `carrier-elite/sim-results-scaled-escorts.txt`). Reading: the first run's `4%` at Tier I came from the two Guardian escorts, not the Carrier. The placeholder Carrier is nearly harmless (unarmed, `3` adds alive at most), so escort count alone cannot reach the target; the Carrier's own pressure (add cap, cadence, HP) is the lever and is an open balance choice for the owner. **Third measurement (owner chose add pressure then HP, 2026-12-18; seed offset `0`, scaled escorts, `100` runs per cell, NOT confirmed on offset `1000`):** each row lists Tier I starter, Tier II, Tier III win rates. A (`5` adds alive, `3 s` cadence, `220` HP): `100%`, `97%`, `100%`. B (A plus `500` HP): `98%`, `90%`, `99%`. C (`6` alive, `2 s`, `900` HP, `12` per fight): `24%` [17-33%], `6%` [3-12%], `67%` [57-75%]. Raw: `carrier-elite/sim-cand*.txt`. Reading: there is a cliff between B and C, and C only lands inside the target at Tier III; the same Carrier is a wall below it because the reference builds differ by tier and Carrier numbers are not per-tier (Tier Is The Only Difficulty Knob). Superseded by the weak-shot choice below.

*   **Fourth measurement (owner chose "give the Carrier a weak shot", 2026-12-18; scaled escorts, `3` alive, `5 s` cadence; Tier I starter, Tier II, Tier III wins):** D (`4` damage, `220` HP) `99%`, `98%`, `100%`; E (`12` damage, `400` HP, offset `0`) `68%` [58-76%], `64%` [54-73%], `87%` [79-92%]; F (`16` damage, `500` HP) `25%`, `32%`, `56%` [46-65%]. E is shipped as the placeholder and **confirmed on offset `1000`: `59%` [49-68%], `48%` [38-58%], `83%` [74-89%]**. Verdict: **not a gate pass.** Tier I is inside the `55-70%` target, Tier II fell below it on unseen fights, and Tier III stays well above it, so the Elite still needs a tier-aware knob or an Elite-specific Tier III composition. Fresh hull, not the `60%` carried hull. Raw: `carrier-elite/sim-cand*.txt`.

##### 6.10.1b Stalker as built (M2.9 step 0, PR B)
*   **Template (`ENEMY_TEMPLATES.STALKER`, all *placeholder*):** `160` HP, no shield, armor `3` (`UNARMORED`), `8%` evasion, `250` max speed, acceleration `220`, weight `90`, radius `14`. Melee only: `baseDamage 12` (`SLASHING`) is the claw damage, scaled by the tier damage row like every hostile. It fires no projectile.
*   **Lock (`resolveStalkerLock`):** at first contact it locks the **lowest-HP living drone it detects** (ties go to the nearest; owner decision 2026-12-14). While locked it sees only that drone, even when others are nearer or the locked drone leaves its sensor fan. The lock ends when the drone dies or withdraws, or when `STALKER_LOCK_BREAK_SECONDS = 8` pass without a landed claw; it then locks anew (possibly the same drone, with a fresh timer). Evaded and negated claws do not count as landed.
*   **Behaviour:** charges its target head-on at full speed. Within `STALKER_CLAW_RANGE = 34` (centre to centre) and off its `STALKER_CLAW_COOLDOWN_SECONDS = 1` cooldown it marks a claw, resolved in Phase 2c through the shared damage pipeline (immunity, evasion, shield, armor, telemetry), so Shield Flare and evasion answer it like any hit. Overdrive scales the claw.
*   **Lock line:** an always-on red line (`STALKER_LOCK_HEX 0xff2d55`, hostile hue per 8.19.3) from the Stalker to its locked drone, drawn from a pooled object (8.20), independent of the tactical-overlay toggle. Why: the passive player learns who is hunted only from this line.
*   **Target priority:** `STALKER` is a legal `targetPriority` (sim files and saves); the Workshop selector does not list it until Elite nodes exist (M3).
*   **Tuned measurement (owner: "tune them separately to fit all tiers", 2026-12-18; supersedes the first measurement below):** `280` HP, `16` claw damage, `1 s` claw cooldown. Setup: scaled escorts (Tier I Stalker alone, Tier II plus the primary, Tier III plus primary plus Phalanx), one drone, fresh hull, `100` runs per cell, **confirmed on unseen fights (seed offset `1000`): Tier I starter `58%`, Tier II `63%` [53-72%], Tier III `100%` [96-100%]** (Tier I and II inside `55-70%`, Tier III not). From the owner's `60%` carried hull (`--startHull 0.6`, offset `0`) the same numbers give `29%`, `28%`, `95%`. An extreme Stalker (`700` HP, `30` damage, `0.8 s` claw) from `60%` hull gives `0%`, `1%`, `42%`. Reading: the Tier III reference is about `2.5x` stronger than the Tier I and II references, so no single Stalker row fits all three tiers, even from carried hull; Tier III needs a steeper Elite stat row, which is an owner decision. The lock rule still is not exercised (solo drone). Raw: `stalker-elite/sim-*.txt`.
*   **First measurement (2026-12-18, placeholder numbers, NOT a gate pass):** one wave per contract through `whatIf.wavePlans` with the owner's scaled escorts (Tier I Stalker alone, Tier II Stalker plus the primary, Tier III Stalker plus primary plus Guardian), one drone, fresh hull, `100` runs per cell, seed offset `0` (not confirmed on offset `1000`), Wilson 95%: Tier I starter kit `92%` [85-96%], Tier II reference `86%` [78-91%], Tier III reference `100%` [96-100%], against the `55-70%` target. Hull lost `51%`, `56%`, `31%`: the Stalker hurts but dies fast. Reading: with a solo drone the lock is trivial (there is only one drone to lock), so these numbers do not exercise the lock-on-weakest rule; squad contracts and carried hull are not measured. Raw: project file `carrier-elite/stalker-sim-offset0.txt`.

##### 6.10.1c Elite tuning from carried hull (owner, 2026-12-18)
Owner decisions: tune each Elite separately to fit every tier, and make the Tier III Elite node bigger instead of adding a stat knob. Every number is still a placeholder. **The protocol is the one 6.10.6 sets: `--startHull 0.6` (carried-over hull), seed offset `1000` (not used while tuning), `100` runs per cell, Wilson 95%, one drone, enemy mix from the generator.** The earlier fresh-hull fits in 6.10.1a, 6.10.1b and 6.10.6 are superseded: from `60%` hull the same Carrier won only `16%`, `10%`, `7%` and the same Stalker `29%`, `28%`, `95%`.
*   **Node compositions (Tier I / II / III, `P` = the contract's primary):** Carrier `[Carrier]`, `[Carrier, P]`, `[Carrier, P, Phalanx]`; Stalker `[Stalker]`, `[Stalker, P]`, and at Tier III two waves `[Stalker, P, Phalanx]` then `[P, EMP Warden]`. The Stalker's Tier III node is the bigger node; other two-wave variants measured (offset `0`, `60%` hull): wave two `[P, Guardian]` `58%`, `[P, EMP Warden]` `61%`, `[P, Phalanx, EMP Warden]` `26%`, `[P]` `94%`, so the Tier III result is sensitive to wave two.
*   **Stats:** Carrier `200` HP, `6` shot damage; Stalker `160` HP, `12` claw damage. Other values unchanged.
*   **Confirmed result (win rate, Wilson 95%; Tier I starter kit, Tier II reference, Tier III reference):** Carrier `63%`, `52%` [42-62%], `64%` [54-73%]. Stalker `71%`, `52%` [42-62%], `67%` [57-75%]. Raw: project file folder `elite-tuning/`.
*   **Verdict: close, not a strict gate pass.** The point estimate is inside `55-70%` at Tier III for both and at Tier I for the Carrier; Tier II sits at `52%` for both, and the lower Wilson bounds of Tier II (`42%`) and Tier I Stalker (`71%`, above the band) fall outside the range the rule asks for. Tier I Elites are rare (never on layers `1-2`), so the Tier I overshoot matters least. Not measured: squads (the Stalker lock rule needs more than one drone), Tier IV, and the carried hull other than `60%`.

#### 6.10.2 Elite node (Owner)
*   **Same tier, 1 Elite plus escorts (Owner).** An Elite node uses the layer's base tier and its stat rows unchanged (Section 6.3, 6.9.5). Its composition is `1` Elite plus `1-2` normal hostiles of that tier (*placeholder*), in the Section 6.4 wave system. The difficulty comes from the Elite's mechanic, not a new stat line, so no Tier row is added and Tier Is The Only Difficulty Knob holds.
*   **Frequency (Owner):** `ELITES_PER_SECTOR = 2-3` (*placeholder*), about `6-9` per run. They never appear on layers `1-2` of a sector (Proposal) and never on every path of a layer, so every Elite can be skipped (Owner: always avoidable). Why: an unavoidable Elite is a gate, not a choice.
*   **Beatability is a gate, not a hope (Proposal):** the sim must show the tier's reference build beats an Elite node at a rate set in Section 6.10.6 at its own tier. The measured Tier IV cliff (Section 6.3: Tungsten wins `0/50` Phalanx contracts) means an Elite node there can be a trap rather than a risk. Do not ship an Elite whose Tier I node the starter kit cannot win at a stated margin below a Tier I Combat node.

#### 6.10.3 Elite and Boss rewards (Owner)
*   **Elite pays a part pick plus bonus currency (Owner).** On a win the player sees `3` parts at the node's tier and takes `1`, plus a fixed Credits and Scrap bonus (`ELITE_LOOT_MULTIPLE` times the Section 6.8.2 table, *placeholder*). Why: a pick keeps loot predictable (Fixed Loot, Section 6.2) and makes the reward a build decision instead of a dice roll.
*   **Picks show their rolls (Proposal).** If M3 step 4 gives dropped parts a condition (`Scavenged` to `Zenith-Tech`), the three offered parts show their condition before the choice. This reconciles the pick with the instanced-drop plan in the roadmap.
*   **Only researched blueprints are offered (Owner).** The `3` offered parts come from blueprints the player already owns (Section 6.7 Blueprints License). Why: keeps the research pacing target (about `200` strikes, Section 6.8.5) intact; an Elite part that bypasses or grants research would add a second unlock route the pacing model does not cover. Trade-off: Elites never preview research-locked gear.
*   **Zenith Data (Proposal):** `ZENITH_DATA_PER_ELITE` and `ZENITH_DATA_PER_BOSS` (*placeholder*) are added to the Section 6.7.1 income on a win. The Boss bonus is the larger, because Zenith Data is the only reward that survives a wipe.
*   **Sector Boss pays a better pick plus Zenith Data, with no heal (Owner).** The pick is `3` parts at one tier above the Boss node's tier, clamped to Tier IV (Proposal). Beating a Boss does not heal the squad: hull carries into the next sector and Rest stops still matter (Section 6.9.3). Full repair at the sector gate was rejected because it resets attrition every `10` layers and weakens gated repair.

#### 6.10.4 Sector Bosses (Owner: unique boss per sector)
*   **Three unique bosses (Owner).** Each has its own AI, model and arena set-up, and each tests one skill. They sit on layer `10`, `20` and `30` of the map (Section 6.9.1) and use the layer's base tier (Section 6.9.5), so the Sector `1` Boss is Tier II, Sector `2` Tier III, and Sector `3` Tier IV.
*   **Slums Warlord (Owner: concept; Proposal: details).** Tests focus and mobility: a fast, armored duelist leading escorts. It dodges and re-engages instead of holding a line, so a build that cannot pin or follow it loses time. Nothing about it needs a new status system.
*   **Foundry Colossus (Owner: concept; Proposal: details).** Tests armor handling: a large unit wearing plating that must be stripped before it takes full damage. The answer is anti-armor builds (Dagger's armor penetration, a shield-strip action) or sustained damage. **Plating is `3-4` discrete plates (Owner, *placeholder* count)**, each with its own HP and shown broken on the model. Why: the game is passive and a drone is about `30 px`, so stripping progress must be visible on the boss; an armor bar was rejected as invisible. Cost: per-plate targeting and model parts, and it must fit the model rules of roadmap M2.8.
*   **Zenith Monolith (Owner: concept; Proposal: details).** The final exam: a phased boss that combines the earlier tests (a shield core, adds and pulse attacks) on the Tier IV rows. Its Zenith shield is the one `game_design.md` §7 says the Energy/Plasma blade ignores, which makes the Ion-Edge plasma blade a real answer here.
*   **Phases (Proposal):** a boss changes behavior at fixed HP thresholds (`2` phases for Warlord and Colossus, `3` for the Monolith, *placeholder*). A phase change is a telegraphed behavior change, never invulnerability, and never a fresh health bar. Why: invulnerable or time-gated phases are what stall settlement, and the Overdrive backstop (Section 6.6) was tuned for ordinary fights.
*   **Escorts (Proposal):** each boss fights beside `1-2` normal hostiles of its tier, so a boss fight is a squad fight, not a duel.
*   **Cost (Owner chose the expensive option):** three bespoke bosses are three AIs, three models and three sim gates. M2.9 builds them in the order Warlord, Colossus, Monolith, and each ships only once it passes the Section 6.10.6 gate.

#### 6.10.5 Tuning constants (all *placeholder*)
`CARRIER_MAX_ADDS_ALIVE`, `CARRIER_MAX_ADDS_PER_FIGHT`, `STALKER_LOCK_BREAK_SECONDS`, `ELITES_PER_SECTOR`, `ELITE_ESCORT_COUNT`, `ELITE_LOOT_MULTIPLE`, `ZENITH_DATA_PER_ELITE`, `ZENITH_DATA_PER_BOSS`, boss phase thresholds, plus every Elite and Boss stat row. None is set here. Add them to the machine-checked constants table when built.

#### 6.10.6 Risks and the sim gate (what is not measured)
1.  **Nothing here is measured.** No win rate, hull loss or loot value exists for an Elite or a Boss. Each ships only if the sim (`npm run sim`, fresh run, `100+` runs per cell, Wilson 95%, enemy mix from the contract generator) shows the tier's reference build beats it at the owner's targets, and that no single form-and-Gambit pair wins more than half of its contracts (the existing Breadth rule). **Targets (Owner, 2026-12-14):** Elite nodes `55-70%` and Boss nodes `40-60%` pooled win rate (lower Wilson bound inside the range), measured from carried-over hull of about `60%` at the node (item 2), not a fresh hull. Why: an Elite must be riskier than a Combat node (gate `70%+`, Section 6.3) to be a gamble, and a Boss must be beatable on its one retry. These are targets for the sim to confirm; nothing is measured. The `60%` hull start is the owner's working figure (2026-12-14), matching `3-5` fights between stops (Section 6.9.7); the attrition re-sim may replace it.
2.  **Attrition decides Elite value.** With gated repair (Section 6.9.7), a hurt squad fights an Elite node at `50-70%` hull. A build that wins at full hull may lose at carried hull. The sim must run Elite and Boss nodes from carried-over hull, not a fresh one.
3.  **Loot may break the economy.** `6-9` part picks per run is a new part supply against the Section 6.8 economy. Re-run the run model with picks before fixing `ELITE_LOOT_MULTIPLE`; Elites must not make Rest and Depot skippable.
4.  **Spawner and boss performance.** A Carrier with escorts, adds and special effects is the worst case for the unmeasured phone budget (roadmap M2.5 step 5). Measure it before the cap is raised.
5.  **Boss failure (Owner, see below).** A lost or retreated Boss node is not cleared and blocks the path. After repair the player may retry once; a second loss with surviving drones ends the run as a wipe (Section 6.7.3). Why: a boss must be a wall with no skip, but an unlimited retry loop is a grind check. Risk: the first Boss is Tier II at layer `10`, so a weak build can lose a run there; the beatability gate (item 1) is the guard. Section 6.9.6 stays open for ordinary Combat and Elite nodes.
6.  **Three bosses are a large build.** If M2.9 cannot afford all three, the cut order is Warlord, then Colossus; the Monolith is required because the run ends on it.

7\. Movement & Physics Logic (The Base AI & Gambit Overrides)
-------------------------------------------------------------

The Drone AI evaluates player-programmed Gambit Slots on top of an underlying "Hidden Default" State Machine.

*   **Default Logic Loop:** `PATROLLING` (Target = null) -> `PURSUING`/`SHOOTING` (LOS CLEAR) -> `STRIKING` (IN MELEE RANGE + STRIKE SPEED) -> `ORBITING` (POST-HIT DEFLECTION) -> `SEARCHING` (LOS LOST).
*   **Evaluation Cadence:** When no Gambit override is actively committing, the drone checks its priority-ordered Gambit slots every `effectiveReactionTime` seconds.
*   **Single-Charge Commit & Cooldown:** When a Gambit trigger evaluates true and the action is off cooldown with `currentEnergy >= energyCost`, `energyCost` is deducted **once** upon activation, the action commits for its `duration`, and enters its per-action `cooldown`.
*   **Action Fallbacks:** If a trigger matches, but energy is insufficient or the action is on cooldown, the evaluator skips that slot and checks the next slot. If none execute, control reverts to the Hidden Default State Machine.

### 7.1 Triggers (IF Components)

Every trigger evaluates to a boolean (`true` / `false`). Sensor-gated triggers require the corresponding sensor equipped in the Workshop.

*   **trig_target_acquired** (Tactical: _Target: Acquired_)
    *   **reqSensor:** None (Baseline)
    *   **logic:** Returns true if any enemy is within effective sensor lock range.
*   **trig_self_hull_critical** (Tactical: _Self: Hull Critical_)
    *   **reqSensor:** None (Internal)
    *   **logic:** Returns true if `currentHp / maxHp <= 0.30`.
*   **trig_incoming_fire** (Tactical: _Self: Incoming Fire_)
    *   **reqSensor:** Thermal/Lidar Matrix
    *   **logic:** Returns true if an enemy projectile within `sensorRange` is moving toward the drone (`dot(projDir, toDrone) > 0.8`).
*   **trig_enemy_vulnerable** (Tactical: _Enemy: Vulnerable_)
    *   **reqSensor:** Thermal/Lidar Matrix
    *   **logic:** Returns true if target `state === 'STUNNED'` OR `shields <= 0`.
*   **trig_enemy_charging** (Tactical: _Enemy: Charging_)
    *   **reqSensor:** EM Scanner
    *   **logic:** Returns true if target's retaliation cooldown is within `0.5s` of firing or pulsing.
*   **trig_enemy_shielded** (Tactical: _Enemy: Shield Active_)
    *   **reqSensor:** EM Scanner
    *   **logic:** Returns true if `target.shields > 0`.
*   **trig_flank_exposed** (Tactical: _Tactical: Flank Exposed_)
    *   **reqSensor:** Terahertz Array
    *   **logic:** Returns true if target is facing away from the drone (`dot(toDrone, targetForward) < 0`).
*   **trig_ally_critical** (Tactical: _Ally: Critical_)
    *   **reqSensor:** Radar Array
    *   **logic:** Returns true if any other active allied drone has `currentHp / maxHp < 0.30`.

### 7.2 Actions (THEN Components)

Actions override Base AI steering or grant defensive status effects upon activation:

| Action ID | Designation | Energy Cost | Duration | Cooldown | Tactical Behavior |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `act_hit_and_run` | Execute: Hit & Run | 8 | 1.5s | 2.5s | Pursues target at `1.25x` maxSpeed and enables extended post-hit whip-turn (`155u` / `0.65s`). |
| `act_kinetic_ram` | Execute: Kinetic Ram | 30 | 1.8s | 4.0s | Charges directly at target at `1.35x` maxSpeed and enters `STRIKING` when in melee range. |
| `act_piercing_dash` | Execute: Piercing Dash | 35 | 1.0s | 5.0s | Charges through target at `1.50x` maxSpeed without post-hit deflection, gaining `+100%` crit chance and `100%` armor ignore on the pass-through strike. **Dagger chassis only** (`requiredFormId = form-dagger`): on any other chassis the rule is skipped, like a rule whose sensor is missing. |
| `act_flank_maneuver` | Execute: Flank Maneuver | 15 | 1.5s | 3.5s | Steers at `1.15x` maxSpeed to a point `100u` behind target's facing vector (clamped to arena). |
| `act_take_cover` | Execute: Take Cover | 10 | 2.0s | 4.0s | Finds nearest AABB obstacle and moves at `1.10x` maxSpeed to an offset corner breaking target LOS; holds position (`desiredVelocity = {0, 0}`) once within `COVER_ARRIVAL_RADIUS = 12` to prevent overshoot oscillation. |
| `act_evasive_orbit` | Execute: Evasive Orbit | 8 | 1.8s | 3.0s | Orbits target at `1.15x` maxSpeed and `~130u` radius with sinusoidal weave and grants `+0.25` evasion bonus (max `0.75`). |
| `act_intercept_target` | Execute: Intercept | 6 | 1.5s | 2.5s | Steers at `1.15x` maxSpeed toward predicted target trajectory (`pos + vel * clamp(dist / maxSpeed, 0.1, 1.0)`). |
| `act_shield_flare` | Execute: Shield Flare | 40 | 1.5s | 6.0s | Grants `1.5s` `damageImmunityTimer` (blocks all incoming damage and EMP stun) while Base AI steers normally. |
| `act_focus_master_target` | Execute: Focus Fire | 0 | 1.5s | 2.0s | Valid only for `SLAVE` when linked `MASTER` has an active target. Performs `iffAccuracy` roll (`0.5s` glitch + nearest-enemy fallback on failure) and pursues at `1.15x` maxSpeed. Skips to next Gambit slot on `SOLO`/`MASTER` or if Master has no lock. |


### 7.4 Target Priority (Workshop Setting)

Each player drone has one setting, `targetPriority`: `NEAREST` (default) or one `EnemyArchetype` (`EMP_WARDEN`, `SCYTHE_DRONE`, `GUARDIAN_UNIT`, `PHALANX_TANK`, `CARRIER`, `STALKER`). It is not a Gambit and uses no processor slot.

*   **Rule:** `SensorService.getEnemiesInRadar` builds the detected list (stealth-adjusted range, FOV, LOS, unchanged) sorted nearest-first. For a `PLAYER` drone with a priority other than `NEAREST`, hostiles of that archetype move to the front (stable partition), so the engine's lock `candidates[0]` is the nearest hostile of the preferred archetype. If none is detected, the list is unchanged and the drone locks the nearest hostile. Enemy sensors ignore the setting. No new formula or constant is involved.
*   **Persistence:** stored per drone as `Shuriken.targetPriority`. A missing or unrecognized value is read as `NEAREST` by workshop migration (`migrateWorkshopSnapshot`), so `SAVE_SCHEMA_VERSION` does not change.
*   **UI:** a "Target first" selector on the Rogue OS (Gambits) screen, above the rule list.
*   **Measured value (Tier III reference, fresh run, `200` runs per cell, Wilson 95%, same seeds per row):**

    | Setting | Win | Any death | Phalanx / Warden / Scythe contracts |
    |---|---|---|---|
    | `NEAREST` | `33%` [27-40%] | `67%` | `0/100`, `21/50`, `45/50` |
    | `EMP_WARDEN` first | `46%` [39-52%] | `55%` | `0/100`, `42/50`, `49/50` |
    | `PHALANX_TANK` first | `28%` [22-35%] | `72%` | `0/100`, `11/50`, `45/50` |

    Warden-first wins because the Warden stuns and its Arc Lash hits stunned drones twice as hard. Phalanx-first is worse than nearest-first: the Phalanx has no ally shield in code (it only body-blocks as a screen), so locking the highest-effective-HP hostile first wastes the drone's HP budget. Any "Phalanx projects a shield" behavior in the M2.9 step 5 plan needs to be built before `PHALANX_TANK` first has a use.

8\. 3D Isometric Combat Arena: Spatial Mechanics & Math
-------------------------------------------------------

This section defines the math, coordinate projection, and spatial logic for the real-time combat arena, rendered as a lazy-loaded Three.js 3/4 isometric diorama on top of the pure 2D/Z simulation plane (`800x800`).

### 8.1 Camera & 3D Isometric Diorama Mapping

The simulation runs in continuous arena coordinates `(x, y) ∈ [0, 800] × [0, 800]` with elevation `z >= 0`. The Three.js renderer maps simulation coordinates 1:1 into a centered right-handed world (`WORLD_HALF_SIZE = 400`):

*   **World Transform:** `worldX = sim.x - 400`, `worldY = sim.z`, `worldZ = sim.y - 400` (floor plane at `worldY = 0`, obstacles extruded vertically to `zHeight`).
*   **Orthographic Camera Modes (`CAM: ISO / TOP`):**
    *   **`ISO` (Default):** Oblique 3/4 isometric preset at `(155, 540, 540)` looking at `(0, 0, 0)` with `ISO_FRUSTUM_HALF_SIZE = 525` (~15° yaw, ~45° pitch), filling `375x812` mobile viewports while showing full extruded monolith depth.
    *   **`TOP`:** Strict tactical overhead preset at `(0, 860, 2.0)` looking at `(0, 0, 0)` with `TOP_FRUSTUM_HALF_SIZE = 450`.
    *   Camera toggles interpolate smoothly via exponential damping (`TRANSITION_LERP_SPEED = 9.0`).

### 8.2 Unit Visual Rigs & Depth Rendering

Hardware depth buffering replaces manual 2D Y-sorting. Every unit uses a standardized hybrid `UnitVisualRig` (`root`, `spinGroup`, `coreMesh`, `shieldMesh`, `trailAnchor`, `roleRingMesh`, `chaosRingMesh`, `shadowMesh`):

*   **Ground Shadow:** Anchored dynamically at `worldY = 0.6` directly beneath `(worldX, worldZ)` while the chassis hovers at `worldY = elevation + hoverBob`.
*   **Kinetic Animation & FPV Strike Feel:** Player spinning chassis rotate proportionally to `PLAYER_BASE_SPIN_RAD_PER_SEC + speed * PLAYER_SPEED_SPIN_FACTOR`. `spinGroup` uses `'XZY'` rotation order so world-space FPV tilt sits cleanly over local spin: player drones dive-pitch into velocity up to `MAX_VELOCITY_TILT_RAD = 0.61` (~35°, with `STRIKE_DIVE_PITCH_BOOST = 1.25` during `STRIKING`/Gambits, capped at `0.61`; enemies cap at `ENEMY_MAX_TILT_RAD = 0.28`) and bank laterally into high-G turns up to `MAX_TURN_BANK_RAD = 0.61` (~35°, driven by centripetal lateral acceleration over elapsed simulation time against `TURN_BANK_ACCEL_REF = 900` so `1X` and `2X` speeds bank identically, exponentially damped at `FPV_TILT_LERP_SPEED = 14.0`). Units droop downward during `REBOOTING`/`STUNNED`, and ghost to `WITHDRAWN_OPACITY = 0.28` upon extraction.
*   **FPV Strike VFX & Micro Hit-Stop (Zero Floating Damage Numbers):** Player velocity ribbon trails widen and brighten dynamically with speed, `STRIKING`, and active Gambits (`TRAIL_STRIKE_WIDTH_MULT = 1.65`, `TRAIL_SPEED_WIDTH_BOOST = 0.45`, opacity `0.44` to `0.82`, capped at `0.92`), then scale by the equipped engine's exhaust preset (see Engine Exhaust Presets below). Connected melee hits spawn a dual-layer additive 3D crescent slash-arc mesh (`SLASH_ARC_DURATION = 0.19s`) aligned with impact velocity across the struck target. Critical hits and full `act_kinetic_ram` strikes (never low-speed Glancing Blows) trigger a presentation-only `35ms` micro hit-stop (`HIT_STOP_DURATION_SECONDS = 0.035`, `HIT_STOP_COOLDOWN_SECONDS = 0.25`) evaluated per simulation step in `CombatArenaComponent` so `2X` speed halts immediately before step 2, freezes timers/VFX/trails while paused, and resets `ArenaVfxService` cleanly on encounter reset. Floating damage numbers remain strictly disabled.
*   **Engine Exhaust Presets (presentation only):** The ribbon buffer holds `TRAIL_POINTS = 26` points. Each engine maps by part id to a preset (`ARENA_3D_CONFIG.VFX.EXHAUST_PROFILES`) that caps the ribbon length and scales the speed-driven width and opacity: `trailLength = min(TRAIL_POINTS, lengthPoints)`, `halfWidth = TRAIL_WIDTH_PLAYER * 0.5 * widthScale * widthMult`, `opacity = min(0.92, baseOpacity * opacityMult)`.

    | Preset | Engine | `lengthPoints` | `widthMult` | `opacityMult` |
    | :--- | :--- | :--- | :--- | :--- |
    | `standard` | Drifter (and fallback) | 18 | 1.00 | 1.00 |
    | `heavy` | Hauler | 10 | 1.45 | 0.70 |
    | `overdrive` | Screamer | 26 | 1.25 | 1.25 |
    | `baffled` | Ghost | 8 | 0.60 | 0.35 |

    Enemies always use `standard`. The preset changes only rendering; stealth math is unchanged.
*   **Player Chassis Materials & Budget:** Every player form is built from four material slots: `face` (dark gunmetal plates, `PALETTE.CHASSIS.FACE_HEX`), `edge` (bevels and trim, color/metalness/roughness from `PALETTE.HULL_FINISHES[hullFinish]`), `glow` (Blade damage-type accent at `GLOW_EMISSIVE_INTENSITY = 1.6`, or `DIM_GLOW_EMISSIVE_INTENSITY = 0.15` for non-glowing blades), and `grip` (matte dark). `face` and `edge` reflect one shared procedural equirect studio map (`ENV_MAP_INTENSITY = 0.9`) that rig disposal never frees. `face` and `edge` share the reflection map through a reference count: the last disposed rig disposes it, which frees each renderer's PMREM copy. Turning a chassis translucent (`WITHDRAWN`) sets `material.needsUpdate` because three.js bakes opacity mode into the shader. `coreMesh` keeps the squad-role color and the hit-flash state and is not one of the four slots. Limits, all enforced by `unit-mesh-factory.service.spec.ts`: the whole rig (chassis, core, shield dome, role/chaos/immunity rings, shadow) stays at or below `MAX_TRIANGLES = 3000` triangles in the worst case (shielded Leader); at most `MAX_MATERIAL_SLOTS = 4` chassis materials; every chassis vertex within `MAX_EXTENT_RADIUS_MULT = 1.3` x visual radius, inside the Follower ring (`1.32x`) and shield dome (`1.48x`).
*   **Floor Clearance:** At build, each rig measures its tilted bounds in the wreck pose (`WRECK_PITCH_RAD = 0.45`, `WRECK_ROLL_RAD = 0.55`) and the power-down pose (`POWER_DOWN_PITCH_RAD = 0.42`, `STUN_ROLL_JITTER_RAD = 0.12`) and stores `floorClearance = max(0, -minY) + FLOOR_CLEARANCE_MARGIN` (`0.5`). Wrecks sit at `max(WRECK_ELEVATION, floorClearance.wreck)` and powered-down units at `max(4, elevation - POWER_DOWN_DROOP_Y, floorClearance.poweredDown)`, so no chassis sinks through the floor. Part-to-look mapping lives in `PART_VISUALS` (`docs/game_design.md` §9.1).
        

### 8.3 AI Movement Behaviors

All movement uses smooth acceleration toward a target velocity. The acceleration factor prevents instant direction changes and creates inertia. Normal movement is deterministic (zero unseeded RNG; only `chaosTimer > 0` Chaos Mode applies angular jitter).

**Ownership Boundary (Base AI vs. Gambits):** Base AI owns fluid spatial movement (curved approach/retreat arcs, center-biased patrol sweeps, obstacle carving, and squad separation via `SteeringService`). Reactive tactics (`act_evasive_orbit`, `act_take_cover`, `act_flank_maneuver`, `act_shield_flare`, and `act_focus_master_target`) remain strictly owned by sensor-gated Gambits in `RoutineService`.

**Deterministic Entity Handedness:** Each entity derives a stable sign `handedness = getEntityHandedness(entity.id) ∈ {+1, -1}` from a deterministic char-code hash of `entity.id`. Handedness governs default orbit/pursuit curve direction and Context Steering symmetry tie-breaking.

**Obstacle Avoidance (16-Direction Context Steering):** Vision (finding targets) and Navigation (avoiding walls, cover, and allies) are separated. `SteeringService` evaluates a 16-direction Interest vs. Danger map every tick (see Section 8.4).

**Curved Pursuit (Base AI `PURSUING`):** Moves toward a visible target entity (using Corner Navigation if an obstacle blocks LOS). Requires active sensor lock. When `entity.type === 'PLAYER'` and LOS is clear, `PURSUING` blends a tangential curve vector $\hat{\mathbf{t}}$ (preserving the current velocity's tangent side when $|\hat{\mathbf{v}} \cdot \hat{\mathbf{t}}| > 0.15$, otherwise `handedness`) with `curveFactor`:
*   `PURSUIT_STRAIGHTEN_DISTANCE = 90`, `PURSUIT_CURVE_FULL_DISTANCE = 260`, `PURSUIT_CURVE_MAX_BLEND = 0.42`.
*   `curveFactor = clamp((dist - 90) / (260 - 90), 0, 1) * 0.42`.
*   The drone curves into a flanking approach at long range (`>= 260` units) and straightens onto the direct strike line inside `90` units.

**Fighting (Combat Engagement):** Triggered when in `meleeRange`, at strike velocity (`>= 40%` topSpeed), and with clear LOS.

**Center-Biased Patrol (Idle Navigation):** When no target is known, the unit sweeps a deterministic 5-point star around the arena center `(ARENA_SIZE / 2, ARENA_SIZE / 2)` at `PATROL_SWEEP_RADIUS = 190` (`PATROL_WAYPOINT_SLOTS = 5`, `PATROL_STEP_SLOTS = 2`, step angle `4π/5`). Initial slot derives from `getEntityPhaseIndex(entity.id, 5)`. Upon arriving within `PATROL_ARRIVAL_RADIUS = 20`, the unit advances by `handedness * PATROL_STEP_SLOTS`, skipping any slot inside an obstacle plus entity radius padding.

**Patrol Progress Watchdog:** Arrival is not the only way a patrol leg ends. The unit records the closest distance it has reached to its current waypoint (`patrolBestDistance`). Each tick the distance fails to drop at least `PATROL_PROGRESS_MIN_GAIN = 10` below that best, `patrolStallTimer` grows by `deltaTime`; any improvement resets it. At `PATROL_STALL_TIMEOUT = 3s` the leg ends as if the unit had arrived: the next slot is chosen (same `handedness * PATROL_STEP_SLOTS` step and obstacle skip) and both trackers reset. WHY: the speed-based stuck escape (Sec 8.15) only fires when the unit is slow. Two squadmates whose waypoints lie across each other under cover keep moving (ally separation and obstacle danger cancel) yet never close, so patrol repeated forever and the fight could not settle (sim seed 784 981: Tier I, starter duo, Guardian). This adds no combat math; the two constants only bound how long a unit persists on one leg.

**High-G Whip-Turn Orbit (Post-Strike `ORBITING`):** Guides a tight tangential whip-turn away from the target at full `topSpeed` until `dist >= 105` (`155` extended via `act_hit_and_run`) or `stateTimer >= 0.45s` (`0.65s` extended):
*   `progress = clamp(nextStateTimer / retreatDuration, 0, 1)`.
*   `outwardWeight = lerp(ORBIT_OUTWARD_START, ORBIT_OUTWARD_END, progress)` where `ORBIT_OUTWARD_START = 0.72`, `ORBIT_OUTWARD_END = -0.35`, and `ORBIT_TANGENT_WEIGHT = 0.95`. The negative ending weight bends the final phase inward so the drone snaps back onto its attack vector without a sharp corner.
*   `orbitDir = normalize(outwardDir * outwardWeight + tangentDir * 0.95)`.
*   When the retreat distance or duration threshold is reached, `ORBITING` transitions immediately to `PURSUING` and delegates to the pursuit handler on the same tick with zero `{0, 0}` halt frame.

**Flee / Retreat (Milestone 2 `FLEEING`):** Calculates the vector directly away from the nearest enemy centroid toward the furthest arena boundary.

### 8.4 Collision Detection & 16-Direction Context Steering

**Circle vs. AABB (Entity vs. Obstacle):** Entities are modeled as circles. Obstacles are Axis-Aligned Bounding Boxes (AABB).

*   **Swept (Continuous) Resolution & Wall-Sliding:** Every integrated movement step (`MovementPhysicsService`, including enemy hit-recoil, and circle-vs-circle separation pushes) is first swept from the pre-step position $\mathbf{p}_0$ to the integrated position $\mathbf{p}_1$ so no speed can tunnel through cover (at the `0.05s` frame clamp a `900 u/s` burst moves `45` units, more than half of a `60`-unit monolith). The center point $\mathbf{p}(t) = \mathbf{p}_0 + t\,\Delta$, $t \in [0, 1]$, is tested against the exact Minkowski sum of each obstacle taller than `entity.z` and the entity circle of radius $r$:
    *   **Faces:** the 4 box faces pushed outward by $r$, accepted only when moving into the face and the crossing lies strictly inside the face span (grazing parallel slides never stall).
    *   **Rounded Corners:** the 4 corner arcs, solving $\|\mathbf{p}_0 + t\Delta - \mathbf{c}\|^2 = r^2$ for the smallest root, with radial normal $\hat{\mathbf{n}} = \text{normalize}(\mathbf{p}(t) - \mathbf{c})$. No square phantom corners.
    *   Obstacles the circle already overlaps at $\mathbf{p}_0$ are skipped (the discrete pass depenetrates them).
    *   **Contact Response:** at the earliest contact $t^*$ the entity is placed at $\mathbf{p}(t^*) + \hat{\mathbf{n}} \times 0.001$ (`OBSTACLE_SWEEP_CONTACT_SKIN = 0.001`), the inward velocity is bounced $\mathbf{v} \mathrel{-}= (1 + 0.2)(\mathbf{v}\cdot\hat{\mathbf{n}})\hat{\mathbf{n}}$ when $\mathbf{v}\cdot\hat{\mathbf{n}} < 0$, and the leftover displacement $\Delta(1 - t^*)$ loses its inward normal component and continues along the surface (wall-sliding). Up to `OBSTACLE_SWEEP_MAX_CONTACTS = 3` contacts resolve per step (inside corners); beyond that the entity halts at the last contact.
    *   **Minimum Gap Between Obstacles:** Passable gaps between cover must be at least `2 * maxEntityRadius + OBSTACLE_CLEARANCE_MARGIN` (`OBSTACLE_CLEARANCE_MARGIN = 2`). In narrower gaps the contact skin can push the sweep start into the neighbouring box, so the sweep skips that box and only the discrete pass depenetrates it at the end of the tick. Procedural arena templates must respect this rule.
*   **Multi-pass Discrete Resolution:** After the sweep, overlap checks run for 2 iterations per frame (`OBSTACLE_COLLISION_PASSES = 2`) to depenetrate entities that start inside cover (spawn overlap, separation pushes) and to clamp to the arena border. The arena border is a wall like cover: when a pass clamps the center to `[r, 800 - r]` on an axis and the velocity on that axis points out of the arena, that component is damped with the same `OBSTACLE_BOUNCE_DAMPING` (`v *= -0.2`). Clamping only the position would keep the full into-wall velocity, so a pinned unit would keep pushing into the edge and slow hulls (low `acceleration`, high `weight`) would stay glued to arena corners for seconds while their acceleration cancelled it.
*   **Velocity Damping:** Upon impact, the velocity component perpendicular to the surface is dampened: `vx/vy *= -0.2` (`OBSTACLE_BOUNCE_DAMPING = 0.2`) to prevent clipping and add "bounce".

**Circle vs. Circle (Entity vs. Entity):** Drones and enemies resolve physical overlap to prevent stacking.

*   **Separation:** Entities push each other apart by `overlap / 2`.
*   **Mutual Impulse:** Contact triggers a small velocity boost away from the point of impact.
*   **Combat Trigger:** If a PLAYER vs ENEMY collision occurs, the engine evaluates if it is a full Strike (`STRIKING` state) or a Glancing Blow (see Section 5.3).

**16-Direction Context Steering (`SteeringService`):** AI entities evaluate 16 unit direction slots $\hat{\mathbf{d}}_k = (\cos(2\pi k / 16), \sin(2\pi k / 16))$ for $k \in \{0, \dots, 15\}$ using Interest and Danger maps:
*   **Dynamic Lookahead:** $L_{\text{look}} = 48 + \|\mathbf{v}\| \times 0.45$ (`LOOKAHEAD_BASE = 48`, `LOOKAHEAD_SPEED_FACTOR = 0.45`).
*   **Interest Map ($I[k]$):**
    *   Goal alignment: $I_{\text{goal}}[k] = \max(0, \hat{\mathbf{d}}_k \cdot \hat{\mathbf{u}})$ where $\hat{\mathbf{u}}$ is the normalized desired velocity direction.
    *   Momentum continuity: $I_{\text{mom}}[k] = \max(0, \hat{\mathbf{d}}_k \cdot \hat{\mathbf{v}}_{\text{prev}}) \times 0.15$ (`MOMENTUM_CONTINUITY_WEIGHT = 0.15`).
    *   Ally fan-out interest: For each other living, non-`WITHDRAWN` same-team entity within $R_{\text{sep}} = r_{\text{self}} + r_{\text{other}} + 56$ (`ALLY_SEPARATION_PADDING = 56`), with proximity ratio $p = 1 - \text{dist} / R_{\text{sep}}$ and unit vector $\hat{\mathbf{a}}$ toward the ally, add $I_{\text{sep}}[k] = \max(0, \hat{\mathbf{d}}_k \cdot (-\hat{\mathbf{a}})) \times p \times 0.45$ (`ALLY_SEPARATION_INTEREST_WEIGHT = 0.45`). `interest[k]` is not clamped at `1.0` so nearby allies tip the peak slot outward into distinct flanking lanes.
    *   Deterministic symmetry tie-break: When forward danger $> 0$, add $I_{\text{tie}}[k] = \max(0, \hat{\mathbf{d}}_k \cdot \hat{\mathbf{t}}_{\text{bias}}) \times 0.03$ (`SYMMETRY_TIEBREAK_WEIGHT = 0.03`), where $\hat{\mathbf{t}}_{\text{bias}}$ is $\hat{\mathbf{u}}$ rotated by $\text{handedness} \times \pi/2$.
*   **Danger Map ($D[k] = \min(1, \max(D_{\text{obs}}[k], D_{\text{wall}}[k], D_{\text{ally}}[k]))$):**
    *   **Obstacle AABB Danger (`OBSTACLE_DANGER_WEIGHT = 1.0`, `OBSTACLE_CLEARANCE_MARGIN = 2`, `NEIGHBOR_DANGER_BLEED = 0.45`):** Each obstacle is expanded by `entity.radius + 2` so narrow passable corridors remain unsealed. If the entity is outside the expanded AABB, raycasts along $\hat{\mathbf{d}}_k$ up to $L_{\text{look}}$ record quadratic proximity falloff $(1 - d_{\text{hit}} / L_{\text{look}})^2 \times 1.0$ on slot $k$ and $0.45 \times$ that value on adjacent slots $(k \pm 1) \bmod 16$, keeping forward charges on-target until close to cover while carving decisively near impact. If the entity is already inside an expanded AABB, danger uses $\max(0, -\hat{\mathbf{d}}_k \cdot \hat{\mathbf{n}}_{\text{out}}) \times 1.0$ from the closest surface normal so entities pressed against cover steer cleanly away.
    *   **Arena Wall Danger (`WALL_DANGER_MARGIN = 48`, `WALL_DANGER_WEIGHT = 0.95`):** Within `entity.radius + 48` of any arena edge, slots pointing toward that edge receive $(1 - \text{wallClearance} / \text{margin}) \times (\hat{\mathbf{d}}_k \cdot \hat{\mathbf{n}}_{\text{intoWall}}) \times 0.95$. **Suppressed when `entity.state === 'FLEEING'`** so withdrawing drones reach the `<= 30` unit extraction edge.
    *   **Ally Separation Danger (`ALLY_SEPARATION_DANGER_WEIGHT = 0.90`):** Living, non-`WITHDRAWN` same-team allies within $R_{\text{sep}}$ add $\max(0, \hat{\mathbf{d}}_k \cdot \hat{\mathbf{a}}) \times p \times 0.90$ (using deterministic lexicographical ID tie-break `{ x: entity.id < other.id ? 1 : -1, y: 0 }` if `dist === 0` so overlapping allies always separate in opposite directions).
*   **Masking & Direction Selection:**
    *   If `max(D) === 0`, return the exact continuous $\hat{\mathbf{u}}$ (zero quantization drift in open space).
    *   Otherwise compute $S[k] = \max(0, I[k] \cdot (1 - D[k]) - D[k])$, pick peak slot $k^* = \arg\max_k S[k]$, and normalize the 3-slot local blend $\sum_{j \in \{k^*-1, k^*, k^*+1\} \bmod 16} S[j]\,\hat{\mathbf{d}}_j$ (including only slots with $S[j] > 0$).
    *   If all $S[k] \le 0$, select the lowest-danger slot $k_{\text{safe}}$ (tie-breaking by highest $I[k]$).


### 8.5 Sensors & Detection

**Radius Checks (AoE):** Simple Euclidean distance check between entities on the 2D ground plane.
*   **Stealth-Adjusted Sensor Range:** `effectiveRange = max(80, entity.stats.sensorRange - (target.stats.stealthValue * 3))`. Returns true if `dist(entity, target) <= effectiveRange`.
*   **Melee Range:** `meleeRange = entity.radius + target.radius + 15`.

**Initial Detection (No Omniscience):** Drones start a mission with `lastSeenPos = null` and begin in `PATROLLING`. They have no information about enemy coordinates until they achieve a Sensor Lock (`dist <= effectiveRange` AND clear LOS, or Terahertz bypass).

**Squad Information Channels:** Sensing is per drone: no contact, `lastSeenPos`, or damage-registry entry (8.12) is broadcast to squadmates. The only squad channel is the Follower Gambit `act_focus_master_target`, which hands a Follower the Leader's `targetId` (one way, Leader to Follower, costs a Gambit slot, subject to the `iffAccuracy` roll). Any further sharing must be Gambit-gated and pass the M2.9 win-rate gate (see `docs/roadmap.md`, M2.9 step 8).

**Line of Sight & Terahertz Bypass:** A parametric ray is cast from the entity's position to the target. If the ray intersects any obstacle AABB taller than `entity.z`, LOS is blocked. Units equipped with a **Terahertz Array (`sens-terahertz`)** bypass obstacle occlusion for target lock detection (`canBypassObstacleLOS = true`).

**Enemy Vision (Dynamic FOV Polygon):** Enemies have a 120-degree field of view (FOV).
*   **Angle:** ±1.05 radians (~60 degrees) from current rotation.
*   **Dynamic Clipping:** The FOV is rendered as a visibility polygon. Rays are cast across the 120-degree arc.

### 8.6 Strike Velocity Gating & Deflection

Drones must reach a minimum velocity before a strike attempt is valid. This prevents low-energy "humping" where a drone sticks to a target.
*   **Minimum Strike Speed:** `MIN_STRIKE_SPEED = 0.4` (40% of `topSpeed`)
*   **Gate Check:** `canStrike = currentSpeed >= (topSpeed * MIN_STRIKE_SPEED)` with `strikeCooldown <= 0` and clear LOS. After kinematic position integration, `PURSUING` player drones whose tick movement enters `meleeRange` at strike velocity promote to `STRIKING` before physical collision resolution so high-speed Gambit bursts (`> 900 u/s`) never step over `MELEE_RANGE_BUFFER` into Glancing Blows.
*   **Post-Strike Deflection:** Immediately after registering a hit, drones execute a tangential fly-by rather than bouncing backward. The speed used for the fly-by is derived from the drone's pre-impact velocity immediately prior to collision (`POST_STRIKE_FRICTION_MULT = 0.8`, floored at `MIN_STRIKE_SPEED`), preserving kinetic momentum as the drone slices through the target. The drone's state shifts to `ORBITING` until it reaches `105` units (`155` units when `act_hit_and_run` sets `postHitExtendedRetreat`) or `0.45s` (`0.65s` extended) has elapsed. Attack-pursuit Gambits (`act_hit_and_run`, `act_kinetic_ram`, `act_flank_maneuver`, `act_intercept_target`, `act_focus_master_target`) defer without spending energy or cooldown while `state === 'ORBITING'`.
*   **Enemy Hit-Recoil Impulse:** When a player full strike connects (un-evaded and un-blocked) on an `ENEMY` target, the target receives a weight-scaled velocity recoil along the attacker's pre-impact direction with a `0.18s` overspeed window (`ENEMY_HIT_RECOIL_DURATION = 0.18`) and 2-pass Circle-vs-AABB obstacle resolution (Section 8.4) so struck enemies displace visibly without tunneling through walls:
    *   `targetWeightFactor = max(ENEMY_HIT_RECOIL_MIN_WEIGHT_SCALE, 1 - target.weight / 1000)` (`ENEMY_HIT_RECOIL_MIN_WEIGHT_SCALE = 0.35`).
    *   `recoilMult = (isCrit || isKineticRam) ? ENEMY_HIT_RECOIL_RAM_MULT : 1.0` (`ENEMY_HIT_RECOIL_RAM_MULT = 1.65`).
    *   `v_target += impactDir * (ENEMY_HIT_RECOIL_BASE * targetWeightFactor * recoilMult)` (`ENEMY_HIT_RECOIL_BASE = 85`).
*   **Strike Cooldown:** After a connected full strike or glancing blow, `strikeCooldown = 0.45` seconds (`STRIKE_COOLDOWN = 0.45`, aligned with `RETREAT_DURATION = 0.45s`) before the drone can register another melee hit, preventing single-frame multi-hits while preserving sub-second whip-turn pass tempo.
*   **Glancing Blow Fallback:** If a collision occurs while Strike conditions are not met (`state !== 'STRIKING'`), the engine defaults to a Glancing Blow (Section 5.3; `isKineticRam = false`) to ensure continuous pressure without triggering Kinetic Ram hit-stop or heavy strike VFX.

### 8.7 Strike Damage (Arena)

When a drone's strike connects: Higher speed = more damage (for `KINETIC`), rewarding fast approach vectors. If `bladeEnergyCost > 0`, the drone spends `bladeEnergyCost` on impact when `currentEnergy >= bladeEnergyCost`, or deals `0.5x` unpowered damage with `0 EU` spent otherwise.

### 8.8 Search Behavior (SEARCHING State)

When LOS to the enemy is lost, drones transition to `SEARCHING` to handle the "Corner Problem":
1.  **Last-Seen Memory:** While LOS is clear, drones update `lastSeenPos = { enemy.x, enemy.y }`.
2.  **Navigate to Last-Seen:** Unit moves to `lastSeenPos` at full speed.
3.  **360-Degree Scan (Dog Sniffing):** Upon arrival (within 5 units), if the target is still not visible, the unit performs a 360-degree rotation in place for 2 seconds to sweep its sensors.
4.  **Memory Expiry:** After `SEARCH_TOTAL_TIME = 3` seconds of search activity, `lastSeenPos` is cleared and the drone falls back to `PATROLLING`.

### 8.9 Emergency Withdrawal (Squad-Only)

Automatic emergency withdrawal preserves multi-drone hardware during squad deployments while forcing the final active drone to fight to `0 HP` under player Gambits.

1.  **Trigger:** `currentHp / maxHp < 0.20` (`WITHDRAWAL_HP_THRESHOLD = 0.20`) AND `activePlayerDrones >= 2` (where active = alive and not `WITHDRAWN`). The last active drone never auto-withdraws.
2.  **Behavior:** `state = FLEEING`. The drone moves at `1.20x` `maxSpeed` (`FLEE_SPEED_MULT = 1.20`) toward the furthest arena boundary away from the enemy centroid.
3.  **Extraction:** Upon reaching within `30` units (`WITHDRAWAL_EDGE_RADIUS = 30`) of any arena boundary, the drone transitions to `WITHDRAWN`, becoming immune to targeting and collisions and remaining out for the rest of the strike.
4.  **Defeat Condition:** Defeat occurs when `activePlayerDrones === 0`.
5.  **Master Interaction:** A withdrawing `MASTER` cleanly reverts linked `SLAVE` drones to `SOLO` without triggering `5.0s` Chaos Mode.

### 8.10 Ranged Combat, Zenith Archetype Roles & Predictive Lead-Aim

Zenith hostiles utilize ranged attacks, AoE pulses, and distinct archetype positioning protocols while tracking targets with turret-stabilized facing.

1.  **SHOOTING State & Turret Facing:** Triggered when a hostile has a valid sensor lock (Range + LOS + FOV).
    *   **Turret-Tracked Movement:** Hostiles move according to their archetype role while keeping `rotation = atan2(toTarget.y, toTarget.x)` locked on the target (`MovementPhysicsService.applyKinematics` preserves `ENEMY` `SHOOTING` rotation so strafing or kiting never breaks the 120-degree FOV cone).
    *   **Firing Rate:** `FIRE_RATE = 2.0s` (Tier I), `1.3s` (Tier II), `0.7s` (Tier III), `0.5s` (Tier IV).
2.  **Zenith Archetype Roles (`ARCHETYPE_AI`):**
    *   **`SCYTHE_DRONE` (Kite / Strafe):** Maintains `[210, 300]` units range. Below `210u`, kites away and strafes (`0.85` outward + `0.55` tangent at `0.95x` maxSpeed); inside `[210, 300]u`, strafes laterally at `0.85x` maxSpeed; above `300u`, closes in along an angled vector (`0.55` inward + `0.75` tangent at `0.70x` maxSpeed). Strafe direction flips deterministically every `2.6s` (`strafeFlipPeriod`).
    *   **`GUARDIAN_UNIT` (Cover-Lane Strafe):** Holds `[190, 290]` units range at `0.65x` maxSpeed (`strafeFlipPeriod = 3.4s`). Blends lateral strafe (`±0.45` radial correction when outside band) with an anchor pull (`0.45` weight) toward the nearest obstacle corner that preserves clear LOS to the target (`findCoverLaneCorner`) when farther than `35` units from that corner.
    *   **`PHALANX_TANK` (Frontline Screen):** When non-Phalanx living allies exist, computes the ally centroid and interposes `95` units (`screenOffsetDistance`, capped at `55%` of ally-centroid-to-target distance) ahead of allies toward the target at `0.70x` maxSpeed (swaying laterally at `0.25x` once within `20u` of station). When solo, advances to hold `[110, 175]` units frontline at `0.65x` maxSpeed (`0.30x` lateral strafe inside band).
    *   **`EMP_WARDEN` (Pulse-Range Weave):** When `timeUntilPulse > 1.2s` (`pulseChargeWindow`), maintains standoff `[155, 215]` units; when `timeUntilPulse <= 1.2s`, dives into `[95, 135]` units to land its `aoeRadius = 150` pulse. Moves at `0.80x` maxSpeed with a deterministic sinusoidal radial weave (`sin(timeElapsed * 2.4 + handedness) * 0.35`). The EMP pulse fires only when `retaliationTimer >= pulseCooldownSeconds` and at least one active player drone is within `aoeRadius`. Independently of the pulse, it fires its **Arc Lash** (Section 8.14.1) at the nearest drone within `130` units.
3.  **Tier-Scaled Predictive Lead-Aim:** Non-EMP ranged hostiles solve the quadratic ballistic intercept equation $\|\mathbf{d} + \mathbf{v}_t t\|^2 = (v_p t)^2$, where $\mathbf{d} = \mathbf{p}_t - \mathbf{p}_s$, $\mathbf{v}_t$ is target velocity, and $v_p = 300$ (`PROJECTILE_SPEED`):
    *   Let $a = \|\mathbf{v}_t\|^2 - v_p^2$, $b = 2(\mathbf{d} \cdot \mathbf{v}_t)$, $c = \|\mathbf{d}\|^2$. Select the smallest positive real root $t_{\text{exact}} > 0$ (or `0` if none exists).
    *   Clamp and scale by tier `leadAimRatio` (`0.25` Tier I, `0.40` Tier II, `0.55` Tier III, `0.70` Tier IV):
        $$t_{\text{lead}} = \text{clamp}(t_{\text{exact}}, 0, \text{LEAD\_AIM\_MAX\_SECONDS}) \times \text{leadAimRatio}$$
        where `LEAD_AIM_MAX_SECONDS = 1.2`.
    *   Fire along $\hat{\mathbf{v}}_{\text{proj}} = \text{normalize}((\mathbf{p}_t + \mathbf{v}_t t_{\text{lead}}) - \mathbf{p}_s)$.
4.  **Projectile Physics:**
    *   **Movement:** Projectiles move in a linear path: `pos = pos + velocity * deltaTime`.
    *   **Speed:** `PROJECTILE_SPEED = 300` units/s.
    *   **Radius:** Projectiles have a physical collision radius of `3` units.
    *   **Collision Detection:**
        *   **Obstacles:** Projectiles are destroyed immediately upon entering an AABB boundary. If that box is Destructible Cover (Section 8.16, item 10), it also loses `projectile.damage` HP.
        *   **Entities:** Collision is resolved via Circle-vs-Point check: `dist(proj, target) <= target.radius + proj.radius`.
    *   **Damage Resolution:** Upon impact, projectiles resolve through the Unified Incoming Damage pipeline (Section 5.1: Shield Flare immunity, evasion, `REBOOTING` vulnerability, shield absorption/overflow, and armor reduction).
    *   **Impact Effects:** Targets sustain a 150ms hit flash and immediate reactive awareness.

### 8.11 Action Logging, ECS & Telemetry (CombatStore)

Battle state is managed via an Angular-based centralized CombatStore (NgRx SignalStore). A dedicated CombatEngineService loops every tick, routing data through specialized immutable services (`SensorService`, `EnergyShieldService`, `RoutineService`, `BaseAIService`, `SteeringService`, `MovementPhysicsService`, `CollisionResolverService`, `ProjectileManagerService`) before patching the CombatStore.

*   **Signals:** `enemyEntities[]`, `currentWave`, `totalWaves`, `squadStatuses` (HP/Shield/Energy/State/Role/ActiveGambit), `logs`, `simulationSpeed`.
*   **Tactical Monitor**: Health and Shield bars are **not** rendered on the arena floor; telemetry lives in `CombatTelemetryPanel` to preserve visual clarity during high-intensity combat.
*   **Log Event Examples:**
    *   **Gambit Trigger:** `[GAMBIT] EntityName triggered Execute: Hit & Run.`
    *   **State Transitions:** `[STATE] EntityName: NEW_STATE`
    *   **Firing:** `[COMBAT] [HOSTILE] EntityName fired ENERGY projectile at TargetName.`
    *   **Swarm Coordination:** `[SWARM] EntityName: IFF Glitch (0.5s fallback).`, `[SWARM] EntityName: Chaos Mode (5.0s).`, `[SWARM] EntityName: Withdrawn.`
*   **After-Action Per-Drone Combat Telemetry (`DroneCombatTelemetry` -> `DroneOutcome`):** Each deployed player drone accumulates battle-scoped counters during the simulation:
    *   `damageDealt`: Cumulative `totalDamage` (`shieldDamage + hullDamage`) inflicted by the drone via strikes, glancing blows, or player projectiles.
    *   `kills`: Count of hostile units whose `hp` dropped from `> 0` to `<= 0` on the drone's final blow (`WorkshopStore.recordCombatStats` persists this real per-drone `kills` value into `enemiesKilled`).
    *   `damageTaken`: Cumulative `totalDamage` received from incoming hits and EMP shield collapses.
    *   `hitsEvaded`: Count of incoming strikes or projectiles dodged via evasion (`evaded === true`).
    *   `gambitsTriggered` & `gambitCounts`: Total Gambit activations and per-`GambitActionId` counts; `topGambitActionId` resolves to the highest-count action (breaking ties by priority order in `drone.gambits`, or `null` when `0` Gambits triggered).
    *   `emergencyReboots`: Count of transitions into `REBOOTING` when energy reaches `0`.
    *   **Per-Gambit Impact (owner, 2026-12-16; M2.9 step 3):** `gambitImpact[actionId]` holds `damageDealt`, `damageAvoided` and `hitsAvoided`; the fire count is `gambitCounts[actionId]`. The strike report shows one row per fired action inside each drone's expandable breakdown. Every figure is exact event accounting; no counterfactual is estimated.
        *   **Damage dealt while active:** each hit a drone lands (melee strike, glancing blow, projectile) adds its `totalDamage` to the action in `attacker.activeGambit` at that tick. Hits landed with no active Gambit are not attributed. Why this is a window, not a cause: the drone would have dealt some of this damage under the Base AI, so the figure shows what a rule was doing when damage landed, not what it added. Compare it with the drone's total damage dealt.
        *   **Damage avoided (exact replay):** when a hit on a drone is negated, replay the same hit through `resolveIncomingDamage` with the same inputs and the same random roll, with the Gambit's defences removed (`damageImmunityTimer = 0`, `evasionBonus = 0`). `damageAvoided` is the replay's `totalDamage` minus the actual `totalDamage` (`0` for a negated hit), and `hitsAvoided` increases by `1` when that difference is above `0`. A hit the drone would have evaded anyway through its base `evasionRate` replays to `0` and earns no credit.
            *   Immunity blocks (`damageImmunityTimer > 0`, set only by `act_shield_flare`) credit `act_shield_flare`.
            *   Evasion credits the action in `target.activeGambit` only while `evasionBonus > 0` (today `act_evasive_orbit`).
            *   An EMP pulse blocked by Shield Flare credits `act_shield_flare` with the shield pool it would have collapsed (`target.stats.shields`, matching the `damageTaken` it records when unblocked); the stun it would have caused is not damage and is not counted.
        *   **Movement Gambits show no avoided damage (by design):** `Take Cover`, `Hit & Run`, and similar rules avoid hits by changing position, which has no exact replay. They report `0` avoided; the readout shows a dash, not a zero, so a player does not read "0" as "useless".
        *   Settlement rows are not persisted: `StrikeSettlement` lives in memory only, so no save schema change.
    *   **Squad Damage Share %:** For each deployed drone, `damageSharePercent = totalSquadDamageDealt > 0 ? round((damageDealt / totalSquadDamageDealt) * 100) : 0`.

### 8.12 Reactive Awareness (Damage Registry)

Combatants (Drones and Hostiles) possess immediate sensor feedback upon sustaining damage, regardless of their current Line of Sight (LOS) or sensor range.

1.  **Damage Lock-on:** When an entity is struck by a kinetic strike or a projectile, it immediately registers the attacker's current spatial coordinates.
2.  **Memory Update:** The entity's `lastSeenPos` is updated to the attacker's (or projectile's impact) position, and the `stateTimer` is reset to 0.
3.  **Behavior Shift:** Transition immediately from `PATROLLING` or `SEARCHING` to `PURSUING`.

### 8.13 Corner Navigation (Pursuit Optimization)

To prevent drones from getting stuck against convex obstacles when the target is on the other side, the AI calculates a navigation waypoint around the blocking obstacle.

1.  **Blocker Detection:** If `checkLineOfSight` returns false during Pursuit, the AI identifies the `getBlockingObstacle` (AABB).
2.  **Corner Evaluation:** The AI retrieves all 4 corners of the AABB and applies a safety margin:
    *   `safetyMargin = entity.radius + 15`
    *   `safePoint = corner + (normalize(corner - aabbCenter) * safetyMargin)`
3.  **Path Selection:** The AI checks which `safePoints` have a clear LOS from the current position.
4.  **Best Path:** The AI selects the `safePoint` that minimizes the total distance: `dist(entity, safePoint) + dist(safePoint, target)`.
5.  **Execution:** The drone sets its desired velocity toward the selected `safePoint` until LOS to the actual target is restored.

### 8.14 AoE Pulses (EMP Warden)

Specialized units like the EMP Warden utilize non-projectile Area-of-Effect attacks.

1.  **Pulse Sequence**: Triggered every `4.0` seconds (`pulseCooldownSeconds = 4.0`) when a hostile has a valid target within range.
2.  **Radius**: AoE Pulse covers a 150-unit radius from the source.
3.  **Immunity**: Drones with `damageImmunityTimer > 0` (`act_shield_flare`) ignore shield collapse and stun.
4.  **Shield Strip**: Any non-immune drone caught in the pulse with `shields > 0` suffers immediate **Shield Collapse** (shields set to 0).
5.  **Stun**: Any non-immune drone caught in the pulse with `shields == 0` enters the `STUNNED` state for `1.5` seconds (unless `empGroundingTimer > 0`).
6.  **Visuals**: Indicated by an expanding cyan ring and a 300ms hit flash on affected units.

#### 8.14.1 Arc Lash (EMP Warden Close-Range Weapon)

The pulse alone deals no hull damage, so a lone Warden posed no threat. The Arc Lash is a short-range, hitscan lightning arc that turns the pulse's stun into a damage window.

1.  **Cadence**: The Warden tracks `arcLashTimer` (seconds since its last lash, starting at `0` on spawn). A lash is ready when `arcLashTimer >= fireCooldownSeconds`, the tier fire rate shared by all Zenith ranged units (Section 6.3: `2.0s` Tier I, `1.3s` Tier II, `0.7s` Tier III, `0.5s` Tier IV; fallback `FIRE_RATE = 2.0s`). The cooldown is independent of `pulseCooldownSeconds`. Tier scaling keeps a Tier I Warden beatable by the starter kit while high-tier Wardens lash up to four times as often.
2.  **Targeting**: While in `SHOOTING`, the Warden picks the nearest player drone that is alive, not `WITHDRAWN`, within `arcLashRange = 130` units, and has clear LOS (Section 8.1 ray-march). The arc is omnidirectional: it ignores the 120-degree FOV cone. With no valid drone, the lash holds and `arcLashTimer` keeps counting.
3.  **Range Rationale**: `130` matches the pulse dive band `[95, 135]`, so the Warden lashes while it closes in to pulse, and melee drones that chase it into close range take damage.
4.  **Damage**: `grossDamage = arcLashDamage * stunnedMult * overdriveDamageMult`, where `arcLashDamage = 2 * tier.damageMult` (template stat scaled per Section 6.3, `ENERGY` type), and `stunnedMult = arcLashStunnedDamageMult = 2.0` if the target is `STUNNED`, else `1.0`. It resolves through the Unified Incoming Damage pipeline (Section 5.1), so Shield Flare blocks it, evasion can dodge it, shields absorb it at `2.0x`, and armor reduces hull damage by its ratio (`max(1, ...)`).
    *   **Why `2`:** With ratio armor (Section 5.1) the lash no longer floors to `1` on light hulls. At the old `4`, a lone starter drone (Scrap-Metal, `2` armor) took twice its former lash damage and won only `0-12%` of Tier I Warden contracts in headless runs. At `2`, it wins `88-100%`, matching the pre-change rate, while Tier II and higher Wardens still kill Durasteel drones that stay in range.
5.  **Tick Order**: The AI marks the lash target during the entity pass. Lashes resolve in Phase 2 immediately after AoE pulses, so a pulse and a lash on the same tick hit a freshly stunned drone at `2.0x`.
6.  **Reactive Awareness**: A hit drone in `PATROLLING` or `SEARCHING` switches to `PURSUING` and stores the Warden's position as `lastSeenPos` (Section 8.12). A `STUNNED` drone stays stunned.
7.  **Visuals**: A jagged violet arc from the Warden to the target lasts `0.15s` (`ARENA_3D_CONFIG.VFX.ARC_LASH_DURATION`), plus the standard `HIT` sparks.
8.  **Counterplay**: Stay outside `130` units (hit-and-run), break LOS with cover, use Shield Flare, or carry shields so the pulse strips shields instead of stunning. Heavy hulls blunt it: `25` armor halves each lash.

### 8.15 Stuck Detection and Space-Aware Escape Behavior

To prevent player-owned drones from becoming permanently blocked or hovering in place before obstacles, they execute a stuck-detection and space-aware recovery procedure.

1.  **Stuck Conditions**: A player-owned drone is considered "stuck" if its actual speed is below a minimum threshold for a continuous duration of time.
    *   **Speed Threshold**: `STUCK_SPEED_THRESHOLD_RATIO = 0.20` (20% of the drone's `maxSpeed`).
    *   **Stuck Duration**: `STUCK_DURATION_LIMIT = 0.5` seconds.
    *   **Exclusion States**: Stuck detection is not calculated when the drone is in `REBOOTING` or `STUNNED` states.
2.  **Escape Direction Sweep**: Once designated as stuck, the drone performs a 360-degree sweep of its surroundings to find the direction with the longest obstacle-free space.
    *   **Angle Resolution**: 8 directions at 45-degree increments (`0, 45, 90, 135, 180, 225, 270, 315` degrees).
    *   **Clear Distance Calculation**: For each direction vector $\mathbf{d}$, calculate the distance to the nearest obstacle (AABB) or arena boundary within a maximum check range (`ESCAPE_SWEEP_DISTANCE = 1000`).
    *   **Selection**: Select the direction $\mathbf{d}_{escape}$ that yields the maximum clear distance.
3.  **Escape Execution**: Upon selecting $\mathbf{d}_{escape}$, the drone enters an escape state overriding normal movement logic.
    *   **Desired Velocity Override**: The drone overrides its normal `desiredVelocity` input to point along $\mathbf{d}_{escape}$ at full speed:
        $$\mathbf{v}_{desired} = \mathbf{d}_{escape} \times \text{maxSpeed}$$
    *   **Escape Termination**: The escape state terminates when either of the following conditions is met:
        *   The actual speed recovers to at least `ESCAPE_RECOVERY_SPEED_RATIO = 0.50` (50% of `maxSpeed`).
        *   An escape timeout is reached: `ESCAPE_TIMEOUT = 0.5` seconds.
    *   **Reset**: When terminated, the escape variables are cleared, and normal Gambit or Base AI routines resume.
4.  **Cornered Breakout (Hostiles in `SHOOTING`)**: Archetype roles (Section 8.10) compute their heading only from the target: kite, back off, and strafe vectors ignore arena edges and cover. When a drone pushes a hostile into an arena corner or a concave cover pocket, that heading points into solid space. Context Steering (Section 8.4) then has interest only in blocked slots, so wall danger balances the push exactly at the wall and the hostile stays pinned there. Cornered Breakout corrects the heading before steering:
    *   **Heading Clearance**: For a unit direction $\hat{\mathbf{h}}$, `clearance` is the distance the entity center can travel along $\hat{\mathbf{h}}$ before it reaches the arena edge inset by `entity.radius`, or an obstacle taller than `entity.z` expanded by `entity.radius` on every side. Inside an expanded obstacle or past the inset edge, the clearance is `0`.
    *   **Trigger**: The hostile is in `SHOOTING`, its archetype heading is non-zero, and the clearance along that heading is below `CORNERED_CLEARANCE_THRESHOLD = 48` (equal to `WALL_DANGER_MARGIN`, so the breakout engages where wall danger starts).
    *   **Breakout Heading**: Let $\hat{\mathbf{t}}$ be the strafe tangent (the target direction rotated by $+\pi/2$). Pick the side $s \in \{+1, -1\}$ whose heading $s\,\hat{\mathbf{t}}$ has the larger clearance (ties break by `handedness`).
    *   **Commitment**: The hostile commits to side $s$ for `CORNERED_BREAKOUT_COMMIT_SECONDS = 1.0` of simulation time (`corneredBreakoutUntil = timeElapsed + 1.0`, `corneredBreakoutSign = s`). While committed, it steers along $s\,\hat{\mathbf{t}}$, recomputed from the current target direction each tick, without re-checking clearance. Without the commitment it chatters: one tick of sliding lifts the archetype heading above the threshold, the next tick aims back into the corner, and the unit jitters in place. Context Steering handles sliding along the wall during the commitment.
    *   **Speed**: The breakout keeps the archetype speed: $\mathbf{v}_{desired} = s\,\hat{\mathbf{t}} \times \|\mathbf{v}_{archetype}\|$. The hostile slides along the wall, around the attacking drone, and out of the corner. After the commitment ends, normal archetype movement resumes on the first tick its own heading has `clearance >= 48`. A zero archetype heading (station-keeping) is never changed.

### 8.16 Seeded Procedural Arena Layouts (Skeleton + Scatter)

Every Liberation Strike builds its cover from a seeded **skeleton** (the lane structure) plus seeded **scatter** (filler cover). Symmetry, density, piece shapes, and prop types are all rolled per seed. The same seed always yields the same layout, so a contract replays identically and tests can pin exact geometry.

1.  **Seed:** `arenaSeed = FNV-1a 32-bit hash of mission.id` (offset basis `2166136261`, prime `16777619`). All later draws come from one `mulberry32` stream seeded with `arenaSeed`, in this order: symmetry, density, box budget, skeleton, then skeleton and scatter pieces.
2.  **Symmetry Roll** (weights `MIRROR_X 0.4`, `ROTATIONAL 0.3`, `NONE 0.3`):
    *   **`MIRROR_X`:** Pieces are generated in the left half (`centerX < 400`) and reflected across the vertical midline: `x' = 800 - x - width`. Both flanks are equal.
    *   **`ROTATIONAL`:** Pieces are generated in the top half (`centerY < 400`, or `centerY = 400` with `centerX < 400`) and rotated 180° about the arena center: `x' = 800 - x - width`, `y' = 800 - y - height`. Player and enemy sides are equal, and the flanks differ.
    *   **`NONE`:** Pieces are generated anywhere with no twin. Each layout is unique, and either flank can be better.
3.  **Density Roll** (equal weights): the box budget is a uniform integer in `SPARSE [3, 5]`, `MEDIUM [5, 7]`, or `DENSE [8, 10]`. These were cut from `[5, 7] / [8, 10] / [11, 14]` after playtests found arenas cluttered: over 1,200 seeds the average fell from 8.5 to 6.1 boxes, and the share of the field blocked for a radius-25 unit fell from 26% to 22% (the old four fixed walls blocked 18%). Skeletons alone place 4 to 6 boxes, so a sparse roll is often skeleton only. Scatter stops once the placed box count reaches the budget, and a scatter piece (with its twin) that would push the count past the budget is skipped. Skeleton boxes count toward it and are always attempted.
4.  **Skeleton Roll** (equal weights over `CORRIDOR`, `CROSSFIRE`, `CHOKEPOINT`, `COURTYARD`, `OPEN_FIELD`): each skeleton is a full-arena recipe list `{ role, x, y, width, height }` that is itself both mirror- and rotation-symmetric:
    *   **`CORRIDOR`:** Four long walls bound a central north-south lane.
    *   **`CROSSFIRE`:** Four wall bars near the spawns plus two midline blocks create crossing diagonals.
    *   **`CHOKEPOINT`:** Two long barricades across the midline leave one central gap and two flank lanes.
    *   **`COURTYARD`:** Four blocks frame an open central plaza.
    *   **`OPEN_FIELD`:** No skeleton. The layout is scatter only.
    Under a symmetric mode, only recipes in the source half are generated, and their twins replace the rest. A recipe centered exactly on the symmetry axis (`centerX = 400` for `MIRROR_X`) is placed once, with `dx = 0`. Under `NONE`, every recipe is jittered independently, so the structure stays readable while its details become asymmetric. Skeleton jitter is `dx, dy ∈ [-24, 24]` (`SKELETON_POSITION_JITTER = 24`) with independent scales `sw, sh ∈ [0.8, 1.2]` (`SKELETON_SIZE_JITTER_RATIO = 0.2`) around the recipe center. A skeleton piece retries up to `MAX_SKELETON_ATTEMPTS = 4` jitters, then tries its unjittered recipe, and is dropped if that also fails.
5.  **Prop Roles & Kinds:** Each piece has a role that limits its prop kinds (uniform pick; a twin shares its source piece's kind):
    *   **`WALL`** (long, thin: `long ∈ [90, 170]`, `short ∈ [34, 48]`): `INDUSTRIAL_CRATE`, `BARRIER_FENCE`.
    *   **`BLOCK`** (chunky: `long ∈ [50, 90]`, `short ∈ [40, 80]`): `RUINED_PILLAR`, `WRECKED_VEHICLE`, `INDUSTRIAL_CRATE`.
    *   **`COLUMN`** (small: `side ∈ [34, 48]`, square): `ZENITH_PYLON`, `SERVER_RACK`.
6.  **Scatter Pieces:** Each attempt rolls a shape (weights `SINGLE 0.45`, `L_WALL 0.2`, `T_WALL 0.15`, `CLUSTER 0.1`, `STAIR 0.1`, favoring fewer, larger pieces over small fragments), builds its boxes in local space, applies a random orientation (optional axis swap, then optional x flip and y flip), and drops its bounding box at a uniform position whose center lies in the source half. Boxes inside one compound piece touch along shared edges and never overlap, so the piece acts as one solid shape:
    *   **`SINGLE`:** One box. Role weights `WALL 0.45`, `BLOCK 0.45`, `COLUMN 0.1` (small columns are rare so the field is not sprinkled with confetti cover).
    *   **`L_WALL`:** Arm A `(length ∈ [90, 150]) × t` and arm B `t × (length ∈ [70, 130])` hanging from one end of A (`t ∈ [36, 46]`). Kinds from `WALL`.
    *   **`T_WALL`:** Like `L_WALL`, with arm B hanging from the middle of A. Kinds from `WALL`.
    *   **`CLUSTER`:** Three `s × s` boxes in an L (`s ∈ [36, 50]`), like stacked cargo. Kinds `INDUSTRIAL_CRATE`, `SERVER_RACK`.
    *   **`STAIR`:** Three `s × s` boxes (`s ∈ [40, 50]`), each offset by `(0.6s, s)` from the last, so neighbors share part of an edge. Kinds `INDUSTRIAL_CRATE`, `RUINED_PILLAR`.
    Scatter stops at the budget or after `MAX_SCATTER_ATTEMPTS = 80` attempts.
7.  **Incremental Validity Rules:** A piece and its twin are accepted only if, together with every piece already placed, all of these hold. Otherwise the attempt is discarded. Because every accepted state passes, the final layout always passes, and no fallback layout is needed.
    *   **Minimum Gap (Section 8.4):** Boxes of different pieces (including a piece and its own twin) are at least `MIN_OBSTACLE_GAP = 2 * MAX_ENTITY_RADIUS + OBSTACLE_CLEARANCE_MARGIN = 2 * 25 + 2 = 52` apart, measured as the Euclidean box distance `hypot(max(0, gapX), max(0, gapY))`. Boxes in the same compound piece are exempt.
    *   **Wall Clearance:** Every box keeps at least `52` units from the left and right arena edges.
    *   **Clear Spawn Bands:** No box intrudes into `y < 150` or `y > 650` (`SPAWN_BAND_DEPTH = 150`).
    *   **Spawn-to-Center Pathing:** On a `10`-unit grid (`PATH_GRID_CELL = 10`), a cell center is walkable when it lies at least `MAX_ENTITY_RADIUS` from every box and from the arena edges. A 4-connected flood fill from `(400, 400)` must reach every probe `{160, 400, 640} × {90, 720}`.
8.  **Prop Heights (`zHeight`):** `SERVER_RACK = 64`, `ZENITH_PYLON = 72`, `RUINED_PILLAR = 58`, `INDUSTRIAL_CRATE = 44`, `BARRIER_FENCE = 40`, `WRECKED_VEHICLE = 36`. All exceed the `25`-unit player hover height, so every prop blocks movement and LOS.
9.  **Visual Footprint Parity:** The compound beveled Three.js props (pylon emitter strips, stacked crate modules, broken pillar tops, vehicle chassis and cabin, server rack LED rows, fence posts and rails) are built only inside each box's AABB footprint and below its `zHeight`, so rendered cover always matches physical cover. The barrier fence renders as a solid panel between posts, because it blocks LOS.
10. **Destructible Cover:** Light props carry hull points and break; heavy props are permanent, so the prop's look tells the player what can fall. Each box has its own HP, so one box of a compound piece can break while its neighbors stand.
    *   **Cover HP by Prop Kind (`COVER_MAX_HP`):** `BARRIER_FENCE = 20`, `INDUSTRIAL_CRATE = 30`, `SERVER_RACK = 35`, `WRECKED_VEHICLE = 55`. `ZENITH_PYLON` and `RUINED_PILLAR` have no HP and never break. Layout generation sets `hp = maxHp` from the kind and draws no extra random numbers, so seeded geometry is unchanged.
    *   **Sustained Fire:** A projectile that enters a destructible box deals its raw `projectile.damage` to it (no armor, shields, evasion, crit, or Overdrive multiplier: cover is inert matter). Hostiles never aim at cover and only fire with clear LOS (Section 8.10), so cover takes grazing hits from lead-aimed shots at drones peeking past its edges. The HP values are tuned low for that: in measured 60-second three-hostile fights about one box breaks per fight at Tier I and two to three at Tier III, so cover a drone fights around is temporary. Projectile damage carries the tier `damageMult` (Section 6.3), so cover breaks faster at Tier II and above.
    *   **Heavy Kinetic Slams:** When a player drone whose blade `damageType === 'KINETIC'` makes a swept contact (Section 8.4) with a destructible box, the impact speed is the inward normal component of its velocity at contact, $v_n = \max(0, -\mathbf{v} \cdot \hat{\mathbf{n}})$. If $v_n \ge$ `maxSpeed * MIN_STRIKE_SPEED_RATIO` (`0.4`, the Section 8.6 strike gate), the box takes the Section 4.2 momentum damage with $v_n$ as the speed:
        $$\text{coverDamage} = \text{baseDamage} \times \min(3.0,\ 1 + v_n \times \text{weight} / 30000)$$
        Using the normal component means head-on slams count and wall-sliding grazes do not. Slams roll no crit and spend no blade energy. Other blade types, hostiles, and recoiling enemies never damage cover.
    *   **Resolution Order:** Every cover hit of a tick (Phase 1 kinematic slams, Phase 5 projectile impacts) is collected and applied once at the end of Phase 5. A box whose `hp` reaches `<= 0` is removed from `obstacles` before the next tick, which removes it from movement collision, Context Steering danger, LOS, sensor locks, Corner Navigation, cover-seeking Gambits, projectile blocking, and the tactical overlays at once. Removal only widens gaps and opens paths, so the Section 8.4 gap rule and the item 7 pathing rule still hold.
    *   **Persistence:** Broken cover stays broken for the rest of the strike, across wave transitions.
    *   **Shatter Feedback:** Each break emits a `COVER_DESTROYED` combat event and a `[COVER] <Prop> destroyed.` log line. The renderer drops the prop meshes and plays a presentation-only shatter: tumbling debris chunks in the prop's body color thrown outward under gravity, an accent-colored spark burst, and a light screen shake. No sound plays.

### 8.17 Procedural Audio (WebAudio, Zero Assets)

All sound is synthesized at runtime on one shared `AudioContext` (`AudioContextService`). The context is created or resumed only inside a user gesture (browser autoplay policy), and a missing context (headless tests) means silence, never an error. Three layers share it, each with its own bus level so they never fight for loudness. Master `volume` (`0..1`, default `0.6`) and `muted` come from Settings and persist in the save (`rogueBlade_audioSettings`); they scale every layer.

1.  **Combat SFX (`CombatAudioService`):** Drains `CombatStore` events once each via a monotonic `seq` cursor. Event mapping: `HIT` plays `shieldDeflect` if the shield absorbed it, otherwise `kineticThud` (KINETIC), `laserShot` (ENERGY), or `slash` (everything else); a `HIT` that broke the shield plays nothing, because its `SHIELD_BREAK` event plays `shieldBreak`; `PROJECTILE_FIRED` plays `laserShot`; `EMP_PULSE` plays `empPulse`; `WAVE_CLEARED` plays `waveClear`. Every other event is silent, including `COVER_DESTROYED` (Section 8.16.10).
    *   **Gain:** `min(1, volume * intensity * 0.35)`. `intensity = 1.25` on a critical or Kinetic Ram `HIT`, else `1.0`.
    *   **Throttle (`SFX_MIN_INTERVAL_MS`):** the same cue cannot replay inside its window, which keeps a 5v3 swarm from clipping: `slash 55`, `kineticThud 65`, `laserShot 60`, `shieldDeflect 55`, `shieldBreak 120`, `empPulse 220`, `waveClear 250` ms.
2.  **UI Cues (`UiAudioService`):** One document-level click listener plays a cue for any `button`, `a[href]`, `[role=tab|switch|radio]`, or element with `data-ui-cue`. Text, panels, and the 3D canvas stay silent. Cues: `tap` (default, a `35ms` 1850 Hz tick), `equip` (part slotted into the Workshop, set with `data-ui-cue="equip"`), and `confirm` (rising two-note chirp for committing a strike, `data-ui-cue="confirm"`). `data-ui-cue="none"` silences a control that plays its own sound (the Settings `Play test sound` button).
    *   **Gain:** `volume * UI_BUS_LEVEL`, `UI_BUS_LEVEL = 0.22`, well under combat SFX.
    *   **Throttle:** `tap 45 ms`, `equip 90 ms`, `confirm 160 ms`, per cue, so a double-tap or a held key does not machine-gun ticks.
3.  **Ambient Beds (`AmbientAudioService`):** Two looping layers that follow the router: `arena` while the URL starts with `/strike-report`, `workshop` on every other route. Switching routes crossfades.
    *   **Workshop (server-room hum):** `55 Hz` sine (`0.5`) + `110.6 Hz` sine (`0.22`, beats against the first at `0.6 Hz`) + low-passed noise at `380 Hz` (`0.6`) whose cutoff swells `±140 Hz` at `0.07 Hz`.
    *   **Arena (tension bed):** `41.2 Hz` sine sub (`0.6`) + `82.4 Hz` sawtooth through a `180 Hz` low-pass (`0.25`) pulsed at `0.5 Hz` with depth `0.2` + band-passed static at `900 Hz` (`0.18`) drifting `±400 Hz` at `0.11 Hz`.
    *   **Bus gain:** `ambientBusGain = clamp(volume, 0, 1) * AMBIENT_BUS_LEVEL` with `AMBIENT_BUS_LEVEL = 0.12`, and `0` when `ambientEnabled` is false, `muted` is true, or the page is hidden (a backgrounded phone must not hum).
    *   **Envelope:** gain glides with time constant `AMBIENT_FADE_TIME_CONSTANT_SECONDS = 0.6`. A layer that has faded out is stopped after `AMBIENT_RELEASE_SECONDS = 3`, and layers are only built while the context is running and some gain is wanted, so a muted game runs no oscillators.
    *   **Preference:** `ambientEnabled` (default `true`) is a device-level listening setting in `AudioPreferencesStore`, stored under `rogueBlade_ambientEnabled`, deliberately outside the versioned save so it survives resets and schema migrations. It silences only the ambient beds; master mute and volume stay authoritative.

### 8.18 Seedable Combat RNG (Replay Contract)

Every random draw in the combat simulation goes through `CombatRandomService.next()`, a uniform value in `[0, 1)`. No formula changes: only where the roll comes from.

*   **Draw sites:** melee crit roll (Section 4.3), evasion roll (Section 5.1) on strikes, glancing blows, and projectile hits, the `iffAccuracy` roll of `act_focus_master_target` (Section 2.H), and Chaos Jitter in the Base AI. `resolveIncomingDamage` takes its roll as a required argument so a caller cannot fall back to `Math.random`. Loot rolls (`StrikeRewardService`), contract generation, and VFX stay outside this contract: they never change a fight.
*   **Seeding:** `initializeEncounter(..., combatSeed?)`. With a seed, the stream is mulberry32 (`createSeededRandom`, the same generator as arena layouts) and entity and projectile ids come from a per-encounter counter (`<seed hex>-<n>`) instead of random UUIDs, because hostile handedness (Section 8.3) hashes the id. Without a seed, `next()` calls `Math.random` and ids stay UUIDs, so live play is unchanged: a contract is not a fixed puzzle.
*   **Replay guarantee:** the same seed, build, layout, and tick sequence yield the same fight. The guarantee holds while the draw order holds, so adding, removing, or reordering a draw changes every seeded outcome. Treat a new draw like a formula change and re-run `npm run sim`.
*   **Simulator pairing:** `npm run sim` seeds run `r` with `combatSeed = 5000 + r * 104729`, the same for every build. Two loadouts therefore start from the same stream. The pairing is partial: after the first differing action the two fights consume draws in different orders and decorrelate. Intervals stay the right comparison; pairing only removes noise until the first divergence.

### 8.19 Special Gambit Attack Visuals (design only, not built)

> **Status:** designed in M2.5 step 4 (2026-12-15). Nothing here is in code; M2.9 step 4 builds it. Bullets are tagged **Owner**, **Proposal** (my recommended option) or **Open**. Every number is a *placeholder* until step 5 (performance budget) measures the arena and a phone-scale contact sheet is reviewed. Mechanics live in Section 2.D2; this section decides only how they look.

#### 8.19.1 Rules for every special effect (Proposal)
1.  **Identify by shape, not colour.** Each special must be recognisable as a silhouette in greyscale at the phone scale (the arena canvas is a `315x315` square on a `375` px phone, measured 2026-12-16, `1050` units across, so `1 unit` is about `0.30` to `0.35 px` and `70u` is about `21` to `25 px`; earlier drafts assumed `375 px`). Colour only separates friend from foe.
2.  **Show one fact.** Each effect exists to answer one question the passive player cannot otherwise answer: *Backstab:* did it hit from behind. *Bladestorm:* who did the chain reach. *Shield Strip:* are shields gone and until when. *Brace:* who is protected or cured. *Plasma Edge:* is the blade lit and how long will it last. An element that answers none of these is cut.
3.  **Four beats, not every special uses all four:** **Commit** (the Gambit fires; the existing Gambit label pop already names it, `GAMBIT_POP_DURATION = 0.95s`), **Travel** (the approach), **Impact** (the hit or release) and **Aftermath** (a mark that shows the state left behind, only where the mechanic has one).
4.  **Passive game, so telegraph = readout, not warning.** The player cannot dodge; the enemy has no reaction to a telegraph. A telegraph exists so the player sees *what was committed and when it ends*.
5.  **Reuse only.** The four chassis material slots, the `3000` triangle rig cap and the existing pools (`slashArcs`, `lightningBolts`, `shatters`, `sparks`, the rig `immunityRingMesh`) are the only building blocks. No new model slot, no new texture, no new material slot (M2.8 locks).

#### 8.19.2 Hard caps (Proposal; concurrency chosen by the owner)
Review alone is not enough on a phone, so M2.9 step 4 enforces them in `arena-vfx.service.spec.ts`, like the triangle cap.

| Constant | Value | Why |
|---|---|---|
| `SPECIAL_FX_MAX_RADIUS` | `160u` (about `57 px`) | Equals `BRACE_RADIUS`, the largest special. Nothing a drone casts is larger than the Warden pulse's neighbourhood. |
| `SPECIAL_FX_MAX_IMPACT_SECONDS` | `0.6s` | Impact and release effects. Aftermath marks are the only longer effects and last exactly as long as the mechanic they show (at most `PROJECTOR_DOWN_SECONDS = 5.0`). |
| `SPECIAL_FX_MAX_CONCURRENT` | `5` (Owner, 2026-12-16: one per drone) | One effect per casting drone, so every cast is visible and nothing is evicted by priority. Aftermath marks (projector down ring, armed Backstab ring, Bladestorm chain pips, cure rings) are not effects: they are small, capped at `8` together by `SPECIAL_FX_MAX_MARKS`, and count in the draw-call budget. Brace's slam ring and guard field are one cast and one effect. Grounding rings reuse the rig `immunityRingMesh` (recoloured), so they add no pool, and Ion-Edge's lit glow is a material state and never counted. The cost is clutter: `5` casters plus a Warden pulse on a `375 px` screen is the worst case the contact sheet must pass. If it fails, lower the cap and restore the priority order Shield Strip and Brace, Backstab, Bladestorm links, Plasma ignite. |
| `SPECIAL_FX_DECAL_ALPHA_MAX` | `0.25` fill, `0.9` line | Keeps the floor and units readable; no screen tint, no full-screen flash. |
| `SPECIAL_FX_MIN_LIFE_SECONDS` | `0.2s` simulation time | At `2X` speed a `0.2s` effect is still `0.1s` (about `6` frames); nothing shorter may carry information. |
| `SPECIAL_FX_MAX_DRAW_CALLS` | `12` extra | Placeholder; Section 8.20.3 proposes keeping `12` and bounds the arena total. |
| Allocation | `0` per frame | Every effect takes a pre-built pooled mesh, shared unit geometry scaled by `mesh.scale`, and mutates opacity or colour only. |
| Hit-stop and shake | existing only | No special adds a new shake or hit-stop constant. Backstab uses the crit path (`SHAKE_CRIT_IMPULSE`, hit-stop, `HIT_STOP_COOLDOWN_SECONDS = 0.25`). Brace uses `SHAKE_COVER_IMPULSE`. Bladestorm links and Shield Strip use none. |

**Existing code violates the allocation rule today (found 2026-12-15).** `ThreeArenaRendererService.syncPulses` clears `pulseGroup` and builds a new `TorusGeometry`, `RingGeometry` and two materials per pulse **every frame** while a pulse is alive. Brace and the Warden pulse are the same shape of effect, so M2.9 step 4 must first move the Warden pulse onto the pooled ring (scaled, opacity-mutated) and build Brace on it. (Done 2026-12-18 in `ThreeArenaRendererService`, with projectiles and tethers; see 8.20.6.) Adding Brace on the current pattern would double the churn exactly when a Warden is on screen.

#### 8.19.3 Colour policy (Owner, 2026-12-16: reserved lime + white-hot)
Hues already carry meaning and most are taken:

| Hue | Already means |
|---|---|
| Cyan `22d3ee` / `67e8f9` | EMP damage, SOLO role, arena border, Warden pulse ring, Shield Flare immunity ring |
| Sky blue `38bdf8` | Slashing damage, shields and shield hits |
| Amber `f59e0b` | Kinetic damage, MASTER role, tether |
| Red/rose `f43f5e` / `fb7185` | Energy damage, enemy kill burst, Guardian/Scythe/Phalanx |
| Violet `a855f7` / `c084fc` / `a78bfa` | Warden and Arc Lash, SLAVE role |
| Magenta `f0abfc` | Chaos ring |
| Yellow `facc15`, orange `f97316` | Energy projectiles, Phalanx core |

Unused as a ring or effect hue: **lime** (only an emerald server-rack prop trim exists) and **white-hot** (only the Kinetic projectile streak). **Chosen policy (Owner). White is not unique:** the hostile Kinetic projectile is `0xf8fafc` (small streaks, never rings), so lime is the discriminator, white-hot is only the core. Hit sparks keep their damage-type hue; lime applies to the special's own meshes (X-cut, link lines, rings). The Ion-Edge lit ring is the one exception and keeps the blade hue (it is the glow slot). **Rule:** every drone-cast special effect uses a white-hot core `0xf8fafc` with a lime edge `SPECIAL_FX_HEX = 0xa3e635`; hostile effects keep their current hues, so a ring in lime is always ours and a ring in cyan or violet is always theirs. **Honest weakness:** five specials share one hue, so shape alone separates them; red-green colour blindness is covered by the white-hot core and by shape, not by hue.

#### 8.19.4 Per-special effects (Proposal)

| Special | Commit | Travel | Impact | Aftermath |
|---|---|---|---|---|
| Backstab (Dagger) | needle trail: the Dagger trail narrows to `0.6x` width and turns white-hot for the `1.5s` Flank Maneuver; armed ring (see below) | needle trail | **X-cut**: two crossed slash arcs plus white core flash on the target (`0.2s`), exit sparks thrown *through* the target | rear mark `0.5s` |
| Bladestorm (Shuriken) | spin-up: `spinGroup` rate `x3` over `0.2s` | existing strike trail widening (`1.65x`) in lime-white | per link: existing slash arc and `5` sparks; straight link line to the next victim (`0.25s`) | chain pips `0.6s`, spin-down `0.3s` |
| Shield Strip (Disc) | rim glow `x1.5` for the approach | existing trail | **rim sweep**: a thin ring from body radius to `70u` over `0.2s`; every stripped shield plays the existing shatter | projector ring marks the `5s` window |
| Brace (Sphere) | sphere squash to `0.82` height for `0.2s`, spring back | none (it does not move) | **slam ring** to `90u` in `0.25s`; **guard field** dashed ring to `160u` in `0.35s`, holds and fades over `0.25s` (total `0.6s`, the impact cap) | lime grounding ring on each protected ally for as long as its `empGroundingTimer` runs (`2.0s` from Brace, `3.0s` after reboot); cure snap on a cured ally |
| Plasma Edge (Ion-Edge) | ignite: ring emissive `0.15 -> 2.4` in `0.25s`, settle to lit level | normal trail | no extra effect: the cut shows as an intact shield dome with a hull flash | lit glow state |

Details:

*   **Backstab armed ring (Proposal).** From commit, a thin lime ring of radius `2.2x` body radius shrinks onto the Dagger over `BACKSTAB_WINDOW_SECONDS = 2.0s`. Shrinking is the clock. Unspent at expiry it fades in `0.2s` with no spark, so a wasted window is visible. One ring per Dagger.
*   **Backstab reads only if facing reads (dependency, Proposal).** Enemies show no facing today. M2.9 step 5 draws the Guardian frontal shield arc as a faint floor wedge (`SPECIAL_FX` alpha `0.2`, one pooled mesh per Guardian). Without it a rear hit looks identical to a front hit and Backstab has no readout. If the arc is cut, cut the X-cut's claim too and keep only the crit flash.
*   **Bladestorm chain pips.** A small ring (`1.3x` victim radius) on each victim hit by this cast, at most `4`. They show which targets the chain reached. The chain range (`180u`) exceeds `SPECIAL_FX_MAX_RADIUS`, so it is **not** drawn in play; it appears only in the existing tactical-overlay mode (`syncTacticalOverlays`) as a range ring. Link lines reuse the `lightningBolts` pool with jitter `0` and the lime hue, so the Warden's violet jagged arc and the Shuriken's straight lime line never look alike.
*   **Bladestorm noise control.** Link hits suppress hit-stop and shake (otherwise `4` links in `2.0s` exceeds the `0.25s` hit-stop cooldown and the arena stutters). Spin-up and spin-down change only the existing spin rate; no mesh is added.
*   **Shield Strip.** The sweep ring is small (`70u` is about `25 px`, barely beyond the drone's own `~12 px` radius), so the shatter domes on the victims carry the information; the sweep is the accent, not the readout. The **projector ring** (needs M2.9 step 5): while the projector lives, a thin sky-blue `0.35` alpha floor ring at its projection radius with slow rotating dashes; on break it splits into `6` arcs that fly outward (the shatter pool) and the emitter on the Phalanx goes dark; during `PROJECTOR_DOWN_SECONDS` a dim **lime dashed ring** (it is our window, so it takes our hue; the live projector ring stays shield sky blue because the projector is hostile) stays on the floor and its dash gaps close as the timer runs, so the player sees the window end; on expiry a `0.3s` sweep re-forms the ring. **Constraint:** the projection radius must be `<= SPECIAL_FX_MAX_RADIUS` or the ring is replaced by per-ally brackets (decided in step 5).
*   **Brace vs the Warden pulse (the confusable pair, Proposal).** Both are expanding rings near `150-160u`. They must differ in three ways at once: **hue** (Brace lime-white, pulse cyan), **height** (Brace floor decal at `y = 2`, pulse torus at `y = 14`), **line** (Brace dashed and thick, pulse solid and thin). A grounded ally hit by a pulse shows `4` lime deflect sparks instead of the `300ms` stun hit flash and does not droop. `empGroundingTimer` already exists in the simulation (set after reboot) with no visual; this section gives it the lime grounding ring, which also shows the post-reboot protection.
*   **Brace honesty on shields.** Brace does not stop the Warden's shield collapse (D2.6); it must not look like a shield. It uses no dome and no cyan, and the grounding ring is thinner than the Shield Flare immunity ring, which stays cyan and solid. The two rings must never be confused: Flare blocks all damage, Brace only stun.
*   **Brace cure.** A `STUNNED` ally snaps upright over `0.2s` (droop removed), core flashes white `0.2s`, one lime ring at body radius expands to `2x`. Without this the cure is invisible.
*   **Plasma Edge.** The ring is the `glow` material slot, which exists per rig (`createChassisMaterials`), so state is written to that material's emissive intensity with no allocation. **Rule: on Ion-Edge the plasma state owns the glow slot, not the blade.** Unlit is always `DIM_GLOW_EMISSIVE_INTENSITY = 0.15`, even with a glowing Energy Blade; otherwise a lit and an unlit Ion-Edge with an Energy Blade would look the same. This breaks the "any blade upgrade visibly lights up" rule (game_design.md Section 9.1) for Ion-Edge only; accepted because the ring is the form's whole identity.
*   **Plasma charge tell (Owner, 2026-12-16: three states, flicker when low).** A drone shows three states at `30 px`, not a percentage: **unlit** (`0.15`), **lit** (`1.6`, ring scale `1.12`, white-hot tint toward the blade hue), **lit-low** when `energy < PLASMA_RELIGHT_FRACTION x maxEnergy` (`0.40`): the ring flickers between `0.6x` and `1.0x` of the lit level at `4 Hz`, which is the warning that auto power-down (`<= 20 EU`) is near. Transitions blend over `0.25s`. Power down (Gambit or auto) collapses the ring to unlit in `0.3s` with `4` sparks. Ignite adds `8` sparks once.
*   **Lit hit readout.** A lit hit that bypasses a personal shield shows the shield dome **unchanged** and the hull flash on the core, because the strike does not hit the shield (D2.7). That mismatch is the tell. Hit sparks use the white-hot core, not the shield sky blue. A projected-shield hit (Phalanx) shows normal shield sparks, which is honest.

#### 8.19.5 Review protocol (Owner rule: caps plus phone-scale review)
The first M2.9 step 4 PR attaches, before it leaves draft:
1.  **Contact sheet:** `3` seeds x the three beats (Commit, Impact, Aftermath) for each of the five specials at phone viewport (`375x812`, arena canvas `375x375`, `deviceScaleFactor 2`, `ISO`), plus `TOP`.
2.  **Worst-case frame:** `5` drones all casting, a Warden pulse and `3` Carrier adds on screen at `2X` speed. It must stay readable with all `5` effects live; if it does not, the cap falls and priority eviction returns.
3.  **Blind-identify test:** the owner names each effect on a label-less crop. A special that is misread is a failed design, not a failed viewer.
4.  **Perf number:** frame time with and without the effects on the step 5 reference phone budget.

#### 8.19.6 Risks (what is not measured)
*   **No pixel has been drawn.** Everything above is reasoned from the existing code and a `~0.36 px/unit` scale estimate; the sizes may all be wrong at real scale.
*   **Palette is nearly full.** One reserved lime hue is a policy, not a proof; it may clash with the Hull and Blade finishes or the arena floor once drawn.
*   **Facing and the projector ring depend on step 5 builds.** Backstab and Shield Strip aftermath are unreadable until those exist; build order in M2.9 must put step 5 first (the roadmap already orders step 4 after it).
*   **One per drone may clutter.** Five simultaneous effects plus a Warden pulse and Carrier adds on a phone is the owner's choice over a tighter cap; the worst-case frame in the review protocol decides whether it survives.
*   **Audio is not designed here.** Each special needs a cue in `CombatAudioService` (Section 8.17) with a throttle; it is a step 4 task, not decided in M2.5.
*   **Ion-Edge unlit hides blade upgrades** (rule above).

### 8.20 Combat Visual Performance Budget (design only, not built)

> **Status:** designed in M2.5 step 5 (2026-12-16). Measurements and limits: `docs/research/effects-performance-2026-12.md`. Bullets are tagged **Owner**, **Proposal** (recommended) or **Open** (owner decides). **No real phone has been measured**: every frame-time number is a CPU-throttled container proxy, so the targets below are gates only after one device run with the same probe.

#### 8.20.1 What the baseline showed
*   Today's arena costs about `5 ms` of main-thread time per frame at `1x` CPU and about `15` to `24 ms` at the `4x` to `6x` mid-range proxy (`p95` `30` to `50 ms`), with `134` draw calls (`p50`, `205` max) and `7.4k` triangles, **before any special effect**.
*   A shader is relinked on every frame that has a projectile or pulse (`64%` of frames at `1x`), `+8 ms` (`4x`) to `+14 ms` (`6x`) on those frames. Building `8.19` on this pattern fails the budget on its own.
*   Pooled effects cost about `1.5` to `2 ms` at the proxy, so the five-effects-plus-pulse worst case fits **if and only if** the churn is removed first. Fill rate is not the constraint (`8.19`/research doc: under one extra full-screen blend).

#### 8.20.2 Targets (Owner, 2026-12-18: profile B, 60 target and 30 floor)
| Profile | Frame rate | Worst-frame JS budget at reference phone | Effect |
|---|---|---|---|
| A: strict 60 | `60 fps`, `16.7 ms` | `p95 <= 12 ms` | Today's code already fails at the `4x` proxy (`p95 30 ms`); needs the churn fix and a diet of the sim tick. Highest risk of cutting effects. |
| **B: 60 target, 30 floor (Owner, chosen)** | target `60 fps`; floor `30 fps` (`33 ms`) in the worst-case frame | `p50 <= 16 ms`, `p95 <= 28 ms` at the `4x` proxy | Matches the passive auto-battler: nothing is twitch input, so a `30 fps` floor is playable, and today's code passes at `4x` once the relink is removed. |
| C: 30 fixed | `30 fps` cap | `p95 <= 28 ms` | Halves battery and heat, but visible judder on fast Dagger and projectile motion; the cap is a product choice, not a budget. |

#### 8.20.3 Hard budgets (Proposal; tune after one device run)
Enforced like the triangle cap where jsdom allows, otherwise by the `perf` probe (`performance-budget/bench.cjs`, to become `npm run perf` in M2.9 step 4).

| Constant | Value | Why |
|---|---|---|
| `ARENA_MAX_DRAW_CALLS` | `240` | Observed max `205` in Tier III with five drones; leaves room for the `12` effect draws and the marks. |
| `SPECIAL_FX_MAX_DRAW_CALLS` | `12` extra (replaces the `8.19.2` placeholder; `8.19.2` already counts marks in it) | One pooled mesh per effect, `5` effects plus `8` marks needs shared meshes; if marks exceed it the marks batch, not the budget. |
| `SPECIAL_FX_MAX_TRIANGLES` | `3000` extra | Ring `32` segments is `64` triangles, a radial-`4` torus about `256`; `12` meshes stay far below. |
| `ARENA_MAX_TRIANGLES` | `15000` | Observed max `9.2k`; the five-rig theoretical cap is `15000` (`5 x 3000`). |
| Per-frame GPU resource churn | `0` geometry, material or program creations in steady state | The measured cost driver. Spec asserts pool sizes are constant; the probe asserts `0` `linkProgram` and `0` `bufferData` per frame after warm-up. |
| Effect main-thread cost | `<= 2 ms` at the `4x` proxy, `<= 1 ms` at `1x` | Measured pooled cost with margin. |
| Resident basic material | `1` | Keeps the basic-material shader alive so one-off materials never relink. Cheap stopgap if the pool work slips. |
| `MAX_DEVICE_PIXEL_RATIO` | stays `2` | Already capped; `dpr 3` phones render `0.44x` the pixels they could. |

#### 8.20.4 Degrade ladder (Owner, 2026-12-18: full ladder)
If the frame time over a `2 s` window exceeds the profile's floor, step down one rung at a time and never step back up inside the same fight (no oscillation):
1.  Hide Aftermath marks and Bladestorm chain pips (information loss: small; they are readouts, not effects).
2.  Lower `setPixelRatio` to `1.5`.
3.  Lower `SPECIAL_FX_MAX_CONCURRENT` from `5` to `3`, using the `8.19.2` priority order (Shield Strip and Brace, Backstab, Bladestorm links, Plasma ignite). This reverses the owner's one-per-drone choice only under load.
4.  Stop (no further rungs): below this the arena is too slow for the content; report it, do not silently cut gameplay.
Chosen: **full ladder**. Rejected: **rungs 1 and 2 only** (never reduces concurrency, but may stay slow), **no ladder** (single quality, a slow phone is a slow phone). Rung `3` touches the one-per-drone choice of `8.19`; the owner approved it for load only.

#### 8.20.5 Battery and thermal (Owner, 2026-12-18: no cap for now)
*   A real battery or heat figure needs a device and a `10`-minute fight; none exists. Until then the proxy for it is the work per frame: draw calls, uploads, relinks and allocation above.
*   Options: **no cap (Proposal)** and rely on the budget; a **Settings "Battery saver"** toggle (`30 fps`, `dpr 1.5`) built after the device run, sized from the measured drain; or **auto 30 fps** on `navigator.getBattery().level < 0.2` (not available in Safari). Chosen: the first. Add the second only if the device run shows throttling.

#### 8.20.6 Pre-requisites that must land before the effects (pulse, projectiles, tethers done 2026-12-18)
1.  **Done:** the Warden pulse, projectiles and tethers are pooled (`arena-effect-pools.utils.ts`, `ThreeArenaRendererService`): objects are shown or hidden, geometry is rewritten in place, materials are shared. The look is unchanged (pulse torus rewritten to match `TorusGeometry(r, tube, 8, 32)`, specs compare against Three.js). Measured effect: `docs/research/effects-performance-2026-12.md`, section "After pooling".
2.  **Still open:** `ArenaVfxService` event effects (shatters, slash arcs, lightning bolts, immunity rings, kill chunks) are also created and disposed per event, not pooled, although `8.19.1` calls them pools. They are the remaining source of shader relinks and uploads (about `13%` of frames at `1x`). M2.9 step 4 must pool them before it adds more event effects.
3.  Tactical overlays (opt-in) rebuild several geometries per drone per frame; they are outside the budget and the UI toggle must say so, or they get pooled.
4.  The resident basic material stopgap is not needed for the pooled paths: pooled materials keep their shaders alive.

#### 8.20.7 Risks (what is not measured)
*   **No device.** All frame times are throttled-CPU proxies; the GPU path (tile-based mobile GPUs, MSAA resolve, driver shader cache) is untested. The relink may be cheaper on a phone with a binary cache, so the gain of fix `8.20.6.2` may be smaller than the `+8 to +14 ms` here.
*   **One fight per setting.** The `5 ms`/`15 ms`/`24 ms` figures have no interval.
*   **Heap growth `0.65` to `1.0 MB` per frame is unattributed** (it may be engine and Angular, not Three.js). A GC pause on a phone is not modelled.
*   **Elites and Carrier adds are not on screen yet.** The worst frame in `8.19.5` (`3` Carrier adds) adds draw calls the baseline does not include.
*   **The pixel scale in `8.19.1` was `375 px`; measured is `315 px`.** Readability numbers (`70u` is `21` to `25 px`) shrink about `16%`; the contact sheet must be made at `315 px`.
