# Settings & Save Data

Settings lets a player switch the visual UI theme, configure the Auto-Scrap Polymer-to-Scrap conversion tier, inspect career statistics, and reset all saved progression back to the Starter Kit.

## Sub-features

- `settings-theme-switch` applies `theme-zenith`, `theme-ripperdoc`, or `theme-neuromancer` to `document.body` and persists `rogueBlade_theme`.
- `settings-autoscrap` sets Auto-Scrap conversion (`OFF`, `TIER I (25%)`, `TIER II (50%)`, `TIER III (75%)`) in `rogueBlade_autoScrapTier`.
- `settings-reset-save` requires two-step confirmation (`RESET SAVE DATA` -> `CONFIRM FULL RESET`), wipes progression, and shows `Save data reset to Starter Kit.`.

## How to get to it (user POV)

- Choose `SETTINGS` in the sticky `TopBar` from any route.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.

- **Open Settings.** Click `SETTINGS` in the `TopBar`. Route changes to `/settings` with heading `SYSTEM SETTINGS`.
- **Switch theme.** Click `RIPPERDOC TERMINAL`. Confirm `document.body.classList.contains('theme-ripperdoc')` is `true` and `localStorage.getItem('rogueBlade_theme') === 'ripperdoc'`.
- **Set Auto-Scrap.** Click `TIER II (50%)`. Confirm `localStorage.getItem('rogueBlade_autoScrapTier') === '2'`.
- **Reset save data.** Click `RESET SAVE DATA`, then click `CONFIRM FULL RESET`. Status message `Save data reset to Starter Kit.` appears and TopBar resets to `CR: 0`, `PLY: 0`, `SCR: 0`.
- **Confirm persistence.** Reload `/settings` and verify `rogueBlade_saveVersion` is set and career Victories/Defeats read `0`.

## Gotchas

- Clicking `RESET SAVE DATA` only reveals `CONFIRM FULL RESET` and `CANCEL`; clicking `CANCEL` aborts without wiping data.
- `theme-neuromancer` is the default theme on a fresh save.
