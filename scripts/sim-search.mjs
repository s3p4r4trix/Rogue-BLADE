#!/usr/bin/env node
/**
 * Gambit loadout search driver for the M2.9 win-rate gate (docs/roadmap.md, "The Win-Rate Gate").
 *
 *   npm run sim:search -- --build "Tier II reference" --builds scripts/sim/reference-builds.json --tier II
 *   npm run sim:search -- ... --out search.json        # also save every round's raw per-fight outcomes
 *   npm run sim:search -- ... --confirmOffset 2000     # other unseen confirmation seeds (never below 1000)
 *   npm run sim:search -- ... --maxSlots 1             # stop the climb early (default: processor slot count)
 *
 * Steps, all under the `npm run sim` protocol (fights to settlement, 100 runs per cell, board enemy mix):
 *   1. Search (seed offset 0): play every one-slot loadout the build's sensor, form and role allow.
 *   2. Hill-climb (seed offset 0): append one pair at a time; keep the best extension only while its
 *      Wilson interval sits wholly above the current best's, up to the slot limit.
 *   3. Confirm (seed offset >= 1000): replay only the single top-ranked loadout and the default routines
 *      on seeds the search never saw, and judge the gate on those numbers alone. Confirming several
 *      and keeping the best would bring back the selection bias the fresh seeds remove.
 *
 * The verdict covers the searched set only: "no loadout passes" means none of the loadouts tried here.
 * The driver reports; it never edits balance numbers.
 */
import { writeFileSync } from 'node:fs';
import { MIN_RUNS, SETTLE_CAP_SECONDS, TICK_SECONDS, loadBuildFile, readCatalog, runCellsParallel } from './sim/run-cells.mjs';
import { enumerateOneSlotLoadouts, evaluateGate, extendLoadout, rankLoadouts, sampleCandidates } from './sim/loadout-search.mjs';
import {
  climbStep,
  createLoadoutBuilds,
  describeSearchDrone,
  estimateSeconds,
  loadoutName,
  parseSearchArgs,
  validateCatalog,
} from './sim/search-plan.mjs';
import { intervalText } from './sim/wilson.mjs';

/** Gate candidate cap (roadmap M2.9); one-slot and extension rounds sample down to it reproducibly. */
const CANDIDATE_CAP = 200;
/** Fixed sampling seed so a capped candidate set is identical on every rerun. */
const CANDIDATE_SAMPLING_SEED = 0;
/** Search rounds always play the first seeds; confirmation shifts past them. */
const SEARCH_SEED_OFFSET = 0;
/** Rows shown in the search ranking table. */
const TOP_LOADOUTS_SHOWN = 10;
/** Cell name for the baseline (a fresh save's routines). */
const DEFAULT_ROUTINES_NAME = 'default routines';

/**
 * Prints the planned fights and estimated wall time for a stage before paying for it.
 * WHY: each stage costs minutes; a typo'd build or tier should be visible before the wait.
 *
 * @param {string} stage Stage label.
 * @param {number} cellCount Loadouts in the stage.
 * @param {number} workers Requested parallel processes (capped by cellCount, as the splitter does).
 */
function printStagePlan(stage, cellCount, workers) {
  const fights = cellCount * MIN_RUNS;
  const activeWorkers = Math.min(workers, cellCount);
  const minutes = estimateSeconds(fights, 1, activeWorkers) / 60;
  process.stderr.write(
    `[sim:search] ${stage}: ${cellCount} loadouts x ${MIN_RUNS} runs = ${fights} fights ` +
      `(about ${minutes.toFixed(1)} min with ${activeWorkers} worker(s): 0.15 s per fight / workers + 10 s Angular start)\n`,
  );
}

/**
 * Plays one round (one Angular start) and returns its config and cells.
 * WHY one round per stage: Angular startup is the fixed cost; batching every loadout of a stage as
 * separate builds pays it once. Partial results would silently shrink the searched set, so a short
 * cell count throws.
 *
 * @param {{ builds: object[], overrides?: object, whatIf?: object }} buildFile Source file (what-if levers carry over).
 * @param {object[]} builds Builds to play this round.
 * @param {number} boardSlot Contract board slot.
 * @param {number} seedOffset Seed offset for the round.
 * @param {number} workers Parallel sim processes for this round.
 * @returns {Promise<{ protocol: object, cells: object[] }>}
 */
async function playRound(buildFile, builds, boardSlot, seedOffset, workers) {
  const protocol = {
    builds,
    overrides: buildFile.overrides,
    whatIf: buildFile.whatIf,
    seedOffset,
    boardSlots: [boardSlot],
    runs: MIN_RUNS,
    settleCapSeconds: SETTLE_CAP_SECONDS,
    tickSeconds: TICK_SECONDS,
  };
  const cells = await runCellsParallel(protocol, workers);
  if (cells.length !== builds.length) {
    throw new Error(`Expected ${builds.length} cells but the simulator returned ${cells.length}. Results would be partial.`);
  }
  return { protocol, cells };
}

