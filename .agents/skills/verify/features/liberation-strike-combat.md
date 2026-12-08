# Liberation Strike & Combat Arena

The Missions room (route `/liberation`, eyebrow `Liberation Strike`) lets a player pick a tiered contract showing `1 wave`–`3 waves`, check squad readiness (`Solo` / `Leader` / `Follower`), watch up to 5 autonomous Smart-Shurikens fight multi-wave Zenith squads inside the Three.js 3D Isometric Arena, and collect Credits, Polymer, and Scrap salvage with per-drone `Squad Outcome` details.

## Sub-features

- `strike-contract-select` shows contract cards as radio buttons under `1 · Choose a contract` (`aria-checked`, `Selected` badge), squad readiness under `2 · Check your squad` (`Ready` for any valid build, `Not ready` plus the build problem otherwise; a Ready drone with zero gambits also shows `Default behavior only. Add a gambit to control how it fights.`), and enables `Deploy to <contract name>` (`data-testid="deploy-strike"`) once a contract is chosen. On phones the deploy button docks above the tab bar after selection.
- `strike-arena-controls` renders the 800x800 Three.js 3D Isometric Arena on `/strike-report` with `Wave X/Y` and `Squad x/y` HUD chips and wave banners like `Wave 1 cleared · Wave 2 inbound`, and toggles `Speed 1x`/`2x`, `Camera iso`/`top`, `Overlays off`/`on`, and `Pause`/`Resume`.
- `strike-leave-confirm` makes every exit from an unsettled fight (`← Base` / `data-testid="strike-leave-base"`, browser Back) pause the fight and open `Leave the mission?` (`data-testid="leave-confirm"`). `Stay and fight` cancels and restores the pause state; `Retreat and leave` settles a retreat (emergency salvage) and navigates. After settlement, leaving needs no confirmation.
- `strike-wave-telemetry` shows compact `Hostile Targets` (`H1`–`H3`) and `Squad Vitals` (`B1`–`B5`, role, HP/SH/EN) plus timestamped combat logs in Tactical Telemetry.
- `strike-settlement-salvage` settles victory or `Retreat` into the post-battle Settlement card (`Squad Hull:`, `Waves:`, and `Squad Outcome` rows) and persists earned Credits/Scrap in TopBar and `rogueBlade_resources`.

## How to get to it (user POV)

- Click `Missions` in the top-bar navigation (desktop) or the bottom tab bar (phone).
- Click the `Missions` room card, or `Choose a mission` on the `Next step` banner, on `/hub`.
- Click `choose a mission` in the `/hardware` or `/routine` footer.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage` (`CR: 0`, `PLY: 0`, `SCR: 0`).
- `Rogue_Unit_01` has starter hardware and default Gambits (`Ready`).

- **Open Missions.** Click `Missions` in the room navigation. Heading `Missions` appears with `Rogue_Unit_01` marked `Ready` and 3 contract cards under `1 · Choose a contract`.
- **Select a contract.** Click the `Tier I (Low)` contract card. It shows `Selected` and the deploy button changes to `Deploy to <contract name>` and becomes enabled.
- **Deploy to arena.** Click `Deploy to <contract name>`. Route changes to `/strike-report`, `<canvas>` is rendered with non-zero bounding box, and `Hostile Targets` shows `WAVE 1/1`.
- **Toggle pure auto-battler controls.** Click `Speed 1x` -> button reads `Speed 2x` and arena badge reads `Live · 2x`. Click `Overlays off` -> button reads `Overlays on`. Click `Pause` -> button reads `Resume` and arena badge reads `Paused`, then click `Resume`.
- **Leave mid-fight.** Click `← Base`. The fight pauses (`Paused` badge) and `Leave the mission?` opens with the route still `/strike-report`. Click `Stay and fight`: the dialog closes and the badge returns to `Live`. Click `← Base` again, then `Retreat and leave`: the route changes to `/hub` and the TopBar shows the salvage. Start a new strike for the next step.
- **Retreat and settle salvage.** Click `Retreat`. The post-battle Settlement card appears with heading `Mission failed: emergency salvage recovered` and non-zero `+SCR` and `+CR` amounts.
- **Confirm persistence.** Check the TopBar `Credits` / `CR` and `Scrap` / `SCR` readouts match the earned salvage and `localStorage.getItem('rogueBlade_resources')` stores the same non-zero `credits` and `scrap`.
- **Mobile & console check.** Resize viewport to `375x812`, verify `document.documentElement.scrollWidth <= window.innerWidth`, confirm `0` uncaught console errors, and capture a screenshot.

## Gotchas

- Navigating directly to `/strike-report` without selecting a contract redirects immediately back to `/liberation`.
- `Tier I` starter drone fights can end naturally before `Retreat` if you wait too long; toggle arena controls promptly after entering `/strike-report`.
- The deploy button stays disabled until a contract card is clicked, even when `Rogue_Unit_01` is `Ready`.
- The room tab bar is hidden on `/strike-report`; leave combat with `Retreat` or `← Base` (which asks first while the fight is running).
