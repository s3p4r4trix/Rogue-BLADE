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
To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:
`npx vitest run`

# ✅ Live Features

* **Substrata Visual Identity & Illustrated Hub:** Canonical dark underground bunker + translucent emerald/cyan/amber holographic HUD with 4 text-free WebP room backdrops (`rogue-os`, `workshop`, `genesis`, `liberation`), Illustrated Room Portal Cards in Resistance HQ showing live bay/gambit/decoder/threat telemetry, and a `Room Backdrops: ON/OFF` contrast toggle in Settings.
* **Hardware Workshop & Live 3D Turntable:** Assemble Smart-Shuriken loadouts across 1–5 Drone Bays with a shared bay switcher, Semi-AI module slot, `SOLO` / `MASTER` / `SLAVE` squad link controls, overhead schematic Diagnostics HUD, a visual 5-chassis selector strip (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`), and a transparent (`alpha: true`) Three.js 3D turntable showcasing procedural PBR silhouettes.
* **Routine Compiler (Rogue OS):** Program priority-ordered 1–5 IF/THEN AI overrides per Drone Bay along a glowing emerald/amber vertical priority rail down to `DEFAULT FALLBACK`, paired with a live wireframe hologram Shuriken telemetry rig (desktop left panel, collapsible on mobile).
* **Genesis Chamber:** Reverse-engineer Zenith tech into Workshop blueprints (23 hardware components, Drone Bays 2–5, and Semi-AI modules) with an animated Zenith Monolith Active Decoder stage, a 4-category Containment Canister progress strip, and a dedicated Squad Expansion queue (`Active Bays: X / 5`).
* **3D Isometric Combat Arena & Procedural WebAudio:** Lazy-loaded Three.js 3/4 isometric diorama (`CAM: ISO / TOP` toggle) with upgraded procedural `UnitVisualRig` models for all 5 Form Designs and 4 Zenith archetypes, FPV thrust-vectoring agility (`2.2x` weight-scaled turn-snap, active Gambit speed bursts, and high-G whip-turn orbits), ~35° FPV dive-pitch and turn-banking roll, speed-reactive luminous ribbon trails, 3D crescent slash-arc impact meshes, weight-scaled enemy hit-recoil, 35ms crit/Kinetic Ram micro hit-stop, directional hit sparks, shattering shield domes, 3D EMP torus waves, wave transition banners, micro-screenshake, Master/Slave energy tethers, Chaos jitter rings, Withdrawn ghosts, brief projected Gambit pops, deterministic 16-direction Context Steering, Zenith archetype AI with tier-scaled predictive lead-aim, and procedural WebAudio SFX with mute/volume controls in Settings.
* **Liberation Strike & Squad Telemetry:** Tiered multi-wave combat contracts (`Tier I`–`IV`, `1–3 WAVES` badges, pre-flight role chips), compact mobile-first `Squad Vitals` and `Hostile Targets` telemetry, and per-drone `Squad Outcome` settlement reports.
* **Local Persistence:** Versioned `localStorage` save state (`rogueBlade_saveVersion`, schema `m2-2`) with automatic in-place migration.

For upcoming milestones, see [docs/roadmap.md](./docs/roadmap.md).

# ⚙️ Hardware & Programming Synergy

The strategic depth of **Rogue:BLADE** comes from the modular interaction between physical components and software routines:

* **Anti-Grav Engines:** Define speed, evasion, and acoustic stealth profiles.
* **Hull Materials:** From lightweight **Plasteel** to near-indestructible **Neutronium-Cast**.
* **Sensors (Software Keys):** Equipment like **Terahertz Arrays** or **Lidar** are required to unlock specific AI triggers (e.g., "IF Enemy: Obscured").
* **Blades & Edges:** Specialized damage types, from **Vibro-Blades** for armor-piercing to **Plasma Cutters** for shield disruption.

# ⚖️ License & Copyright

Copyright (c) 2026. All Rights Reserved.

This repository and its contents are strictly private and proprietary. Unauthorized copying, modification, distribution, or use of this code and game concept, via any medium, is strictly prohibited.