/**
 * Win tally for a named cell.
 * WHY by name: runCellsParallel returns cells grouped per build, so position cannot identify a loadout.
 *
 * @param {object[]} cells Cells from one round.
 * @param {string} name Build name to find.
 * @returns {{ wins: number, trials: number }}
 */
function tallyCell(cells, name) {
  const cell = cells.find((candidate) => candidate.build === name);
  if (!cell) throw new Error(`Simulator returned no cell for "${name}".`);
  return { wins: cell.runs.filter((run) => run.win).length, trials: cell.runs.length };
}

/**
 * Plays a set of loadouts at the search offset and returns their tallies.
 *
 * @param {object} context Shared search context (build file, drone, board slot, rounds log).
 * @param {string} stage Stage label recorded in the rounds log.
 * @param {[string, string][][]} loadouts Loadouts to play.
 * @returns {Promise<{ name: string, loadout: [string, string][], wins: number, trials: number }[]>}
 */
async function searchStage(context, stage, loadouts) {
  printStagePlan(stage, loadouts.length, context.workers);
  const round = await playRound(context.buildFile, createLoadoutBuilds(context.droneSpec, loadouts), context.boardSlot, SEARCH_SEED_OFFSET, context.workers);
  context.rounds.push({ stage, ...round });
  return loadouts.map((loadout) => ({ name: loadoutName(loadout), loadout, ...tallyCell(round.cells, loadoutName(loadout)) }));
}

/**
 * Prints rows padded into aligned columns, as `npm run sim` does.
 *
 * @param {string[]} header Column titles.
 * @param {string[][]} rows Table rows.
 */
function printTable(header, rows) {
  const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => row[column].length)));
  const format = (row) => row.map((value, column) => value.padEnd(widths[column])).join('  ');
  console.log(format(header));
  console.log(widths.map((width) => '-'.repeat(width)).join('  '));
  rows.forEach((row) => console.log(format(row)));
}

/**
 * One-line gate verdict.
 * WHY spelled out: the line is quoted into docs and decision cards, so it names which half failed
 * and that it covers only the searched set.
 *
 * @param {ReturnType<typeof evaluateGate>} gate Gate result on confirmation seeds.
 * @param {number} searchedCount Loadouts evaluated.
 * @returns {string}
 */
function verdictLine(gate, searchedCount) {
  const scope = `(confirmation seeds; covers the ${searchedCount} searched loadouts only)`;
  if (gate.reason) return `Verdict: FAIL - ${gate.reason} ${scope}`;
  if (gate.pass) return `Verdict: PASS - default routines lose (<= 50%, upper <= 60%) and the answer wins (>= 80%, lower >= 70%) ${scope}`;
  const failures = [];
  if (!gate.defaultOk) failures.push('default routines win too often (need <= 50% and upper bound <= 60%)');
  if (!gate.answerOk) failures.push('no searched loadout wins enough (need >= 80% and lower bound >= 70%)');
  return `Verdict: FAIL - ${failures.join('; ')} ${scope}`;
}

/**
 * Runs the whole search: input checks, one-slot stage, hill-climb, confirmation, report.
 * WHY input checks first: a bad build, tier or catalog must fail before any fight is paid for.
 */
