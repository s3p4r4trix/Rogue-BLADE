---
name: verify
description: "Verify Rogue:BLADE end-to-end through its live Angular 21 Web UI and Three.js 3D Isometric Arena. Use to launch an isolated dev server, run health checks, drive real user journeys (Hub, Hardware Workshop, Rogue OS Gambits, Genesis Chamber, Liberation Strike, Settings), capture persistent proof, and tear down cleanly."
---

# Verify Rogue:BLADE

Rogue:BLADE is a client-side Angular 21 + Tailwind CSS + lazy-loaded Three.js auto-battler with `localStorage` persistence (`rogueBlade_*` keys). There is no backend API; every user flow runs in the browser.

Read [the feature map](./features/README.md) before driving the app, then follow the matching feature recipe.

## Claude Code Tool Mapping

The steps below name Antigravity tools. In Claude Code, substitute:

| Antigravity | Claude Code |
| :--- | :--- |
| `run_command` with `IsDaemon: true` | `Bash` with `run_in_background: true` |
| `manage_task` | `TaskStop` |
| `browser` subagent | `mcp__claude-in-chrome__*` tools, driven directly (load the `claude-in-chrome` skill first) |
| `BROWSER_HOST_FACTS` | The tab URL and screenshots returned by those browser tools. Pass `--screenshot` only for a file that exists on disk. |

After resizing for a viewport check, read `window.innerWidth`: a tiling window manager can ignore the resize. If no browser tools are available, report the UI journey as unverified.

## Launch

Start an isolated verification server on port `4299` (never reuse a user's `:4200` dev server):

```bash
node .agents/skills/verify/scripts/verify-ctl.mjs serve --port 4299 --run-id <run-id>
```

- Run this with `IsDaemon: true` and wait until `[verify-ctl] READY http://127.0.0.1:4299 ...` appears in the task output.
- `serve` refuses to start if `127.0.0.1:<port>` is already listening, preventing double-driving.
- State is written to `/tmp/rogue-blade-verify-<run-id>.json`, and persistent proof lives in `/tmp/rogue-blade-verify-evidence/<run-id>/`.
- To isolate browser persistence (`localStorage`) from any previous run, clear `localStorage` and reload `http://127.0.0.1:<port>/hub` before driving a feature.

## Doctor

Run this read-only check before driving or whenever anything looks off:

```bash
node .agents/skills/verify/scripts/verify-ctl.mjs doctor --run-id <run-id>
```

`doctor` exits `0` only when:
- `/tmp/rogue-blade-verify-<run-id>.json` exists and both `wrapperPid` and `serverPid` are alive.
- `http://127.0.0.1:<port>/` returns HTTP `200` containing `<title>RogueBlade</title>` and `<app-root>`.
- `git rev-parse --short HEAD` matches the `gitSha` recorded at launch.
- The evidence directory `/tmp/rogue-blade-verify-evidence/<run-id>` exists.

## Drive

Drive the running app with Antigravity's `browser` subagent (`Model: "flash"`). Never drive via `curl`, internal store setters, or test-only hooks.

- **Entry URL:** `http://127.0.0.1:4299/hub`
- **Routes:** `/hub`, `/hardware`, `/routine`, `/genesis`, `/liberation`, `/strike-report`, `/settings`
- **Stable Handles:** Prefer the room navigation (top bar on desktop, bottom tab bar `data-testid="room-tab-bar"` on phones: `Base`, `Workshop`, `Gambits`, `Research`, `Missions`) and the `Settings` gear, button labels (`Deploy to <contract>` / `data-testid="deploy-strike"`, `Retreat`, `Pause`, `Resume`, `Speed 1x`, `Overlays off`, `← Base`, `Stay and fight`, `Retreat and leave`, `Start · Ns`, `+ Add rule`, `Reset save data`, `Yes, erase everything`), and form labels (`Drone name`, `AI module`, `Engine`, `Hull`, `Blade`, `Energy Cell`, `Reactor`, `Processor`, `Sensor`, `Shield`, `If`, `Then`).
- **Viewports:** Test at mobile `375x812` (`document.documentElement.scrollWidth <= window.innerWidth`) and desktop `1280x800` as required by the feature recipe.
- **State Reset:** To start from a clean starter kit (`CR: 0`, `PLY: 0`, `SCR: 0`), run `localStorage.clear(); location.reload();` in the browser or click the `Settings` gear -> `Reset save data` -> `Yes, erase everything`.

## Evidence

Every proof must show the user action and the resulting state, not just a static landing page:
- Capture a screenshot from the `browser` subagent and verify its path and visited origin against the host-delivered `BROWSER_HOST_FACTS` message. Never cite an origin or screenshot path that `BROWSER_HOST_FACTS` did not confirm.
- For mutations (renaming a drone, editing Gambits, decoding a blueprint, settling a strike, resetting save data), verify both the visible UI change AND persistence in `localStorage` (`rogueBlade_shurikens`, `rogueBlade_routinesMap`, `rogueBlade_resources`, `rogueBlade_projects`, `rogueBlade_theme`) across a page reload.
- Record persistent evidence into `/tmp/rogue-blade-verify-evidence/<run-id>/` so it survives server teardown:

```bash
node .agents/skills/verify/scripts/verify-ctl.mjs record-evidence \
  --run-id <run-id> \
  --feature <feature-id> \
  --entry <entry-point> \
  --summary "<observed actions, state, console errors>" \
  --screenshot "<host-verified-screenshot-path>" \
  --viewport "375x812"
```

## Cleanup

Always tear down the instance you started, even when a drive fails:

```bash
node .agents/skills/verify/scripts/verify-ctl.mjs stop --run-id <run-id>
```

- `stop` terminates only the exact recorded `serverPid` process group and `wrapperPid` (never kills by process name), deletes `/tmp/rogue-blade-verify-<run-id>.json`, and **preserves** `/tmp/rogue-blade-verify-evidence/<run-id>/`.
- If launched via `run_command` with `IsDaemon: true`, also confirm the background task is stopped via `manage_task`.
- After cleanup, verify `proof.json` and copied screenshots still exist in `/tmp/rogue-blade-verify-evidence/<run-id>/`.

## User Live Preview
When the user asks to spin up a live browser or local instance for manual inspection:
1. Launch `node .agents/skills/verify/scripts/verify-ctl.mjs serve --port 4299 --run-id live-preview` with `IsDaemon: true` and wait for `READY`.
2. Report `http://127.0.0.1:4299/hub` to the user.
3. Always run `node .agents/skills/verify/scripts/verify-ctl.mjs stop --run-id live-preview` before committing or ending the session.

## Helpers

| Command | Purpose |
| :--- | :--- |
| `node .agents/skills/verify/scripts/verify-ctl.mjs serve --port 4299 --run-id <id>` | Launch isolated `ng serve` and wait for `<app-root>` readiness. |
| `node .agents/skills/verify/scripts/verify-ctl.mjs doctor --run-id <id>` | Read-only health, PID, git SHA, and HTTP 200 HTML check. |
| `node .agents/skills/verify/scripts/verify-ctl.mjs record-evidence --run-id <id> --feature <f> --entry <e> --summary <s> [--screenshot <p>] [--viewport <v>]` | Copy screenshot and append structured entry to `proof.json`. |
| `node .agents/skills/verify/scripts/verify-ctl.mjs stop --run-id <id>` | Stop recorded PIDs, remove runtime state file, keep evidence intact. |
