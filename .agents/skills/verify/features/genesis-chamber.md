# Genesis Chamber

Genesis Chamber lets a player spend Credits, Polymer, and Scrap to reverse-engineer locked Zenith blueprints on a timed decoder and unlock new hardware, Drone Bays, and Semi-AI modules for the Workshop.

## Sub-features

- `genesis-prereq-gating` displays `PREREQUISITE LOCKED` on blueprints whose prerequisites are not yet completed.
- `genesis-decode-flow` deducts resources when `DECODE BLUEPRINT` is clicked, updates the `Active Decoder` progress bar, and marks the blueprint `UNLOCKED` / `Available in Workshop`.
- `genesis-workshop-sync` makes decoded hardware selectable in `/hardware`.

## How to get to it (user POV)

- Choose `> GENESIS CHAMBER` on `/hub`.
- Choose `GENESIS RESEARCH` on the post-battle Settlement card in `/strike-report`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.
- Player has sufficient resources for a root blueprint with no prerequisites (for example `Carbon-Composite Hull` or `Cortex CPU`, earned via strikes).

- **Open Genesis Chamber.** Click `> GENESIS CHAMBER` on `/hub`. Heading `GENESIS CHAMBER // RESEARCH` appears with `Active Decoder` showing `IDLE` and `Blueprint Queue (0 / ...)`.
- **Check prerequisite lock.** Confirm a dependent blueprint displays `Requires: ...` and a disabled `PREREQUISITE LOCKED` button.
- **Start decoding.** When resources cover an unlocked blueprint's `PLY`, `SCR`, and `CR` costs, click `DECODE BLUEPRINT`. `Active Decoder` displays the project name and rising percentage bar while other projects show `DECODER BUSY`.
- **Verify completion.** Wait for the decode timer to reach `100%`. The card updates to `UNLOCKED` / `Available in Workshop`, and navigating to `/hardware` shows the newly unlocked component in its slot dropdown.

## Gotchas

- On a clean Starter Kit (`CR: 0`, `PLY: 0`, `SCR: 0`), all `DECODE BLUEPRINT` buttons are disabled because resources are `0`. Complete or retreat from strikes first (never edit `localStorage` directly to fake resources unless testing a post-strike state explicitly).
- Only one blueprint can decode at a time; starting a second is blocked while `Active Decoder` is busy.
