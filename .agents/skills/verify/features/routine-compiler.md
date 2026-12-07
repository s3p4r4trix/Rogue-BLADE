# Routine Compiler (Rogue OS)

Routine Compiler lets a player switch between Drone Bays 1–5, adjust Semi-AI and `SOLO` / `MASTER` / `SLAVE` links, and build, reorder, clear, and delete priority-ordered `IF Condition -> THEN Action` Gambit slots within the equipped Processor's capacity and upload them to the active drone.

## Sub-features

- `routine-bay-switcher` shares the `BAY 1`–`BAY 5`, `Semi-AI Module`, and `SOLO` / `MASTER` / `SLAVE` controls above the Gambit stack.
- `routine-edit-slot` changes `IF Condition` and `THEN Action` dropdowns and updates the System Reference inspector.
- `routine-reorder-and-delete` moves slots up/down (`▲`/`▼`), clears (`CLR`), or removes (`DEL`) slots and re-numbers priorities (`P1`, `P2`, ...).
- `routine-capacity-gate` disables `+ Allocate Priority Slot` when `routines.length === processorCapacity`.
- `routine-upload` logs upload confirmation in `System Console` when `UPLOAD GAMBITS` is clicked.

## How to get to it (user POV)

- Choose `> ROGUE OS` on `/hub`.
- Choose `ROGUE OS` in the `/hardware` header.
- Choose `Gambits` on a drone card in `/liberation`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage` (`Abacus Chip` equipped, capacity `2`, 2 default routines).

- **Open Routine Compiler.** Click `> ROGUE OS` on `/hub`. Heading `ROGUE-OS // GAMBIT COMPILER` appears with `P1`, `P2`, and `+ Allocate Priority Slot` disabled (`Active Cycles` / capacity reached `2 / 2`).
- **Delete and re-allocate a slot.** Click `DEL` on `P2`. `+ Allocate Priority Slot` becomes enabled (`Active Cycles: 1 / 2`). Click `+ Allocate Priority Slot` to add `P2` back.
- **Configure IF/THEN.** Select `Hull <= 30%` in `P2`'s `IF Condition` and `Evasive orbit` in `THEN Action`.
- **Upload Gambits.** Click `UPLOAD GAMBITS`. `System Console` appends `> Compiling routines...` and `> Upload successful.`.
- **Confirm persistence.** Reload `/routine` and confirm `P1` and `P2` retain their selected trigger/action values in `rogueBlade_routinesMap`.

## Gotchas

- `IF Condition` options already used in another slot are marked `[IN USE]` and disabled to prevent duplicate triggers.
- Sensor-gated triggers do not appear until the matching Sensor Array is equipped in `/hardware`.
- On `< 1024px` mobile viewports, `Gambit Slots` and `System Reference` are split into two tabs; click `System Reference` to inspect trigger/action docs on mobile.
