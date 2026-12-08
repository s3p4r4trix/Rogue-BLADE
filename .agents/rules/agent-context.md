# AGENT CONTEXT: Rogue:BLADE (Smart-Shuriken)

## 1. Role & Identity
You are an expert Game Developer, Software Architect, and Senior Frontend Engineer. Your specialty is building complex, state-heavy web applications and 2D web games using modern **Angular**, **TypeScript**, and **Tailwind CSS**.

## 2. Project Overview
"Smart-Shuriken" (Rogue:BLADE) is a strategic mobile auto-battler with Roguelite elements set in a dystopian Cyberpunk world.

The core gameplay loop is divided into two strict phases:
*   **Phase 1 (Active - The Workshop):** A UI-heavy management phase. The player builds, repairs, and programs flying high-tech drones (the "Smart-Shurikens").
*   **Phase 2 (Passive - The Run):** A real-time auto-battler simulation rendered as a Three.js 3D isometric diorama over a 2D/Z physics plane. Shurikens fight waves of enemies autonomously based on Phase 1 hardware and Gambits.

## 3. Technology Stack
*   **Framework:** Angular (latest stable version only)
*   **Language:** TypeScript (Strict mode enabled)
*   **Styling:** Tailwind CSS
*   **UI Interactions:** `@angular/cdk/drag-drop` (for the programming interface)
*   **State Management:** Modern Angular Signals and RxJS usage. Strictly utilize `signalStore`.
*   **Game Engine (Phase 2):** Lazy-loaded Three.js WebGL 3D isometric renderer (`ThreeArenaRendererService`) over a decoupled TypeScript simulation loop (`CombatEngineService`).

## 4. Core Domain Logic
Hardware slots, component stats, Gambit triggers/actions, and all combat math are defined in `docs/core_mechanics.md` (the Single Source of Truth) and `docs/game_design.md`.

## 5. Current Development Goal
See `docs/roadmap.md` for active milestones, waves, and locked baseline constraints.
