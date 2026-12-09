# Genesis Chamber (Research)

The Research room (route `/genesis`, eyebrow `Genesis Chamber`) lets a player spend Credits, Polymer, and Scrap to research Drone Bays 2–5, AI modules (`Drone bays & AI modules`), and hardware blueprints (`Part blueprints`).

## Sub-features

- `genesis-filter-tabs` shows `Available`, `Locked`, and `Done` tabs with counts. `Available` (default) also lists unaffordable and in-progress projects.
- `genesis-squad-expansion` shows `Drone bays & AI modules` with the hint `You have X of 5 bays.`. The `Unlocked so far` strip (desktop only) counts Bay 1, so it always matches the Workshop bay tabs.
- `genesis-availability` gives every project row one status badge from the shared availability model: `Available`, `Need resources`, `Locked`, `In progress`, or `Unlocked`. Costs read `have/need`. Only `Available` rows show a start button.
- `genesis-decode-flow` deducts resources when `Start · Ns` is clicked, shows the project in `Current research` with a progress bar, and marks the row `Unlocked` (`Bay ready in the Workshop` or `Find it in the Workshop`).
- `genesis-workshop-sync` makes researched hardware and Drone Bays selectable in `/hardware`.

## How to get to it (user POV)

- Click `Research` in the top-bar navigation (desktop) or the bottom tab bar (phone).
- Click the `Research` room card on `/hub`.
- Click `Research` on the post-battle Settlement card in `/strike-report`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.
- The player has enough resources for a root blueprint or bay unlock (for example via the explicit post-strike-state precondition `localStorage.setItem('rogueBlade_resources', JSON.stringify({credits:20000,polymer:5000,scrap:5000,zenithData:5000}))`).

- **Open Research.** Click `Research` in the room navigation. Heading `Research` appears. `Current research` shows `Idle`, and the `Available` tab is selected.
- **Check prerequisite lock.** Click the `Locked` tab. A dependent project (for example `Drone Bay 3`) shows the `Locked` badge, `Requires Drone Bay 2`, and no start button.
- **Start research.** On an `Available` row whose costs are all covered, click `Start · Ns`. `Current research` shows the project name and a rising percentage. Other available rows show a disabled `Slot busy` button.
- **Verify completion.** Wait for 100%. The row moves to the `Done` tab with the `Unlocked` badge, and `/hardware` shows the new component, or the new bay tab as `Empty`.
- **Fabricate a bay drone.** After a Drone Bay project finishes, `Fabricate drones` (`data-testid="drone-fabrication-panel"`) lists the empty bay with `Credits` / `Scrap` have/need costs (Bay 2: `200` / `100`). Click `Fabricate`: the row disappears, the TopBar drops by that cost, and `/hardware` shows the bay's drone. An unaffordable bay shows a disabled `Not enough` button.

## Gotchas

- On a clean Starter Kit (`CR: 0`, `PLY: 0`, `SCR: 0`), every available row shows `Need resources` and no start button. Complete or retreat from strikes first, or set resources explicitly only when testing a post-strike state.
- Only one project researches at a time.
- On phones the idle decoder art and the `Unlocked so far` strip are hidden. The decoder art appears again while research is running.
