/**
 * Shared sim runner: starts the Angular sim spec (`ng run rogue-blade:sim`) and collects its
 * stdout markers. Lives apart from scripts/sim.mjs so the Gambit search driver can reuse it
 * instead of duplicating the spawn and parsing logic.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Protocol constants shared by `npm run sim` and `npm run sim:search`.
 * WHY here: both runners must play fights under the same protocol (docs/development_protocols.md
 * Section 3); one definition keeps them from drifting apart.
 */
/** Fewest runs per cell; below this the Wilson intervals are too wide to quote. */
export const MIN_RUNS = 100;
/** Seconds past the contract length before an open fight counts as unsettled (a loss). */
export const SETTLE_CAP_SECONDS = 1800;
/** Fixed simulation step, matching the game's 30 Hz tick. */
export const TICK_SECONDS = 1 / 30;
/** Contract board tier label to board slot index in the sim spec. */
export const TIER_TO_BOARD_SLOT = { I: 0, II: 1, III: 2, IV: 3 };

/**
 * Reads and validates a builds file (`builds`, optional `overrides`, `whatIf`, `_comment`).
 *
 * WHY shared: a misspelled top-level key would silently run an unpatched baseline, so both runners
 * reject it with the same message.
 *
 * @param {string} path Path to the JSON builds file.
 * @returns {{ builds: object[], overrides?: object, whatIf?: object }}
 */
export function loadBuildFile(path) {
  const buildFile = JSON.parse(readFileSync(path, 'utf8'));
  const unknownKeys = Object.keys(buildFile).filter((key) => key !== 'builds' && key !== 'overrides' && key !== 'whatIf' && key !== '_comment');
  if (unknownKeys.length > 0) throw new Error(`Unknown key(s) in ${path}: ${unknownKeys.join(', ')}. Allowed: builds, overrides, whatIf.`);
  if (!Array.isArray(buildFile.builds) || buildFile.builds.length === 0) throw new Error(`${path} has no builds.`);
  return buildFile;
}

/** Default sim process; tests inject a tiny node script instead. */
const DEFAULT_SIM_COMMAND = { file: 'npx', args: ['ng', 'run', 'rogue-blade:sim'] };
/** Sim processes still running. WHY: a failed round or a Ctrl-C must not orphan Angular workers. */
const activeChildren = new Set();

/** SIGTERMs every running sim process. */
function killActiveChildren() {
  for (const child of activeChildren) child.kill('SIGTERM');
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    killActiveChildren();
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });
}

/**
 * Runs the sim spec once with the given config and streams its stdout line by line.
 *
 * WHY: runCells and readCatalog differ only in which marker they read and how they judge success,
 * so the spawn, line buffering and exit handling live in one place.
 *
 * @param {object} config Serialized into SIM_CONFIG for the spec.
 * @param {(line: string) => boolean | void} onLine Called per stdout line; return true when the line is a
 *   failure signal (kept for the "Tests failed" / "Error:" heuristic).
 * @param {{ file: string, args: string[] }} [command] Process to run (injectable for tests).
 * @returns {Promise<{ code: number | null, failed: boolean }>} Exit code and whether a failure line was seen.
 */