async function main() {
  const options = parseSearchArgs(process.argv.slice(2));
  const buildFile = loadBuildFile(options.builds);
  // Cheap checks first (build name, single drone) so a typo does not cost the ~9 s Angular start.
  const requestedBuild = buildFile.builds.find((candidate) => candidate.name === options.build);
  if (!requestedBuild) {
    throw new Error(`Unknown build "${options.build}". Builds in file: ${buildFile.builds.map((candidate) => candidate.name).join(', ')}`);
  }
  if (!Array.isArray(requestedBuild.drones) || requestedBuild.drones.length !== 1) {
    throw new Error(`Build "${options.build}" has ${requestedBuild.drones?.length ?? 0} drones; sim:search supports a single drone only.`);
  }
  if (options.maxSlots !== null && options.maxSlots < 1) throw new Error('--maxSlots must be a positive integer.');
  const catalog = await readCatalog();
  validateCatalog(catalog);
  const drone = describeSearchDrone(buildFile, options.build, catalog);
  if (options.maxSlots !== null && options.maxSlots > drone.processorSlots) {
    throw new Error(`--maxSlots ${options.maxSlots} exceeds the build's processor (${drone.processorSlots} slots).`);
  }
  const slotLimit = options.maxSlots ?? drone.processorSlots;
  const pairFilter = {
    triggers: catalog.triggers,
    actions: catalog.actions,
    sensorName: drone.sensorName,
    formId: drone.formId,
    hasLeader: drone.hasLeader,
  };
  const oneSlotLoadouts = enumerateOneSlotLoadouts({ ...pairFilter, cap: CANDIDATE_CAP, seed: CANDIDATE_SAMPLING_SEED }).map((pair) => [pair]);
  if (oneSlotLoadouts.length === 0) throw new Error(`Build "${options.build}" has no usable trigger/action pair; nothing to search.`);

  console.log(
    `Searching "${options.build}" at Tier ${options.tier}: sensor ${drone.sensorName}, form ${drone.formId}, ` +
      `${drone.hasLeader ? 'Leader' : 'no Leader'}, slot limit ${slotLimit} of ${drone.processorSlots}.`,
  );
  const context = { buildFile, droneSpec: drone.droneSpec, boardSlot: options.boardSlot, workers: options.workers, rounds: [] };
  const evaluated = await searchStage(context, 'search 1 slot', oneSlotLoadouts);
  let currentBest = rankLoadouts(evaluated)[0];
  while (currentBest.loadout.length < slotLimit) {
    const extensions = sampleCandidates(
      extendLoadout({ ...pairFilter, loadout: currentBest.loadout, slotLimit }),
      CANDIDATE_CAP,
      CANDIDATE_SAMPLING_SEED,
    );
    if (extensions.length === 0) break;
    const extensionResults = await searchStage(context, `search ${currentBest.loadout.length + 1} slots`, extensions);
    evaluated.push(...extensionResults);
    const step = climbStep(currentBest, extensionResults);
    if (!step.accepted) break;
    currentBest = step.best;
  }

  const ranked = rankLoadouts(evaluated);
  // The climb's accepted loadout, not ranked[0]: rejected extensions are noise (see climbStep).
  const answer = currentBest;
  printStagePlan('confirm', 2, options.workers);
  const confirmBuilds = [
    ...createLoadoutBuilds(drone.droneSpec, [answer.loadout]),
    { name: DEFAULT_ROUTINES_NAME, drones: [{ ...drone.droneSpec, gambits: 'default' }] },
  ];
  const confirmRound = await playRound(buildFile, confirmBuilds, options.boardSlot, options.confirmOffset, options.workers);
  context.rounds.push({ stage: 'confirm', ...confirmRound });
  const answerConfirmed = tallyCell(confirmRound.cells, answer.name);
  const defaultConfirmed = tallyCell(confirmRound.cells, DEFAULT_ROUTINES_NAME);
  const gate = evaluateGate({
    defaultWins: defaultConfirmed.wins,
    defaultTrials: defaultConfirmed.trials,
    answerWins: answerConfirmed.wins,
    answerTrials: answerConfirmed.trials,
  });

  console.log(`\nProtocol: fresh run (no run scaling), fights to settlement, ${MIN_RUNS} runs per cell, board enemy mix, Wilson 95%.`);
  if (buildFile.overrides) console.log(`What-if overrides: ${JSON.stringify(buildFile.overrides)}`);
  if (buildFile.whatIf) console.log(`What-if levers: ${JSON.stringify(buildFile.whatIf)}`);
  console.log(`\nSearch (seed offset ${SEARCH_SEED_OFFSET}): top ${Math.min(TOP_LOADOUTS_SHOWN, ranked.length)} of ${ranked.length} loadouts evaluated`);
  printTable(
    ['Rank', 'Loadout', 'Win [95%]'],
    ranked.slice(0, TOP_LOADOUTS_SHOWN).map((result, index) => [String(index + 1), result.name, intervalText(result.wins, result.trials)]),
  );
  console.log(`\nConfirmation (seed offset ${options.confirmOffset}, unseen by the search)`);
  printTable(
    ['Cell', 'Loadout', 'Win [95%]'],
    [
      ['answer', answer.name, intervalText(answerConfirmed.wins, answerConfirmed.trials)],
      ['default', DEFAULT_ROUTINES_NAME, intervalText(defaultConfirmed.wins, defaultConfirmed.trials)],
    ],
  );
  const verdict = verdictLine(gate, ranked.length);
  console.log(`\n${verdict}`);

  if (options.out) {
    const report = {
      build: options.build,
      tier: options.tier,
      sensorName: drone.sensorName,
      slotLimit,
      evaluated: ranked.map(({ name, loadout, wins, trials }) => ({ name, loadout, wins, trials })),
      answer: { name: answer.name, loadout: answer.loadout, search: { wins: answer.wins, trials: answer.trials }, confirm: answerConfirmed },
      defaultName: DEFAULT_ROUTINES_NAME,
      defaultConfirm: defaultConfirmed,
      gate,
      verdict,
      rounds: context.rounds,
    };
    writeFileSync(options.out, JSON.stringify(report, null, 1));
  }
}

try {
  await main();
} catch (error) {
  process.stderr.write(`[sim:search] ${error.message}\n`);
  process.exit(1);
}
