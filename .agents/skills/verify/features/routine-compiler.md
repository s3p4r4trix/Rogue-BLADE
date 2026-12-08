# Routine Compiler (Gambits)

The Gambits room (route `/routine`, eyebrow `Rogue OS`) lets a player pick a drone and build, reorder, clear, and remove priority-ordered `If -> Then` rules within the equipped Processor's capacity. Rules save automatically; there is no upload step.

## Sub-features

- `routine-bay-switcher` shows one tab per bay (`Bay 1`–`Bay 5`, drone name or `Locked`). AI module and squad role live only in the Workshop.
- `routine-edit-slot` changes the `If` and `Then` dropdowns of a numbered rule. The selected condition and action descriptions show under each dropdown.
- `routine-reorder-and-remove` moves rules up/down (buttons labeled `Move rule N up/down`), clears (`Clear`), or removes (`Remove`) rules and re-numbers priorities (`1`, `2`, ...).
- `routine-capacity-gate` disables `+ Add rule` when `routines.length === processorCapacity` and explains how to get more slots.
- `routine-sensor-warning` shows `Needs the X sensor...` on a rule whose condition requires a sensor the drone does not have.

## How to get to it (user POV)

- Click `Gambits` in the top-bar navigation (desktop) or the bottom tab bar (phone).
- Click the `Gambits` room card on `/hub`, or `Give <drone> a gambit` under the hub's `Next step` banner when a drone has no rules (the drone still counts as ready and runs default behavior).
- Click `Edit gambits` under a drone in `/liberation`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage` (`Abacus Chip` equipped, capacity `2`, 2 default routines).

- **Open Gambits.** Click `Gambits` in the room navigation. Heading `Gambits` appears with rules `1` and `2`, `2 of 2 slots used`, and `+ Add rule` disabled.
- **Remove and re-add a rule.** Click `Remove` on rule `2`. `+ Add rule` becomes enabled (`1 of 2 slots used`). Click `+ Add rule` to add rule `2` back.
- **Configure If/Then.** Select `Self: Hull Critical` in rule `2`'s `If` and `Execute: Evasive Orbit` in `Then`.
- **Confirm persistence.** Reload `/routine` and confirm rules `1` and `2` keep their values in `rogueBlade_routinesMap`.

## Gotchas

- `If` options already used by another rule are marked `(in use)` and disabled to prevent duplicate triggers.
- Sensor-gated conditions appear in the reference list as `Needs sensor` until the matching sensor is equipped in `/hardware`.
- Below 1024px the `All conditions & actions` reference is collapsed under a toggle below the rules.
