import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mergeCellsInBuildOrder, runChunksInParallel, splitBuildsForWorkers } from './run-cells.mjs';

const makeBuilds = (count) => Array.from({ length: count }, (_, index) => ({ name: `b${index}` }));

describe('splitBuildsForWorkers', () => {
  it('splits 8 builds over 4 workers into 4 chunks of 2', () => {
    assert.deepEqual(splitBuildsForWorkers(makeBuilds(8), 4).map((chunk) => chunk.length), [2, 2, 2, 2]);
  });
  it('spreads a remainder so sizes differ by at most one', () => {
    assert.deepEqual(splitBuildsForWorkers(makeBuilds(10), 4).map((chunk) => chunk.length), [3, 3, 2, 2]);
  });
  it('never makes an empty chunk when builds < workers', () => {
    const chunks = splitBuildsForWorkers(makeBuilds(2), 4);
    assert.equal(chunks.length, 2);
    assert.ok(chunks.every((chunk) => chunk.length > 0));
  });
  it('keeps every build exactly once, in order', () => {
    const builds = makeBuilds(7);
    assert.deepEqual(splitBuildsForWorkers(builds, 3).flat(), builds);
  });
  it('returns one chunk for one worker and none for no builds', () => {
    assert.equal(splitBuildsForWorkers(makeBuilds(5), 1).length, 1);
    assert.deepEqual(splitBuildsForWorkers([], 4), []);
  });
  it('rejects a non-positive or non-integer worker count', () => {
    assert.throws(() => splitBuildsForWorkers(makeBuilds(3), 0), /workerCount/);
    assert.throws(() => splitBuildsForWorkers(makeBuilds(3), 1.5), /workerCount/);
  });
});

describe('mergeCellsInBuildOrder', () => {
  it('restores original build order and keeps tier order within a build', () => {
    const builds = makeBuilds(3);
    const cells = [
      { build: 'b2', tier: 'I' },
      { build: 'b0', tier: 'I' },
      { build: 'b0', tier: 'II' },
      { build: 'b1', tier: 'I' },
    ];
    assert.deepEqual(
      mergeCellsInBuildOrder(builds, cells).map((cell) => `${cell.build}/${cell.tier}`),
      ['b0/I', 'b0/II', 'b1/I', 'b2/I'],
    );
  });
  it('throws on a cell whose build is unknown', () => {
    assert.throws(() => mergeCellsInBuildOrder(makeBuilds(1), [{ build: 'zzz' }]), /zzz/);
  });
});

describe('runChunksInParallel', () => {
  const baseConfig = { runs: 1 };
  it('runs chunks concurrently and returns cells in original build order', async () => {
    const builds = makeBuilds(4);
    let running = 0;
    let peak = 0;
    const runner = async (config) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 10));
      running -= 1;
      return config.builds.map((build) => ({ build: build.name })).reverse();
    };
    const cells = await runChunksInParallel(baseConfig, builds, 2, runner);
    assert.equal(peak, 2);
    assert.deepEqual(cells.map((cell) => cell.build), ['b0', 'b1', 'b2', 'b3']);
  });
  it('rejects the whole round with a clear message when one worker fails', async () => {
    const runner = async (config) => {
      if (config.builds.some((build) => build.name === 'b3')) throw new Error('boom');
      return config.builds.map((build) => ({ build: build.name }));
    };
    await assert.rejects(runChunksInParallel(baseConfig, makeBuilds(4), 2, runner), /worker 2 of 2 failed.*boom/i);
  });
});
