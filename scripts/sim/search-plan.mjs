/**
 * Pure planning helpers for `npm run sim:search` (scripts/sim-search.mjs).
 * No I/O and no fights: argument parsing, catalog checks, builds-file generation and the
 * hill-climb stop rule live here so `npm run check` can unit-test them without starting Angular.
 */
import { availableParallelism } from 'node:os';
import { MIN_RUNS, TIER_TO_BOARD_SLOT } from './run-cells.mjs';
import { rankLoadouts } from './loadout-search.mjs';
import { wilsonInterval } from './wilson.mjs';

/** Confirmation seeds start here; search seeds start at 0 (docs/development_protocols.md Section 3). */
export const MIN_CONFIRM_OFFSET = 1000;
/** Measured 2026-12-14 on a 4-core box: seconds per fight in the sim spec. */
const SECONDS_PER_FIGHT = 0.15;
/** Measured 2026-12-14: Angular startup cost paid once per sim spec invocation. */
const SECONDS_PER_ANGULAR_START = 10;
/**
 * The starter form (DEFAULT_SHURIKEN, form-shuriken) used when the build leaves `formDesign` out.
 * WHY: only `requiredFormId` checks read it, and the starter form satisfies none of them.
 */
export const STARTER_FORM_ID = 'form-shuriken';

/**
 * Parses `--build <name> --builds <file> --tier <I|II|III> [--out <file>] [--confirmOffset n] [--maxSlots n] [--workers n]`.
 *
 * WHY strict: an unknown option or a confirmation offset inside the search seeds would produce a
 * verdict that looks valid but reuses seeds the search already fitted to (selection bias).
 *
 * @param {string[]} argv Arguments after the script name.
 * @returns {{ build: string, builds: string, tier: string, boardSlot: number, out: string | null, confirmOffset: number, maxSlots: number | null, workers: number }}
 */
