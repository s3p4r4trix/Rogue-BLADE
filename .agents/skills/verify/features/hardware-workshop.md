# Hardware Workshop

The Workshop (route `/hardware`, eyebrow `Hardware bay`) lets a player switch between unlocked Drone Bays 1–5, equip an AI module and assign the `Solo` / `Leader` / `Follower` squad role, rename their active Smart-Shuriken, swap unlocked Chassis Form, Engine, Hull, Blade, Energy Cell, Reactor, Processor, Sensor, and Shield components, and see live stat and mass validation updates.

## Sub-features

- `workshop-bay-switcher` switches between unlocked `Bay 1`–`Bay 5` tabs (drone name, or `Locked`) and shows `Unlock bays in Research`. On phones the tabs scroll sideways.
- `workshop-squad-link` equips `AI module` (`None (no AI)` or unlocked modules), assigns `Solo` / `Leader` / `Follower` under `Squad role` (disabled roles explain why in their tooltip and the status line), and shows `Follows` when multiple Leaders exist. On phones (`< 768px`) squad setup collapses to a `Squad setup` summary button (`data-testid="squad-setup-toggle"`, e.g. `Solo · No AI module`) that opens it; it starts open when the drone is a Leader or Follower. Desktop always shows it.
- `workshop-rename` updates the active drone name and persists it across page reloads.
- `workshop-swap` swaps the chassis (`Chassis` card strip) and parts (`Parts`: `Engine`, `Hull`, `Blade`, `Energy Cell`, `Reactor`, `Processor`, `Sensor`, `Shield`) and updates the `Stats` panel immediately. Each part slot is a button (`#slot-engine`, `#slot-energy-cell`, …, `aria-expanded`) that opens an in-place radio list (`data-testid="part-option-<slot>-<id>"`). Every part shows its stat changes before equipping (for example `+240 u/s` in green, `+15 kg` in red), the equipped part shows `Equipped`, and a part that would break the build shows `Cannot deploy`. Only one slot is open at a time; choosing a part equips it and closes the list.
- `workshop-validation` enforces the `<= 999` mass cap and mandatory slots. The `Stats` panel shows `Flight ready` or `Cannot deploy` with the reasons, and the footer reads `Build looks good...` or `No drone can deploy yet...`.

## How to get to it (user POV)

- Click `Workshop` in the top-bar navigation (desktop) or the bottom tab bar (phone).
- Click the `Workshop` room card on `/hub`.
- Click `Edit parts` under a drone in `/liberation`, or `Workshop` on the post-battle Settlement card.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage`.
- For multi-bay and Leader/Follower (`MASTER`/`SLAVE`) linking, use the explicit post-strike-state precondition (`localStorage.setItem('rogueBlade_resources', JSON.stringify({credits:20000,polymer:5000,scrap:5000,zenithData:5000}))`), decode Drone Bays 2–5 and `Scrap-Code "Feral"` in `/genesis`, then press `Fabricate` for each bay in `Fabricate drones`. An unlocked bay without a fabricated drone shows `Empty`, not a drone.

- **Open Workshop.** Click `Workshop` in the room navigation. Route changes to `/hardware` with heading `Workshop`, `Bay 1` active, and the `Chassis` strip showing `Shuriken` as `Equipped`.
- **Configure AI module & squad role.** On phones, tap `Squad setup` first. When unlocked, select `Scrap-Code "Feral"` in `AI module`, click `Leader` (`Leading 0 of up to 4 Follower drones.`), switch to `Bay 2`, and click `Follower` (`Follows Rogue_Unit_01.`).
- **Rename drone.** Clear the drone name input, type `Viper_01`, and click `Rename`. Reload the page and confirm the name input still reads `Viper_01`.
- **Preview and swap a part.** With `eng-screamer` unlocked, click `Engine`. The list shows `Drifter (Basic)` as `Equipped` and `Screamer (Speed)` with `+240 u/s`. Click `Screamer (Speed)`: the list closes, the slot reads `Screamer (Speed)`, and `Top speed` in `Stats` rises by 240.
- **Swap chassis.** Click the `Sphere` card in `Chassis` (when unlocked) or verify all 5 silhouettes (`Shuriken`, `Disc`, `Dagger`, `Sphere`, `Ion-Edge`) render as `Locked` until researched. The `Stats` panel updates speed, armor, damage, and weight immediately.
- **Confirm persistence.** Verify `localStorage.getItem('rogueBlade_shurikens')` contains `Viper_01` and the `Stats` panel still reads `Flight ready`.

## Gotchas

- `Leader` stays disabled until an `AI module` is equipped on that drone; `Follower` stays disabled until at least one other unlocked bay is set to `Leader` with `< 4` linked Followers.
- On a fresh Starter Kit save, each slot lists only starter parts until more are researched in `/genesis`, so the open list shows just the `Equipped` row.
- The `Stats` panel sits beside the build column from 1024px up and below the parts on phones.
- Pressing `Enter` inside the name input or clicking `Rename` both commit the name; empty-input behavior does not reject blank strings, so always provide a non-empty test name.
