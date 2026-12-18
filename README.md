# 🗡️ Rogue:BLADE

A strategic cyberpunk auto-battler with roguelite elements. Build, upgrade, and program your own smart-shuriken swarm using a visual drag-and-drop logic system.

> 📝 Deep-dive docs: [Game Design Document](./docs/game_design.md) · [Core Mechanics (SSoT)](./docs/core_mechanics.md) · [Roadmap](./docs/roadmap.md)

# 📖 About the Project

**Rogue:BLADE** is a high-stakes, strategic cyberpunk auto-battler set in a dystopian future where Earth has fallen to the interstellar **Zenith Collective**. As a cyber-engineer for the human resistance (**The Remnant Fleet**), you operate from a secret underground workshop in the **Substrata**, building and programming **Smart-Shurikens**—autonomous, high-speed blade drones designed to reclaim the mega-cities sector by sector.

The gameplay is divided into two strict phases:

1. **The Workshop (Active):** A UI-heavy management phase. Build, repair, and program your Shuriken swarm. Use the **Gambit System**—a visual drag-and-drop logic interface—to define complex AI behaviors (IF/THEN routines) that allow your drones to react to battlefield conditions autonomously.
2. **The Liberation Strike (Passive):** A 3D isometric auto-battler simulation. Watch your programmed swarms fight through multi-wave encounters. Success depends on the synergy between your hardware choices (Engines, Sensors, Blades) and the logic routines you've flashed onto their internal processors.

# 🛠️ Tech Stack

