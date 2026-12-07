# Genesis Chamber

Genesis Chamber lets a player spend Credits, Polymer, and Scrap to decode Drone Bays 2–5 and Semi-AI modules in the `SQUAD EXPANSION` queue, as well as standard hardware blueprints in `Blueprint Queue`.

## Sub-features

- `genesis-squad-expansion` displays `SQUAD EXPANSION // DRONE BAYS & SEMI-AI` with `Active Bays: X / 5`, `BAY n` badges, Semi-AI `IFF` / `Reaction` stats, and `Drone Bay Online` completion state.
- `genesis-prereq-gating` displays `PREREQUISITE LOCKED` on blueprints whose prerequisites are not yet completed.
- `genesis-decode-flow` deducts resources when `DECODE BLUEPRINT` is clicked, updates the `Active Decoder` progress bar, and marks the project `UNLOCKED` (`Drone Bay Online` or `Available in Workshop`).
- `genesis-workshop-sync` makes decoded hardware and Drone Bays selectable in `/hardware`.

## How to get to it (user POV)

- Choose `> GENESIS CHAMBER` on `/hub`.
- Choose `GENESIS RESEARCH` on the post-battle Settlement card in `/strike-report`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.
- Player has sufficient resources for a root blueprint or bay unlock (for example via the explicit post-strike-state precondition `localStorage.setItem('rogueBlade_resources', JSON.stringify({credits:20000,polymer:5000,scrap:5000}))`).

- **Open Genesis Chamber.** Click `> GENESIS CHAMBER` on `/hub`. Heading `GENESIS CHAMBER // RESEARCH` appears with `Active Decoder` showing `IDLE`, `SQUAD EXPANSION // DRONE BAYS & SEMI-AI`, and `Blueprint Queue`.
- **Check prerequisite lock.** Confirm a dependent blueprint (or `Drone Bay 3` before `Drone Bay 2`) displays `Requires: ...` and a disabled `PREREQUISITE LOCKED` button.
- **Start decoding.** When resources cover an unlocked project's `PLY`, `SCR`, and `CR` costs, click `DECODE BLUEPRINT`. `Active Decoder` displays the project name and rising percentage bar while other projects show `DECODER BUSY`.
- **Verify completion.** Wait for the decode timer to reach `100%`. The card updates to `UNLOCKED` / `Drone Bay Online` (for bays) or `Available in Workshop` (for hardware), and navigating to `/hardware` shows the newly unlocked bay tab or component.

## Gotchas

- On a clean Starter Kit (`CR: 0`, `PLY: 0`, `SCR: 0`), all `DECODE BLUEPRINT` buttons are disabled because resources are `0`. Complete or retreat from strikes first (never edit `localStorage` directly to fake resources unless testing a post-strike state explicitly).
- Only one blueprint can decode at a time; starting a second is blocked while `Active Decoder` is busy.
