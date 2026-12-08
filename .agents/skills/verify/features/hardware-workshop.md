# Hardware Workshop

Hardware Workshop lets a player switch between unlocked Drone Bays 1–5, equip a Semi-AI module and assign `SOLO` / `MASTER` / `SLAVE` squad links, rename their active Smart-Shuriken, swap unlocked Chassis Form, Engine, Hull, Blade, Energy Cell, Reactor, Processor, Sensor, and Shield components, and see live stat and mass validation updates.

## Sub-features

- `workshop-bay-switcher` switches between unlocked `BAY 1`–`BAY 5` tabs (`LOCKED` for locked bays) and shows `Unlock Bays 2–5 in Genesis Chamber`.
- `workshop-squad-link` equips `Semi-AI Module` (`NONE [DUMB-DRONE]` or unlocked Semi-AIs), assigns `SOLO` / `MASTER` / `SLAVE`, and shows `Linked Master` when multiple masters exist.
- `workshop-rename` updates the active drone name and persists it across page reloads.
- `workshop-swap` swaps unlocked hardware components (for example `Chassis Form Design`) and updates Diagnostics stats immediately.
- `workshop-validation` enforces the `<= 999` mass cap and mandatory slots before enabling `LIBERATION STRIKE`.

## How to get to it (user POV)

- Choose `> HARDWARE WORKSHOP` on `/hub`.
- Choose `HARDWARE WORKSHOP` in the `/routine` header.
- Choose `WORKSHOP` in the `/genesis` header or post-battle Settlement card.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage`.
- For multi-bay and `MASTER`/`SLAVE` linking, use the explicit post-strike-state precondition (`localStorage.setItem('rogueBlade_resources', JSON.stringify({credits:20000,polymer:5000,scrap:5000}))`) and decode Drone Bays 2–5 and `Scrap-Code "Feral"` in `/genesis` first.

- **Open Workshop.** Click `> HARDWARE WORKSHOP` on `/hub`. Route changes to `/hardware` with heading `HARDWARE // WORKSHOP`, subtitle `Squad Drone Assembly & Tuning`, `BAY 1` active, and `Chassis Form Design` card strip showing `Shuriken` active (`ACTIVE`).
- **Configure Semi-AI & Squad Link.** When unlocked, select `Scrap-Code "Feral"` in `Semi-AI Module`, click `MASTER` (`Linked Slaves: 0 / 4`), switch to `BAY 2`, and click `SLAVE` (`Linked to Rogue_Unit_01`).
- **Rename drone.** Clear the drone name input, type `Viper_01`, and click `Rename`. Reload the page and confirm the name input still reads `Viper_01`.
- **Swap Chassis Form.** Click the `Sphere` chassis card in `Chassis Form Design` (when unlocked) or verify all 5 canonical silhouettes (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`) render with `LOCKED` states until decoded. Diagnostics HUD updates speed, armor, damage, and weight immediately.
- **Confirm persistence.** Verify `localStorage.getItem('rogueBlade_shurikens')` contains `Viper_01` and `LIBERATION STRIKE` button remains enabled.

## Gotchas

- `MASTER` stays disabled until a `Semi-AI Module` is equipped on that drone; `SLAVE` stays disabled until at least one other unlocked bay is set to `MASTER` with `< 4` linked slaves.
- On a fresh Starter Kit save, only starter parts are unlocked in the dropdowns until decoded in `/genesis`.
- Pressing `Enter` inside the name input or clicking `Rename` both commit the name; empty-input behavior does not reject blank strings, so always provide a non-empty test name.