function spawnSim(config, onLine, command = DEFAULT_SIM_COMMAND) {
  return new Promise((resolve, reject) => {
    const child = spawn(command.file, command.args, {
      env: { ...process.env, SIM_CONFIG: JSON.stringify(config) },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    activeChildren.add(child);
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
    child.on('close', (code) => {
      activeChildren.delete(child);
      resolve({ code, failed });
    });
  });
}

/**
 * Plays every configured cell (build x tier) and returns the raw per-fight results.
 *
 * WHY: moved verbatim from scripts/sim.mjs so `npm run sim` output stays identical.
 *
 * @param {object} config The SIM_CONFIG payload (builds, boardSlots, runs, seeds, ...).
 * @param {{ file: string, args: string[] }} [command] Process to run (injectable for tests).
 * @returns {Promise<object[]>} One entry per cell, in completion order.
 */
export async function runCells(config, command) {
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
  }, command);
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

/**
 * Splits builds into at most `workerCount` contiguous, non-empty chunks of near-equal size.
 *
 * WHY contiguous and balanced: every build costs the same fights, so equal sizes equalise worker
 * wall time; capping chunks at the build count avoids spawning an Angular start (about 10 s) for
 * an empty worker.
 *
 * @param {object[]} builds Builds of one round.
 * @param {number} workerCount Requested parallel processes (integer >= 1).
 * @returns {object[][]} Chunks whose concatenation equals `builds`.
 */
export function splitBuildsForWorkers(builds, workerCount) {
  if (!Number.isInteger(workerCount) || workerCount < 1) throw new Error(`workerCount must be an integer >= 1, got ${workerCount}.`);
  const chunkCount = Math.min(workerCount, builds.length);
  const baseSize = chunkCount === 0 ? 0 : Math.floor(builds.length / chunkCount);
  const largerChunks = chunkCount === 0 ? 0 : builds.length % chunkCount;
  const chunks = [];
  let start = 0;
  for (let index = 0; index < chunkCount; index += 1) {
    const size = baseSize + (index < largerChunks ? 1 : 0);
    chunks.push(builds.slice(start, start + size));
    start += size;
  }
  return chunks;
}

/**
 * Reorders cells to follow the original build order (stable within a build, so tier order survives).
 *
 * WHY: workers finish in any order and runCells reports completion order; callers and `--out`
 * files expect the same ordering a single process gives.
 *
 * @param {{ name: string }[]} builds Original builds.
 * @param {{ build: string }[]} cells Cells from all workers.
 * @returns {object[]}
 */
export function mergeCellsInBuildOrder(builds, cells) {
  const buildIndex = new Map();
  builds.forEach((build, index) => {
    if (!buildIndex.has(build.name)) buildIndex.set(build.name, index);
  });
  for (const cell of cells) {
    if (!buildIndex.has(cell.build)) throw new Error(`Worker returned a cell for unknown build "${cell.build}".`);
  }
  return cells
    .map((cell, position) => ({ cell, position }))
    .sort((left, right) => buildIndex.get(left.cell.build) - buildIndex.get(right.cell.build) || left.position - right.position)
    .map((entry) => entry.cell);
}

/**
 * Runs each chunk of builds through `runner` concurrently and merges the cells in build order.
 *
 * WHY injectable runner: lets tests cover concurrency, merge and failure handling without Angular.
 * Any failing worker rejects the round, because a partial cell set would silently shrink the search.
 *
 * @param {object} config Base SIM_CONFIG; `builds` is replaced per chunk.
 * @param {object[]} builds All builds of the round.
 * @param {number} workerCount Requested parallel processes.
 * @param {(config: object) => Promise<object[]>} runner Runs one chunk (runCells in production).
 * @returns {Promise<object[]>}
 */
export async function runChunksInParallel(config, builds, workerCount, runner) {
  const chunks = splitBuildsForWorkers(builds, workerCount);
  const results = await Promise.all(
    chunks.map((chunk, index) =>
      runner({ ...config, builds: chunk }).catch((error) => {
        // WHY: Promise.all rejects on the first failure; without this the siblings run on as orphans.
        killActiveChildren();
        throw new Error(`Worker ${index + 1} of ${chunks.length} failed, round aborted: ${error.message}`);
      }),
    ),
  );
  return mergeCellsInBuildOrder(builds, results.flat());
}

/**
 * Plays a round across `workerCount` concurrent sim processes; 1 worker is exactly runCells.
 *
 * WHY: one process is single-threaded (about 0.15 s per fight); fight seeds depend only on run
 * index and seedOffset, so splitting builds across processes cannot change any result.
 *
 * @param {object} config The SIM_CONFIG payload.
 * @param {number} workerCount Parallel processes (integer >= 1).
 * @returns {Promise<object[]>} Cells in original build order.
 */
export function runCellsParallel(config, workerCount) {
  if (workerCount === 1) return runCells(config);
  return runChunksInParallel(config, config.builds, workerCount, runCells);
}