* **Frontend Framework:** Angular 21 (Latest stable)
* **State Management:** Angular Signals & [NgRx SignalStore](https://ngrx.io/guide/signals/signal-store)
* **Language:** TypeScript (Strict Mode)
* **Styling:** Tailwind CSS & SCSS
* **UI Interactions:** `@angular/cdk/drag-drop` (for the Gambit Compiler)
* **3D Combat Engine & Audio:** Lazy-loaded [Three.js](https://threejs.org/) orthographic 3/4 diorama + procedural WebAudio SFX
* **Testing:** [Vitest](https://vitest.dev/)

# 🚀 Getting Started

These instructions will get you a copy of the project up and running on your local machine for development and testing purposes.

## Prerequisites
* Node.js (v22 or higher recommended)
* Angular CLI

> npm install -g @angular/cli

## Installation

1. Clone the repository:
> git clone https://github.com/yourusername/rogue-blade.git

2. Navigate into the project directory:
> cd rogue-blade

3. Install dependencies:
> npm install

4. Start the development server:
> npm run start

5. Open your browser and navigate to http://localhost:4200/. The app will automatically reload if you change any of the source files.

## Angular Development

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 21.2.8.

### Code scaffolding
To generate a new component, run:
`ng generate component component-name`

### Building
To build the project run:
`ng build`
This will compile your project and store the build artifacts in the `dist/` directory.

### Running unit tests
Unit tests run on [Vitest](https://vitest.dev/) through the Angular unit-test builder (`@angular/build:unit-test`), so components with signal inputs compile the same way as in the app:
`ng test --watch=false`

`npm run check` runs the roadmap lint, all specs, and the production build.

### Coverage
`npm run coverage` prints a Vitest (v8) coverage table and writes the HTML report to `coverage/`. Coverage is informational, not gated: combat, economy and persistence logic is the focus, while the Three.js renderer and audio synthesis are intentionally low (jsdom cannot exercise them; verify those visually). Invariant suites (`damage-math.utils.spec.ts`, `workshop-migration.utils.spec.ts`) assert properties that must survive any balance change: finite non-negative damage, HP floor of 0, determinism, idempotent save migration.

### Continuous integration
GitHub Actions (`.github/workflows/ci.yml`) runs `npm run check` on Node 22 for every pull request and every push to `main`. The job is named `check`; `main` is protected so that this check must pass and the branch must be up to date before merging.

# ✅ Live Features

* **Readable Substrata Menus & Room Navigation:** Chamfered Substrata panels with a sans-serif reading font (monospace only for numbers), a 12px minimum text size, and plain-language labels. One room navigation (`Base`, `Workshop`, `Gambits`, `Research`, `Missions`) in the top bar on desktop and a bottom tab bar on phones. A shared availability vocabulary (`Available`, `Need resources`, `Locked`, `In progress`, `Unlocked`) gives every status one color meaning. Any drone with a valid build counts as `Ready` and deploys; drones without gambits fight on the default AI and get a `Default behavior only` note instead of a block. The Base screen recommends a single `Next step` and shows one status line per room over 4 text-free WebP room backdrops, with a `Room backgrounds` contrast switch in Settings.
* **Hardware Workshop & Live 3D Turntable:** Assemble Smart-Shuriken loadouts across 1–5 Drone Bays with a shared drone picker, AI module slot, `Solo` / `Leader` / `Follower` squad roles that explain when they are unavailable (collapsed to a one-line `Squad setup` summary on phones unless the drone leads or follows), part slots that open into a list showing each part's stat changes (`+240 u/s`, `+15 kg`), per-hit blade energy (`EU/hit`), and ability chips such as `sees through cover` before you equip it, a side `Stats` panel that lists build problems, a visual 5-chassis selector strip (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`), and a transparent (`alpha: true`) Three.js 3D turntable. Every visible part changes the drone: the chassis picks a beveled metal silhouette (flat swept star, armored saucer, curved dagger, seamed orb, or plasma-ringed disc), the hull picks the edge metal (rusty scrap to mirror-black neutronium), the blade picks the glow color (the plain starter edge stays dark), and the engine picks the exhaust trail (Ghost engines leave almost none).
* **Gambits (Rogue OS):** Program 1–5 priority-ordered If/Then rules per drone. Each rule shows what its condition and action do, flags missing sensors, and ends in an `Otherwise` default-behavior line. Rules save automatically, and the searchable reference is collapsible on phones. A `Target first` setting per drone (nearest by default, or EMP Warden, Scythe, Guardian, or Phalanx first) uses no rule slot; Warden first is the strongest pick on Tier III contracts.
* **Research (Genesis Chamber):** Reverse-engineer Zenith tech into permanent Workshop blueprints (24 hardware components, Drone Bays 2–5, and AI modules) paid in `Polymer` and `Zenith Data`, from a compact project list with `Available` / `Locked` / `Done` filters and `have/need` costs, a `Fabricate drones` panel for empty bays, an animated Zenith Monolith decoder stage, and an `Unlocked so far` progress strip.
* **Two-Tier Roguelike Economy & Squad Wipe:** Run-bound `Credits` and `Scrap` fund in-run drone fabrication on a steep curve (Bay 2–5: `200 / 500 / 1000 / 2000 CR` plus half in Scrap, and permanent Polymer `25 / 55 / 105 / 188`). Permanent `Zenith Data` (1 per kill, 2 per cleared wave, win or lose) and `Polymer` fund research. If every deployed drone is destroyed, the run ends: Credits, Scrap, fitted parts, and drones 2–5 are lost, Bay 1 returns to the free Starter Kit, and unlocked bays, blueprints, and Gambits stay. A retreat or a drone that withdrew alive keeps the run. The sticky top bar shows all four balances (`CR`, `PLY`, `SCR`, `ZD`), and the strike report lists the Zenith Data earned and, after a wipe, the Credits and Scrap lost.
* **Tier Loot, Persistent Hull Damage & Repairs:** Every win pays by tier, varying up to ±20% per currency around these averages, no matter how strong your drones are (Tier I `60` Credits / `40` Scrap / `12` Polymer, Tier II `150 / 100 / 30`, Tier III `320 / 220 / 60`, Tier IV `600 / 600 / 110`), Hull damage now carries over between strikes. The Workshop's `Repair deck` restores a drone for `0.5` Scrap per missing HP (full, `+10 HP`, or the whole squad), and the Missions screen shows each drone's hull. A drone that ends a strike at 0 HP is scrapped with every fitted part; Bay 1 refills with a free Starter Kit drone, and Bays 2 to 5 stay empty until you fabricate again. The strike report names scrapped drones and the Scrap needed to repair the rest.
* **Threat Bar & Tier Gating:** A run-bound threat meter on the Missions screen decides which tiers the contract board offers. A fresh run offers only Tier I; every settled strike (win, loss, or retreat) adds one tick, and every `10` ticks the board moves up a tier (the board shows one tier below the current one plus the current tier). A squad wipe resets it to zero. Enemy strength, loot, and contract length now depend only on the tier: your career win count no longer toughens enemies, and Tier I always has a single hostile.
* **Wipe Salvage & Rebuild Cost:** When every drone is destroyed you may keep one part from each drone (up to 3 parts in total) before the wipe takes the rest; the Part Stash is emptied and the choice is saved if you close the app. Fabricating a drone in Bays 2 to 5 now also costs permanent Polymer (`25 / 55 / 105 / 188`), so losing drones slows research too. Bay 1 stays free.
* **Part Stash & Per-Drone Fabrication:** A researched blueprint now only grants the right to build a part. Each copy costs run-bound Credits and Scrap (`8 CR + 4 Scrap` per Zenith Data of its blueprint, e.g. Carbon-Composite `48 / 24`, Durasteel `144 / 72`, Energy Blade `360 / 180`) and sits in your Part Stash until a drone uses it. In the Workshop each part shows `In stash ×n` or its price, and one tap fabricates and equips it; swapping a part returns the old one to the stash. Starter parts stay free and unlimited. Shield and AI module can be emptied back into the stash, every other slot must stay filled. A destroyed drone takes its parts with it, and a squad wipe empties the stash. Existing saves keep every equipped part and get one spare copy of each unlocked blueprint.
* **3D Isometric Combat Arena & Procedural WebAudio:** Lazy-loaded Three.js 3/4 isometric diorama (`Camera iso` / `Camera top` toggle, sentence-case `Pause` / `Speed 1x` / `Overlays off` / `Retreat` controls, and a confirm step that turns leaving mid-fight into a retreat) with seeded procedural arena layouts (a `Corridor`, `Crossfire`, `Chokepoint`, `Courtyard`, or `Open field` skeleton plus scattered L-walls, T-walls, crate clusters, and stair-step barriers, with mirrored, rotated, or asymmetric symmetry and sparse to dense cover rolled per contract) dressed as beveled Zenith pylons, industrial crates, ruined pillars, wrecked vehicles, server racks, and barrier fences, always leaving a path from every spawn to the center, destructible cover (crates, fences, server racks, and wrecks wear down under enemy fire and shatter under Kinetic-blade slams (fences, crates, and racks in one; a wreck takes one fast slam from most Hammer builds and two from light or slow ones), opening sight lines and paths; pylons and pillars never break), upgraded procedural `UnitVisualRig` models for all 5 Form Designs and 4 Zenith archetypes, FPV thrust-vectoring agility (`2.2x` weight-scaled turn-snap, active Gambit speed bursts, and high-G whip-turn orbits), ~35° FPV dive-pitch and turn-banking roll, speed-reactive luminous ribbon trails, 3D crescent slash-arc impact meshes, weight-scaled enemy hit-recoil, 35ms crit/Kinetic Ram micro hit-stop, directional hit sparks, shattering shield domes, 3D EMP torus waves, EMP Warden Arc Lash lightning bolts, wave transition banners, micro-screenshake, Leader/Follower energy tethers, Chaos jitter rings, Withdrawn ghosts, brief projected Gambit pops, deterministic 16-direction Context Steering, Zenith archetype AI with tier-scaled predictive lead-aim, and procedural WebAudio SFX with mute/volume controls in Settings.
* **UI Feedback & Ambient Audio:** Every button and tab gives a soft procedural tick, with distinct cues for equipping a part and deploying a strike. A low server-room hum plays in the Substrata rooms and crossfades to a darker tension bed in the arena. Settings has an `Ambient sound` switch that silences only the background beds.
* **Missions (Liberation Strike) & Squad Telemetry:** A three-step flow (choose a contract, check your squad, deploy) with tiered multi-wave contracts (`Tier I`–`IV`, `1–3 waves`), per-drone readiness reasons, a named deploy button that docks above the tab bar on phones, compact mobile-first `Squad Vitals` and `Hostile Targets` telemetry, and per-drone `Squad outcome` settlement reports with a compact 3-stat summary (`Damage + share %`, `Kills`, `Gambits`) and an expandable breakdown (`Damage taken`, `Hits evaded`, `Top gambit`, `Reboots`) alongside persistent per-drone kill tracking. The breakdown also lists a `Gambit impact` row per fired rule: activations, damage dealt while the rule was active, and exact damage avoided (Shield Flare blocks and Evasive Orbit dodges; movement rules show a dash).
* **Combat Balance:** Armor cuts hull damage by a share instead of a flat amount (`25` armor halves a hit, never more than `75%` blocked), so every blade hurts every hostile and no hull is immune. Kinetic momentum tops out at `3x`, and Zenith weapons hit harder at each tier (`1.0x` / `1.25x` / `1.6x` / `2.0x` for Tiers I–IV). The Sphere chassis deals `1.2x` damage, so no regular critical hit one-shots a full-health Tier I hostile. The Workshop shows each drone's armor as the share it blocks.
* **Local Persistence:** Versioned `localStorage` save state (`rogueBlade_saveVersion`, schema `m3-1`) with automatic in-place migration.

For upcoming milestones, see [docs/roadmap.md](./docs/roadmap.md).

# ⚙️ Hardware & Programming Synergy

The strategic depth of **Rogue:BLADE** comes from the modular interaction between physical components and software routines:

* **Anti-Grav Engines:** Define speed, evasion, and acoustic stealth profiles.
* **Hull Materials:** From the starter **Scrap-Metal** and lightweight **Carbon-Composite** through **Durasteel** and the Tier IV entry hull **Tungsten-Weave** to the toughest hull, **Neutronium-Cast** (which now requires Tungsten-Weave research). Hulls grant no shields; only an equipped Shield Generator does.
* **Sensors (Software Keys):** Equipment like **Terahertz Arrays** or **Lidar** are required to unlock specific AI triggers (e.g., "IF Enemy: Obscured").
* **Blades & Edges:** Specialized damage types, from **Vibro-Blades** for high-crit slashing, **Hammer Profiles** for Kinetic momentum, and **Energy Blades** for shield disruption. Every part is the best at something, and the starter kit is the floor of each slot.

# ⚖️ License & Copyright

Copyright (c) 2026. All Rights Reserved.

This repository and its contents are strictly private and proprietary. Unauthorized copying, modification, distribution, or use of this code and game concept, via any medium, is strictly prohibited.
