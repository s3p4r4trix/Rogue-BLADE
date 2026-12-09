# Rogue:BLADE verification map

This directory is the maintained source for verifying user-facing behavior in Rogue:BLADE. Read this index before driving the app, then follow the matching feature recipe.

## Baseline preconditions

- Launch an isolated server at `http://127.0.0.1:4299` via `node .agents/skills/verify/scripts/verify-ctl.mjs serve --port 4299 --run-id <run-id>`.
- Run `node .agents/skills/verify/scripts/verify-ctl.mjs doctor --run-id <run-id>` and require `"ok": true` before driving.
- Clear `localStorage` and reload `http://127.0.0.1:4299/hub` so each run starts from the clean Starter Kit (`Rogue_Unit_01`, `CR: 0`, `PLY: 0`, `SCR: 0`).
- Never drive a server on `:4200` or any instance not started by the current verification run.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions state otherwise.
- Drive through the Antigravity `browser` subagent using visible link text, button labels, headings, and form labels rather than brittle CSS classes.
- Confirm zero uncaught page/console errors and check `document.documentElement.scrollWidth <= window.innerWidth` at `375x812` mobile width.
- Record persistent proof with `verify-ctl.mjs record-evidence` using the host-verified screenshot path from `BROWSER_HOST_FACTS`.
- Always run `verify-ctl.mjs stop --run-id <run-id>` after the run; never delete `/tmp/rogue-blade-verify-evidence/<run-id>/`.

## Proof and skip reporting

- Capture both the user action and the resulting state (and `localStorage` persistence across reload for mutations).
- Record the feature ID and entry point used with every artifact.
- If a precondition is missing in the starter state, report a failure with the exact unmet precondition rather than weakening the journey.
- Never report an entry point as verified by proxy through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior, followed by exactly four H2 sections in order:

1. `Sub-features` lists short IDs with one line per behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with browser` starts with `Preconditions:` and pairs each user action with an exact browser step and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [Liberation Strike & Combat Arena](./liberation-strike-combat.md) covers the Missions room (contract radio cards, squad readiness with reasons, the phone deploy bar), the live Three.js 3D Isometric Arena (`Wave X/Y`, `Squad x/y`, `Camera iso / top`, leave-mid-fight confirmation), compact `Squad vitals`, `Squad outcome` salvage, and TopBar resource updates.
- [Hardware Workshop](./hardware-workshop.md) covers Drone Bay 1–5 switching, AI module and `Solo`/`Leader`/`Follower` roles, drone renaming, chassis and part swapping, the live `Stats` panel, and reload persistence.
- [Routine Compiler (Gambits)](./routine-compiler.md) covers drone switching, If/Then rule editing, reordering, capacity limits, sensor warnings, and the collapsible phone reference.
- [Genesis Chamber (Research)](./genesis-chamber.md) covers `Available` / `Locked` / `Done` filters, Drone Bays 2–5 & AI modules, blueprint research, prerequisite gating, live progress, and Workshop sync.
- [Settings & Save Data](./settings-and-save.md) covers the room backgrounds switch, sound, Auto-scrap tiers, and full save reset to Starter Kit.
