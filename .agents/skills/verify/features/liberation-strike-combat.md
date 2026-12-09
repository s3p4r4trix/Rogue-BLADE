# Liberation Strike & Combat Arena

The Missions room (route `/liberation`, eyebrow `Liberation Strike`) lets a player pick a tiered contract showing `1 wave`–`3 waves`, check squad readiness (`Solo` / `Leader` / `Follower`), watch up to 5 autonomous Smart-Shurikens fight multi-wave Zenith squads inside the Three.js 3D Isometric Arena, and collect Credits, Polymer, Scrap, and Zenith Data with per-drone `Squad outcome` details. A strike where every deployed drone is destroyed is a squad wipe that ends the run.

## Sub-features

- `strike-contract-select` shows contract cards as radio buttons under `1 · Choose a contract` (`aria-checked`, `Selected` badge), squad readiness under `2 · Check your squad` (`Ready` for any valid build, `Not ready` plus the build problem otherwise; a Ready drone with zero gambits also shows `Default behavior only. Add a gambit to control how it fights.`), and enables `Deploy to <contract name>` (`data-testid="deploy-strike"`) once a contract is chosen. On phones the deploy button docks above the tab bar after selection.
- `strike-arena-controls` renders the 800x800 Three.js 3D Isometric Arena on `/strike-report` with `Wave X/Y` and `Squad x/y` HUD chips and wave banners like `Wave 1 cleared · Wave 2 inbound`, and toggles `Speed 1x`/`2x`, `Camera iso`/`top`, `Overlays off`/`on`, and `Pause`/`Resume`.
- `strike-leave-confirm` makes every exit from an unsettled fight (`← Base` / `data-testid="strike-leave-base"`, browser Back) pause the fight and open `Leave the mission?` (`data-testid="leave-confirm"`). `Stay and fight` cancels and restores the pause state; `Retreat and leave` settles a retreat (emergency salvage) and navigates. After settlement, leaving needs no confirmation.
- `strike-wave-telemetry` shows compact `Hostile targets` (`H1`–`H3`) and `Squad vitals` (`B1`–`B5`, role, HP/SH/EN) plus combat logs in `Tactical telemetry`.
- `strike-settlement-salvage` settles victory or `Retreat` into the post-battle Settlement card (`Squad hull`, `Waves`, and `Squad outcome` rows with a 3-stat summary `Damage + share %`, `Kills`, `Gambits`, plus an expandable breakdown showing `Damage taken`, `Hits evaded`, `Top gambit`, and `Reboots`) and persists earned Credits/Scrap in TopBar and `rogueBlade_resources`.

- `strike-squad-wipe` settles a loss where every deployed drone is destroyed as `Squad wiped: run lost` (`data-testid="squad-wipe-notice"`): Credits and Scrap become `0`, salvage reads `+0`, Zenith Data is still paid (`reward-zenith-data`), Bay 1 returns to the Starter Kit, and Bays 2–5 show `Empty` in `/hardware`. A `Retreat`, or any drone that ends `Withdrawn`, settles as `Salvage only` and keeps the run.

## How to get to it (user POV)

- Click `Missions` in the top-bar navigation (desktop) or the bottom tab bar (phone).
- Click the `Missions` room card on `/hub`.
- Click `choose a mission` in `/hardware` or `Choose a mission` in `/routine`.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage` (`CR: 0`, `PLY: 0`, `SCR: 0`).
- `Rogue_Unit_01` has starter hardware and default Gambits (`Ready`).

- **Open Missions.** Click `Missions` in the room navigation. Heading `Missions` appears with `Rogue_Unit_01` marked `Ready` and 3 contract cards under `1 · Choose a contract`.
- **Select a contract.** Click the `Tier I (Low)` contract card. It shows `Selected` and the deploy button changes to `Deploy to <contract name>` and becomes enabled.
- **Deploy to arena.** Click `Deploy to <contract name>`. Route changes to `/strike-report`, `<canvas>` is rendered with non-zero bounding box, and `Hostile targets` shows `Wave 1/1`.
- **Toggle pure auto-battler controls.** Click `Speed 1x` -> button reads `Speed 2x` and arena badge reads `Live · 2x`. Click `Overlays off` -> button reads `Overlays on`. Click `Pause` -> button reads `Resume` and arena badge reads `Paused`, then click `Resume`.
- **Leave mid-fight.** Click `← Base`. The fight pauses (`Paused` badge) and `Leave the mission?` opens with the route still `/strike-report`. Click `Stay and fight`: the dialog closes and the badge returns to `Live · 1x` (or `Live · 2x`). Click `← Base` again, then `Retreat and leave`: the route changes to `/hub` and the TopBar shows the salvage. Start a new strike for the next step.
- **Retreat and settle salvage.** Click `Retreat`. The post-battle Settlement card appears with heading `Mission failed: emergency salvage recovered` and non-zero `+SCR` and `+CR` amounts.
- **Inspect per-drone Squad outcome telemetry.** Each `Squad outcome` row shows the 3-stat summary (`Damage` + `%`, `Kills`, `Gambits`) with `aria-expanded="false"`. Click the row toggle (`>= 44px` height): `aria-expanded` becomes `"true"` and the breakdown panel reveals `Damage taken`, `Hits evaded`, `Top gambit`, and `Reboots`. Click again to collapse back to `"false"`.
- **Confirm persistence.** Check the TopBar `Credits` / `CR` and `Scrap` / `SCR` readouts match the earned salvage and `localStorage.getItem('rogueBlade_resources')` stores the same non-zero `credits` and `scrap`.
- **Squad wipe.** Seed `rogueBlade_saveVersion: 'm3-1'`, one Bay 1 drone with a non-starter hull, `rogueBlade_unlockedBays: '3'`, and non-zero Credits/Scrap. Deploy to the `Tier III (High)` contract at `Speed 2x` and wait for settlement (about 2–4 minutes). Confirm `Squad wiped: run lost`, TopBar `CR 0` / `SCR 0` with higher `ZD`, the Bay 1 hull back to the starter hull in `rogueBlade_shurikens`, and `Bay 2` / `Bay 3` reading `Empty` in `/hardware`.
- **Mobile & console check.** Check both `375x812` and `1280x800` viewports (with the breakdown expanded on `375x812`), verify `document.documentElement.scrollWidth <= window.innerWidth`, confirm `0` uncaught console errors, and capture screenshots.

## Gotchas

- Seed `localStorage` from a same-origin static URL (for example `/favicon.ico`), not from `/hub`: running stores can overwrite seeded keys. Always include `rogueBlade_saveVersion`, or an unversioned save is wiped on load.
- With 2+ drones, a nearly dead drone withdraws instead of dying, so a squad wipe is easiest to reproduce with a single deployed drone.

- Navigating directly to `/strike-report` without selecting a contract redirects immediately back to `/liberation`.
- `Tier I` starter drone fights can end naturally before `Retreat` if you wait too long; toggle arena controls promptly after entering `/strike-report`.
- The deploy button stays disabled until a contract card is clicked, even when `Rogue_Unit_01` is `Ready`.
- The room tab bar is hidden on `/strike-report`; leave combat with `Retreat` or `← Base` (which asks first while the fight is running).
