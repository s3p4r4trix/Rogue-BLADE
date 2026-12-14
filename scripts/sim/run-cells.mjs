/**
 * Shared sim runner: starts the Angular sim spec (`ng run rogue-blade:sim`) and collects its
 * stdout markers. Lives apart from scripts/sim.mjs so the Gambit search driver can reuse it
 * instead of duplicating the spawn and parsing logic.
 */
import { spawn } from 'node:child_process';

/**
 * Runs the sim spec once with the given config and streams its stdout line by line.
 *
 * WHY: runCells and readCatalog differ only in which marker they read and how they judge success,
 * so the spawn, line buffering and exit handling live in one place.
 *
 * @param {object} config Serialized into SIM_CONFIG for the spec.
 * @param {(line: string) => boolean | void} onLine Called per stdout line; return true when the line is a
 *   failure signal (kept for the "Tests failed" / "Error:" heuristic).
 * @returns {Promise<{ code: number | null, failed: boolean }>} Exit code and whether a failure line was seen.
 */
function spawnSim(config, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['ng', 'run', 'rogue-blade:sim'], {
      env: { ...process.env, SIM_CONFIG: JSON.stringify(config) },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    let buffer = '';
    let failed = false;
    child.on('error', reject);
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (onLine(line)) failed = true;
      }
    });
    child.on('close', (code) => resolve({ code, failed }));
  });
}

/**
 * Plays every configured cell (build x tier) and returns the raw per-fight results.
 *
 * WHY: moved verbatim from scripts/sim.mjs so `npm run sim` output stays identical.
 *
 * @param {object} config The SIM_CONFIG payload (builds, boardSlots, runs, seeds, ...).
 * @returns {Promise<object[]>} One entry per cell, in completion order.
 */
export async function runCells(config) {
  const cells = [];
  const { code, failed } = await spawnSim(config, (line) => {
    const marker = line.indexOf('SIMCELL');
    if (marker >= 0) {
      const cell = JSON.parse(line.slice(marker + 'SIMCELL'.length));
      cells.push(cell);
      process.stderr.write(`[sim] finished ${cell.build} at ${cell.tier} (${cells.length} cells)\n`);
      return false;
    }
    if (/Tests\s.*failed|Error:/.test(line)) {
      process.stderr.write(line + '\n');
      return true;
    }
    return false;
  });
  if (code !== 0 || failed) throw new Error(`Simulator exited with code ${code}. See the output above.`);
  return cells;
}

/**
 * Reads the Gambit/hardware catalog from the sim spec's catalog-only mode.
 *
 * WHY: the search driver needs trigger, action, sensor and processor data that lives in TypeScript;
 * dumping it from the spec avoids parsing TS and cannot drift from the engine's own data. It rejects
 * on a non-zero exit or a missing SIMCATALOG line so a broken catalog never degrades into an empty search.
 *
 * @returns {Promise<{ triggers: {id: string, requiredSensor?: string}[], actions: {id: string, requiredFormId?: string}[], sensors: {id: string, name: string}[], processors: {id: string, slots: number}[] }>}
 */
export async function readCatalog() {
  let catalog = null;
  const { code } = await spawnSim({ catalogOnly: true }, (line) => {
    const marker = line.indexOf('SIMCATALOG');
    if (marker >= 0) catalog = JSON.parse(line.slice(marker + 'SIMCATALOG'.length));
    return false;
  });
  if (code !== 0) throw new Error(`Catalog dump exited with code ${code}. See the output above.`);
  if (!catalog) throw new Error('Catalog dump finished without a SIMCATALOG line.');
  return catalog;
}