export function parseSearchArgs(argv) {
  const rawOptions = { build: null, builds: null, tier: null, out: null, confirmOffset: String(MIN_CONFIRM_OFFSET), maxSlots: null, workers: null };
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index].replace(/^--/, '');
    if (!Object.hasOwn(rawOptions, key)) throw new Error(`Unknown option --${key}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`--${key} needs a value.`);
    rawOptions[key] = value;
  }
  for (const required of ['build', 'builds', 'tier']) {
    if (rawOptions[required] === null) throw new Error(`--${required} is required.`);
  }
  const tierLabel = rawOptions.tier.trim();
  // WHY hasOwn: a plain lookup would accept inherited names such as `constructor` or `__proto__`.
  const boardSlot = Object.hasOwn(TIER_TO_BOARD_SLOT, tierLabel) ? TIER_TO_BOARD_SLOT[tierLabel] : undefined;
  if (boardSlot === undefined) throw new Error(`Unknown tier "${rawOptions.tier}". The contract board offers I, II, III, and IV.`);
  const confirmOffset = Number(rawOptions.confirmOffset);
  if (!Number.isInteger(confirmOffset) || confirmOffset < MIN_CONFIRM_OFFSET) {
    throw new Error(`--confirmOffset must be an integer of at least ${MIN_CONFIRM_OFFSET} so confirmation seeds never overlap the search seeds.`);
  }
  // WHY: run index is added to the offset; past 2^53 the sum loses precision and seeds collide.
  if (!Number.isSafeInteger(confirmOffset + MIN_RUNS)) {
    throw new Error('--confirmOffset is too large for distinct seeds (offset + run index must stay a safe integer).');
  }
  let maxSlots = null;
  if (rawOptions.maxSlots !== null) {
    maxSlots = Number(rawOptions.maxSlots);
    if (!Number.isInteger(maxSlots) || maxSlots < 1) throw new Error('--maxSlots must be a positive integer.');
  }
  // WHY default 4 cap: the reference box has 4 cores and each worker is a single-threaded Angular process.
  let workers = Math.min(4, availableParallelism());
  if (rawOptions.workers !== null) {
    workers = Number(rawOptions.workers);
    if (!Number.isInteger(workers) || workers < 1) throw new Error('--workers must be an integer >= 1.');
  }
  return { build: rawOptions.build, builds: rawOptions.builds, tier: rawOptions.tier.trim(), boardSlot, out: rawOptions.out, confirmOffset, maxSlots, workers };
}

/**
 * Rejects a catalog dump that is missing a list or has an empty one.
 *
 * WHY: an empty trigger or action list would enumerate zero candidates and the driver would
 * report "no loadout passes" for a search that never ran. A garbled dump must fail loudly.
 *
 * @param {unknown} catalog Parsed SIMCATALOG payload.
 */
export function validateCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object') throw new Error('Catalog dump is not an object.');
  for (const listName of ['triggers', 'actions', 'sensors', 'processors']) {
    const list = catalog[listName];
    if (!Array.isArray(list) || list.length === 0) throw new Error(`Catalog dump has no ${listName}; refusing to search.`);
  }
}

/**
 * Resolves the one drone the search programs and the facts that decide its candidates.
 *
 * WHY: the sensor name gates triggers, the form gates Piercing Dash, a Leader role gates Focus Fire,
 * and the processor caps slots. Slots left out of `parts` keep the starter part, which is catalog
 * index 0 (DEFAULT_SHURIKEN takes the first inventory entry). Squads are out of scope for v1, so a
 * multi-drone build fails instead of searching only one member's Gambits.
 *
 * @param {{ builds: { name: string, drones: object[] }[] }} buildFile Parsed builds file.
 * @param {string} buildName Build to search.
 * @param {{ sensors: {id: string, name: string}[], processors: {id: string, slots: number}[] }} catalog Validated catalog.
 * @returns {{ droneSpec: object, sensorName: string, processorSlots: number, formId: string, hasLeader: boolean }}
 */
export function describeSearchDrone(buildFile, buildName, catalog) {
  const build = buildFile.builds.find((candidate) => candidate.name === buildName);
  if (!build) {
    throw new Error(`Unknown build "${buildName}". Builds in file: ${buildFile.builds.map((candidate) => candidate.name).join(', ')}`);
  }
  if (!Array.isArray(build.drones) || build.drones.length !== 1) {
    throw new Error(`Build "${buildName}" has ${build.drones?.length ?? 0} drones; sim:search supports a single drone only.`);
  }
  const [droneSpec] = build.drones;
  const parts = droneSpec.parts ?? {};
  const sensorId = parts.sensor ?? catalog.sensors[0].id;
  const sensor = catalog.sensors.find((entry) => entry.id === sensorId);
  if (!sensor) throw new Error(`Build "${buildName}" uses sensor "${sensorId}", which is not in the catalog dump.`);
  const processorId = parts.processor ?? catalog.processors[0].id;
  const processor = catalog.processors.find((entry) => entry.id === processorId);
  if (!processor) throw new Error(`Build "${buildName}" uses processor "${processorId}", which is not in the catalog dump.`);
  return {
    droneSpec,
    sensorName: sensor.name,
    processorSlots: processor.slots,
    formId: parts.formDesign ?? STARTER_FORM_ID,
    // A lone drone has no Follower and no Leader to follow; Focus Fire needs both.
    hasLeader: false,
  };
}

/**
 * Human-readable, unique cell name for a loadout.
 * WHY: the sim reports results by build name, so the name must map back to exactly one ordered
 * loadout; it also keeps the raw `--out` JSON readable without a lookup table.
 *
 * @param {[string, string][]} loadout Ordered [triggerId, actionId] pairs.
 * @returns {string}
 */
export function loadoutName(loadout) {
  return loadout.map(([triggerId, actionId]) => `${triggerId}>${actionId}`).join(' | ');
}

/**
 * One single-drone build per loadout, each a copy of the searched drone with its `gambits` replaced.
 * WHY copies: the same drone spec seeds every round; mutating it would leak one loadout into the next.
 *
 * @param {object} droneSpec The searched drone from the builds file.
 * @param {[string, string][][]} loadouts Loadouts to play.
 * @returns {{ name: string, drones: object[] }[]}
 */
export function createLoadoutBuilds(droneSpec, loadouts) {
  return loadouts.map((loadout) => ({ name: loadoutName(loadout), drones: [{ ...droneSpec, gambits: loadout }] }));
}

/**
 * Hill-climb stop rule: keep climbing only when the best extension beats the current best by a
 * Wilson-overlap-free margin (extension low bound above current high bound).
 * WHY: 100-run rates move several points by chance alone; accepting an overlapping "improvement"
 * would grow loadouts on noise and spend the extra slot for nothing.
 *
 * @param {{ wins: number, trials: number }} currentBest
 * @param {{ wins: number, trials: number }} bestExtension
 * @returns {boolean}
 */
export function extensionBeatsCurrent(currentBest, bestExtension) {
  return wilsonInterval(bestExtension.wins, bestExtension.trials).low > wilsonInterval(currentBest.wins, currentBest.trials).high;
}

/**
 * One hill-climb step: decides whether the best extension replaces the current best.
 * WHY: the loadout sent to confirmation is the climb's accepted loadout, never the max over every
 * evaluated extension. Rejected extensions are noise; maxing over them inflates the winner's curse
 * and contradicts the stop rule's own rationale.
 *
 * @param {{ wins: number, trials: number }} currentBest Accepted loadout so far.
 * @param {{ wins: number, trials: number }[]} extensionResults Results of every extension of it.
 * @returns {{ accepted: boolean, best: object }} `best` is the extension when accepted, else `currentBest`.
 */
export function climbStep(currentBest, extensionResults) {
  const bestExtension = rankLoadouts(extensionResults)[0];
  if (bestExtension && extensionBeatsCurrent(currentBest, bestExtension)) return { accepted: true, best: bestExtension };
  return { accepted: false, best: currentBest };
}

/**
 * Wall-time estimate printed before a stage starts.
 * WHY: a search stage costs minutes; the user should see the bill before paying it.
 *
 * @param {number} fights Fights the stage plays.
 * @param {number} angularStarts Sequential sim rounds (workers start concurrently, so each round pays one start).
 * @param {number} [workers] Parallel processes sharing the fights.
 * @returns {number} Estimated seconds.
 */
export function estimateSeconds(fights, angularStarts, workers = 1) {
  return (fights * SECONDS_PER_FIGHT) / workers + angularStarts * SECONDS_PER_ANGULAR_START;
}

/**
 * Throws unless a round returned the expected cells, each with exactly `expectedRuns` fights.
 * WHY: a worker that stops early can still emit a cell; judging a 3-run cell as if it had 100
 * would quote a rate the protocol never measured.
 *
 * @param {{ build: string, runs: unknown[] }[]} cells Cells from one round.
 * @param {number} expectedCells Builds played this round.
 * @param {number} expectedRuns Runs every cell must hold (config.runs).
 */
export function assertCompleteCells(cells, expectedCells, expectedRuns) {
  if (cells.length !== expectedCells) {
    throw new Error(`Expected ${expectedCells} cells but the simulator returned ${cells.length}. Results would be partial.`);
  }
  for (const cell of cells) {
    if (cell.runs.length !== expectedRuns) {
      throw new Error(`Cell "${cell.build}" has ${cell.runs.length} runs, expected ${expectedRuns}. Results would be partial.`);
    }
  }
}
