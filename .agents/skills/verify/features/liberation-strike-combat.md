# Liberation Strike & Combat Arena

Liberation Strike lets a player inspect squad readiness, pick a tiered bounty contract, watch their autonomous Smart-Shuriken fight inside the 2D Canvas arena, and collect Credits, Polymer, and Scrap salvage.

## Sub-features

- `strike-contract-select` displays Pre-Flight readiness and active contracts on `/liberation` and enables `[ DEPLOY STRIKE ]` once a contract is chosen.
- `strike-arena-controls` renders the 800x800 2D Canvas on `/strike-report` and toggles `SPEED: 1X`/`2X`, `OVERLAYS: OFF`/`ON`, and `PAUSE`/`RESUME`.
- `strike-wave-telemetry` shows live `WAVE X/Y` hostile vitals, drone hull/energy, and timestamped combat logs in Tactical Telemetry.
- `strike-settlement-salvage` settles victory or `RETREAT` into the post-battle Settlement card and persists earned Credits/Scrap in TopBar and `rogueBlade_resources`.

## How to get to it (user POV)

- Choose `> LIBERATION STRIKE` on `/hub`.
- Choose `LIBERATION STRIKE` in the `/hardware` header.
- Choose `COMBAT DEPLOY` in the `/routine` System Console.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub` with clean `localStorage` (`CR: 0`, `PLY: 0`, `SCR: 0`).
- `Rogue_Unit_01` has starter hardware and default Gambits (`READY`).

- **Open Liberation Strike.** Click the `> LIBERATION STRIKE` link on `/hub`. Heading `LIBERATION STRIKE` appears with `Rogue_Unit_01` marked `READY` and 3 contract cards under `Active Contracts`.
- **Select a contract.** Click the first `Tier I (Low)` contract card. Its border highlights and the `[ DEPLOY STRIKE ]` button becomes enabled.
- **Deploy to arena.** Click `[ DEPLOY STRIKE ]`. Route changes to `/strike-report`, `<canvas>` is rendered with non-zero bounding box, and `Hostile Targets` shows `WAVE 1/1`.
- **Toggle pure auto-battler controls.** Click `SPEED: 1X` -> button reads `SPEED: 2X` and arena badge reads `LIVE 2X`. Click `OVERLAYS: OFF` -> button reads `OVERLAYS: ON`. Click `PAUSE` -> button reads `RESUME` and arena badge reads `PAUSED`, then click `RESUME`.
- **Retreat and settle salvage.** Click `RETREAT`. The post-battle Settlement card appears with heading `STRIKE FAILED // EMERGENCY SALVAGE` and non-zero `+SCR` and `+CR` amounts.
- **Confirm persistence.** Check TopBar `CR:` and `SCR:` match the earned salvage and `localStorage.getItem('rogueBlade_resources')` stores the same non-zero `credits` and `scrap`.
- **Mobile & console check.** Resize viewport to `375x812`, verify `document.documentElement.scrollWidth <= window.innerWidth`, confirm `0` uncaught console errors, and capture a screenshot.

## Gotchas

- Navigating directly to `/strike-report` without selecting a contract redirects immediately back to `/liberation`.
- `Tier I` starter drone fights can end naturally before `RETREAT` if you wait too long; toggle arena controls promptly after entering `/strike-report`.
- `[ DEPLOY STRIKE ]` stays disabled until a contract card is clicked, even when `Rogue_Unit_01` is `READY`.
