import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Integration test: runs `scripts/sim-search.mjs` end to end against the real sim spec, so it is kept
 * out of `npm run check` (which only globs scripts/sim/*.test.mjs) and run on demand.
 * WHY `--maxSlots 1`: the one-slot stage plus confirmation proves the whole pipeline (catalog, search
 * seeds, confirmation seeds, verdict) in about 8 minutes instead of a 90-minute full climb.
 */
test('sim:search prints a verdict and keeps search and confirmation seeds apart', { timeout: 30 * 60 * 1000 }, async () => {
  const outPath = join(mkdtempSync(join(tmpdir(), 'sim-search-')), 'search.json');
  const args = [
    'scripts/sim-search.mjs',
    '--build', 'Tier II reference',
    '--builds', 'scripts/sim/reference-builds.json',
    '--tier', 'II',
    '--maxSlots', '1',
    '--out', outPath,
  ];
  const { code, stdout } = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    let collected = '';
    child.on('error', reject);
    child.stdout.on('data', (chunk) => {
      collected += chunk.toString();
      process.stdout.write(chunk);
    });
    child.on('close', (exitCode) => resolve({ code: exitCode, stdout: collected }));
  });
  assert.equal(code, 0);
  assert.ok(stdout.split('\n').some((line) => line.startsWith('Verdict:')), 'output has a Verdict: line');

  const report = JSON.parse(readFileSync(outPath, 'utf8'));
  const searchRounds = report.rounds.filter((round) => round.stage !== 'confirm');
  const confirmRounds = report.rounds.filter((round) => round.stage === 'confirm');
  assert.ok(searchRounds.length >= 1);
  assert.equal(confirmRounds.length, 1);
  for (const round of searchRounds) assert.equal(round.protocol.seedOffset, 0);
  assert.ok(confirmRounds[0].protocol.seedOffset >= 1000);

  const searchedNames = new Set(searchRounds.flatMap((round) => round.cells.map((cell) => cell.build)));
  assert.ok(report.evaluated.length > 0);
  for (const evaluated of report.evaluated) assert.ok(searchedNames.has(evaluated.name), `${evaluated.name} ran at offset 0`);
  for (const round of report.rounds) for (const cell of round.cells) assert.equal(cell.runs.length, 100);

  const confirmedNames = confirmRounds[0].cells.map((cell) => cell.build).sort();
  assert.deepEqual(confirmedNames, [report.answer.name, report.defaultName].sort());
});
