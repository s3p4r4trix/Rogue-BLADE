# Hardware Workshop

Hardware Workshop lets a player rename their active Smart-Shuriken, swap unlocked Chassis Form, Engine, Hull, Blade, Energy Cell, Reactor, Processor, Sensor, and Shield components, and see live stat and mass validation updates.

## Sub-features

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

- **Open Workshop.** Click `> HARDWARE WORKSHOP` on `/hub`. Route changes to `/hardware` with heading `HARDWARE // WORKSHOP` and `Chassis Form Design` select showing `Shuriken`.
- **Rename drone.** Clear the drone name input, type `Viper_01`, and click `Rename`. Reload the page and confirm the name input still reads `Viper_01`.
- **Swap Chassis Form.** Change `Chassis Form Design` from `Shuriken` to `Sphere` (when unlocked) or inspect the unlocked options in the select. Diagnostics panel updates speed, armor, damage, and weight immediately.
- **Confirm persistence.** Verify `localStorage.getItem('rogueBlade_shurikens')` contains `Viper_01` and `LIBERATION STRIKE` button remains enabled.

## Gotchas

- On a fresh Starter Kit save, only starter parts are unlocked in the dropdowns until decoded in `/genesis`.
- Pressing `Enter` inside the name input or clicking `Rename` both commit the name; empty-input behavior does not reject blank strings, so always provide a non-empty test name.
