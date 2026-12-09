# Settings & Save Data

Settings lets a player toggle room backgrounds (`On` / `Off`) for a high-contrast / low-battery mode, configure sound and the Auto-Scrap Polymer-to-Scrap conversion tier, inspect career statistics, and reset all saved progression back to the Starter Kit.

## Sub-features

- `settings-room-backdrops` toggles the `Room backgrounds` switch (`role="switch"`, `aria-checked`, label `On` / `Off`), updating `body.substrata-backdrops-off` / `body.substrata-backdrops-on` and persisting `rogueBlade_roomBackdrops` (under canonical `theme-substrata` / `rogueBlade_theme === 'substrata'`).
- `settings-ambient` toggles the `Ambient sound` switch (`data-testid="audio-ambient-toggle"`, `role="switch"`, label `On` / `Off`) and persists `rogueBlade_ambientEnabled` (outside the save schema, so `Reset save data` leaves it alone). Ambient voices only start after the first tap or key press unlocks WebAudio.
- `settings-autoscrap` sets Auto-scrap conversion (`Off`, `25%`, `50%`, `75%`; tiers 0–3) in `rogueBlade_autoScrapTier`.
- `settings-reset-save` requires two-step confirmation (`Reset save data` -> `Yes, erase everything`), wipes progression, and shows `Save data erased. You are back to the starter kit.`.

## How to get to it (user POV)

- Click the gear button (`aria-label="Settings"`) in the sticky `TopBar` from any route.

## Driving it with browser

Preconditions:

- App is healthy at `http://127.0.0.1:4299/hub`.

- **Open Settings.** Click the `Settings` gear in the `TopBar`. Route changes to `/settings` with heading `Settings`.
- **Toggle room backgrounds.** Click the `Room backgrounds` switch (`On`). It reads `Off` with `aria-checked="false"`, `document.body.classList.contains('substrata-backdrops-off')` is `true`, and `localStorage.getItem('rogueBlade_roomBackdrops') === 'false'`. Click again to restore `On`.
- **Set Auto-scrap.** Click `50%`. Confirm `localStorage.getItem('rogueBlade_autoScrapTier') === '2'`.
- **Reset save data.** Click `Reset save data`, then click `Yes, erase everything`. Status message `Save data erased. You are back to the starter kit.` appears and the TopBar resources reset to `0`.
- **Confirm persistence.** Reload `/settings` and verify `rogueBlade_saveVersion` is set and `Missions won` / `Missions lost` read `0`.

## Gotchas

- Clicking `Reset save data` only reveals `Yes, erase everything` and `Cancel`; clicking `Cancel` aborts without wiping data.
- `theme-substrata` with Room Backdrops `ON` (`rogueBlade_roomBackdrops !== 'false'`) is the canonical default on a fresh save.
