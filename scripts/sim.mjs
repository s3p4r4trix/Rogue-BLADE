#!/usr/bin/env node
/**
 * Headless battle simulator: the one protocol for balance numbers in Rogue:BLADE.
 *
 *   npm run sim                                  # reference builds, Tiers I-III, 100 runs per cell
 *   npm run sim -- --builds my-builds.json       # your own builds or squads
 *   npm run sim -- --tiers I,III --runs 200      # fewer tiers, more runs (never fewer than 100)
 *   npm run sim -- --out results.json            # also save raw per-fight outcomes
 *   npm run sim -- --seedOffset 1000             # fresh seeds (run index shifted) to confirm a tuned number
 *
 * The protocol is fixed so every balance claim in the docs is comparable:
 *   - Fresh run (successfulRuns = 0): no run scaling, which the Threat Bar change deletes.
 *   - Every fight runs to settlement (win, wipe, or Overdrive kill). A fight still open
 *     SETTLE_CAP_SECONDS past the contract length is reported as unsettled and counted as a loss.
 *   - At least MIN_RUNS runs per cell. A cell is one build at one board tier.
 *   - The enemy mix and contract length come from the mission generator
 *     (src/app/utils/contract-generation.utils.ts): run r fights resistance profile r mod 4.
 *   - Win and death rates print with Wilson 95% score intervals.
 *
 * Fights are seeded per run index (core_mechanics.md Section 8.18): rerunning the same config
 * and code prints identical numbers. Changing a combat random draw shifts every outcome.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { wilsonInterval } from './sim/wilson.mjs';

const MIN_RUNS = 100;
const SUCCESSFUL_RUNS = 0;
const SETTLE_CAP_SECONDS = 1800;
const TICK_SECONDS = 1 / 30;
const TIER_TO_BOARD_SLOT = { I: 0, II: 1, III: 2 };

function parseArgs(argv) {
  const options = { builds: 'scripts/sim/reference-builds.json', tiers: 'I,II,III', runs: MIN_RUNS, out: null, seedOffset: '0' };
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index].replace(/^--/, '');
    if (!(key in options)) throw new Error(`Unknown option --${key}`);
    const value = argv[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`--${key} needs a value.`);
    options[key] = value;
  }
  options.seedOffset = Number(options.seedOffset);
  if (!Number.isInteger(options.seedOffset) || options.seedOffset < 0) throw new Error('--seedOffset must be a non-negative integer.');
  options.runs = Number(options.runs);
  if (!Number.isInteger(options.runs) || options.runs < MIN_RUNS) {
    throw new Error(`--runs must be an integer of at least ${MIN_RUNS}; the protocol needs it for usable intervals.`);
  }
  if (options.runs % 4 !== 0) {
    throw new Error('--runs must be a multiple of 4 so every resistance profile gets the same number of fights.');
  }
  options.boardSlots = options.tiers.split(',').map((tier) => {
    const slot = TIER_TO_BOARD_SLOT[tier.trim()];
    if (slot === undefined) throw new Error(`Unknown tier "${tier}". The contract board offers I, II, and III.`);
    return slot;
  });
  return options;
}

function percent(value) {
  return `${Math.round(value * 100)}%`.padStart(4);
}

function intervalText(successes, trials) {
  const { low, high } = wilsonInterval(successes, trials);
  return `${percent(successes / trials)} [${percent(low)}-${percent(high)}]`;
}

function summarizeCell(cell) {
  const runs = cell.runs;
  const total = runs.length;
  const wins = runs.filter((run) => run.win).length;
  const anyDeath = runs.filter((run) => run.died.some(Boolean)).length;
  const unsettled = runs.filter((run) => !run.settled).length;
  const hullLost = runs.reduce((sum, run) => sum + run.hullLost.reduce((a, b) => a + b, 0) / run.hullLost.length, 0) / total;
  const seconds = runs.reduce((sum, run) => sum + run.seconds, 0) / total;
  const byEnemy = {};
  for (const run of runs) {
    byEnemy[run.enemy] ??= { wins: 0, total: 0 };
    byEnemy[run.enemy].total++;
    if (run.win) byEnemy[run.enemy].wins++;
  }
  const enemyText = Object.entries(byEnemy)
    .map(([enemy, tally]) => `${enemy.split('_')[0]} ${tally.wins}/${tally.total}`)
    .join(', ');
  return { total, wins, anyDeath, unsettled, hullLost, seconds, enemyText };
}

async function runSimulator(config) {
  return new Promise((resolve, reject) => {
    const child = spawn('npx', ['ng', 'run', 'rogue-blade:sim'], {
      env: { ...process.env, SIM_CONFIG: JSON.stringify(config) },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    const cells = [];
    let buffer = '';
    let testsFailed = false;
    child.stdout.on('data', (chunk) => {
      buffer += chunk.toString();
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        const marker = line.indexOf('SIMCELL');
        if (marker >= 0) {
          const cell = JSON.parse(line.slice(marker + 'SIMCELL'.length));
          cells.push(cell);
          process.stderr.write(`[sim] finished ${cell.build} at ${cell.tier} (${cells.length} cells)\n`);
        } else if (/Tests\s.*failed|Error:/.test(line)) {
          testsFailed = true;
          process.stderr.write(line + '\n');
        }
      }
    });
    child.on('close', (code) => {
      if (code !== 0 || testsFailed) reject(new Error(`Simulator exited with code ${code}. See the output above.`));
      else resolve(cells);
    });
  });
}

const options = parseArgs(process.argv.slice(2));
const buildFile = JSON.parse(readFileSync(options.builds, 'utf8'));
const unknownKeys = Object.keys(buildFile).filter((key) => key !== 'builds' && key !== 'overrides' && key !== 'whatIf' && key !== '_comment');
if (unknownKeys.length > 0) throw new Error(`Unknown key(s) in ${options.builds}: ${unknownKeys.join(', ')}. Allowed: builds, overrides, whatIf.`);
if (!Array.isArray(buildFile.builds) || buildFile.builds.length === 0) throw new Error(`${options.builds} has no builds.`);
const config = {
  builds: buildFile.builds,
  overrides: buildFile.overrides,
  whatIf: buildFile.whatIf,
  seedOffset: options.seedOffset,
  boardSlots: options.boardSlots,
  runs: options.runs,
  successfulRuns: SUCCESSFUL_RUNS,
  settleCapSeconds: SETTLE_CAP_SECONDS,
  tickSeconds: TICK_SECONDS
};
process.stderr.write(
  `[sim] ${config.builds.length} builds x ${config.boardSlots.length} tiers x ${config.runs} runs ` +
    `(about ${Math.ceil((config.builds.length * config.boardSlots.length * config.runs * 0.2) / 60)} min)\n`
);

const cells = await runSimulator(config);
const expectedCells = config.builds.length * config.boardSlots.length;
if (cells.length !== expectedCells) {
  throw new Error(`Expected ${expectedCells} cells (builds x tiers) but the simulator returned ${cells.length}. Results would be partial.`);
}
if (options.out) writeFileSync(options.out, JSON.stringify({ protocol: config, cells }, null, 1));

console.log(`\nProtocol: fresh run (successfulRuns = ${SUCCESSFUL_RUNS}), fights to settlement, ${config.runs} runs per cell, board enemy mix, Wilson 95%.`);
if (config.overrides) console.log(`What-if overrides: ${JSON.stringify(config.overrides)}`);
if (config.whatIf) console.log(`What-if levers: ${JSON.stringify(config.whatIf)}`);
console.log('');
const header = ['Build', 'Tier', 'Win [95%]', 'Any death [95%]', 'Hull lost', 'Avg s', 'Wins by enemy'];
const rows = cells.map((cell) => {
  const summary = summarizeCell(cell);
  return [
    cell.build,
    cell.tier.split(' ')[1],
    intervalText(summary.wins, summary.total),
    intervalText(summary.anyDeath, summary.total),
    percent(summary.hullLost),
    String(Math.round(summary.seconds)),
    summary.enemyText + (summary.unsettled ? `  (${summary.unsettled} unsettled)` : '')
  ];
});
const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => row[column].length)));
const format = (row) => row.map((value, column) => value.padEnd(widths[column])).join('  ');
console.log(format(header));
console.log(widths.map((width) => '-'.repeat(width)).join('  '));
rows.forEach((row) => console.log(format(row)));
