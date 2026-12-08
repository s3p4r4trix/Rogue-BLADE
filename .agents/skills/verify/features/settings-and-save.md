# Settings & Save Data

Settings displays the canonical Substrata holographic HUD status, lets a player toggle Room Backdrops (`ON` / `OFF`) for pure-terminal / low-battery contrast mode, configure Combat Audio and the Auto-Scrap Polymer-to-Scrap conversion tier, inspect career statistics, and reset all saved progression back to the Starter Kit.

## Sub-features

- `settings-room-backdrops` toggles `ROOM BACKDROPS: ON` / `ROOM BACKDROPS: OFF`, updating `body.substrata-backdrops-off` / `body.substrata-backdrops-on` and persisting `rogueBlade_roomBackdrops` (under canonical `theme-substrata` / `rogueBlade_theme === 'substrata'`).
- `settings-autoscrap` sets Auto-Scrap conversion (`OFF`, `TIER I (25%)`, `TIER II (50%)`, `TIER III (75%)`) in `rogueBlade_autoScrapTier`.
- `settings-reset-save` requires two-step confirmation (`RESET SAVE DATA` -> `CONFIRM FULL RESET`), wipes progression, and shows `Save data reset to Starter Kit.`.

## How to get to it (user POV)

- Choose `SETTINGS` in the sticky `TopBar` from any route.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.

- **Open Settings.** Click `SETTINGS` in the `TopBar`. Route changes to `/settings` with heading `SYSTEM SETTINGS` and `ACTIVE THEME: SUBSTRATA`.
- **Toggle Room Backdrops.** Click `ROOM BACKDROPS: ON`. Button reads `ROOM BACKDROPS: OFF`, `document.body.classList.contains('substrata-backdrops-off')` is `true`, and `localStorage.getItem('rogueBlade_roomBackdrops') === 'false'`. Click again to restore `ROOM BACKDROPS: ON`.
- **Set Auto-Scrap.** Click `TIER II (50%)`. Confirm `localStorage.getItem('rogueBlade_autoScrapTier') === '2'`.
- **Reset save data.** Click `RESET SAVE DATA`, then click `CONFIRM FULL RESET`. Status message `Save data reset to Starter Kit.` appears and TopBar resets to `CR: 0`, `PLY: 0`, `SCR: 0`.
- **Confirm persistence.** Reload `/settings` and verify `rogueBlade_saveVersion` is set and career Victories/Defeats read `0`.

## Gotchas

- Clicking `RESET SAVE DATA` only reveals `CONFIRM FULL RESET` and `CANCEL`; clicking `CANCEL` aborts without wiping data.
- `theme-substrata` with Room Backdrops `ON` (`rogueBlade_roomBackdrops !== 'false'`) is the canonical default on a fresh save.
