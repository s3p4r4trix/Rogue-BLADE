import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { describe, it } from 'node:test';
import {
  STARTER_FORM_ID,
  climbStep,
  assertCompleteCells,
  createLoadoutBuilds,
  describeSearchDrone,
  estimateSeconds,
  extensionBeatsCurrent,
  loadoutName,
  parseSearchArgs,
  validateCatalog,
} from './search-plan.mjs';

const catalog = {
  triggers: [{ id: 'trig_target_acquired' }, { id: 'trig_enemy_shielded', requiredSensor: 'EM Scanner' }],
  actions: [{ id: 'act_hit_and_run' }, { id: 'act_piercing_dash', requiredFormId: 'form-dagger' }],
  sensors: [
    { id: 'sens-proximity', name: 'Proximity Array' },
    { id: 'sens-em', name: 'EM Scanner' },
  ],
  processors: [
    { id: 'proc-abacus', slots: 2 },
    { id: 'proc-cortex', slots: 3 },
  ],
};
const requiredArgs = ['--build', 'Tier II reference', '--builds', 'b.json', '--tier', 'II'];

describe('parseSearchArgs hardening', () => {
  it('rejects inherited Object properties as tier names', () => {
    for (const tier of ['constructor', '__proto__', 'toString']) {
      assert.throws(() => parseSearchArgs(['--build', 'x', '--builds', 'b.json', '--tier', tier]), /tier/i);
    }
  });
  it('rejects inherited Object properties as option names', () => {
    assert.throws(() => parseSearchArgs([...requiredArgs, '--constructor', 'x']), /Unknown option/);
    assert.throws(() => parseSearchArgs([...requiredArgs, '--__proto__', 'x']), /Unknown option/);
  });
  it('rejects confirmation offsets too large for distinct seeds', () => {
    assert.throws(() => parseSearchArgs([...requiredArgs, '--confirmOffset', '1e300']), /too large for distinct seeds/);
    assert.throws(() => parseSearchArgs([...requiredArgs, '--confirmOffset', '9007199254740993']), /too large for distinct seeds/);
  });
});

describe('assertCompleteCells', () => {
  const makeCell = (runCount) => ({ build: 'b', runs: Array.from({ length: runCount }, () => ({ win: true })) });
  it('passes when every cell has exactly the expected runs', () => {
    assert.doesNotThrow(() => assertCompleteCells([makeCell(100), makeCell(100)], 2, 100));
  });
  it('throws when a cell has fewer runs', () => {
    assert.throws(() => assertCompleteCells([makeCell(3)], 1, 100), /partial/);
  });
  it('throws when the cell count is wrong', () => {
    assert.throws(() => assertCompleteCells([makeCell(100)], 2, 100), /partial/);
  });
});

describe('parseSearchArgs', () => {
  it('applies defaults and maps the tier to its board slot', () => {
    const options = parseSearchArgs(requiredArgs);
    assert.equal(options.build, 'Tier II reference');
    assert.equal(options.boardSlot, 1);
    assert.equal(options.confirmOffset, 1000);
    assert.equal(options.maxSlots, null);
    assert.equal(options.out, null);
  });
  it('reads --maxSlots, --confirmOffset and --out', () => {
    const options = parseSearchArgs([...requiredArgs, '--maxSlots', '1', '--confirmOffset', '2000', '--out', 'r.json']);
    assert.equal(options.maxSlots, 1);
    assert.equal(options.confirmOffset, 2000);
    assert.equal(options.out, 'r.json');
  });
  it('rejects a confirmation offset inside the search seeds', () => {
    assert.throws(() => parseSearchArgs([...requiredArgs, '--confirmOffset', '999']), /confirmOffset/);
  });
  it('rejects an unknown tier, unknown option, missing value and missing build', () => {
    assert.throws(() => parseSearchArgs(['--build', 'x', '--builds', 'b.json', '--tier', 'IV']), /tier/i);
    assert.throws(() => parseSearchArgs([...requiredArgs, '--runs', '200']), /Unknown option --runs/);
    assert.throws(() => parseSearchArgs([...requiredArgs, '--out']), /--out needs a value/);
    assert.throws(() => parseSearchArgs(['--builds', 'b.json', '--tier', 'II']), /--build/);
  });
  it('rejects a non-positive --maxSlots', () => {
    assert.throws(() => parseSearchArgs([...requiredArgs, '--maxSlots', '0']), /maxSlots/);
    assert.throws(() => parseSearchArgs([...requiredArgs, '--maxSlots', '1.5']), /maxSlots/);
  });
});

describe('validateCatalog', () => {
  it('accepts a complete catalog', () => {
    assert.doesNotThrow(() => validateCatalog(catalog));
  });
  it('rejects a missing or empty list', () => {
    assert.throws(() => validateCatalog({ ...catalog, actions: [] }), /actions/);
    assert.throws(() => validateCatalog({ ...catalog, sensors: undefined }), /sensors/);
    assert.throws(() => validateCatalog(null), /catalog/i);
  });
});

describe('describeSearchDrone', () => {
  const buildFile = {
    builds: [
      { name: 'Starter', drones: [{}] },
      { name: 'EM', drones: [{ parts: { sensor: 'sens-em', processor: 'proc-cortex', formDesign: 'form-dagger' }, role: 'MASTER' }] },
      { name: 'Squad', drones: [{}, {}] },
      { name: 'Ghost sensor', drones: [{ parts: { sensor: 'sens-ghost' } }] },
      { name: 'Ghost processor', drones: [{ parts: { processor: 'proc-ghost' } }] },
    ],
  };
  it('uses the starter sensor and processor (catalog index 0) when the build leaves them out', () => {
    const drone = describeSearchDrone(buildFile, 'Starter', catalog);
    assert.equal(drone.sensorName, 'Proximity Array');
    assert.equal(drone.processorSlots, 2);
    assert.equal(drone.hasLeader, false);
    assert.notEqual(drone.formId, 'form-dagger');
  });
  it('reads sensor name, slot count and form from the build', () => {
    const drone = describeSearchDrone(buildFile, 'EM', catalog);
    assert.deepEqual(
      { sensorName: drone.sensorName, processorSlots: drone.processorSlots, formId: drone.formId, hasLeader: drone.hasLeader },
      { sensorName: 'EM Scanner', processorSlots: 3, formId: 'form-dagger', hasLeader: false },
    );
  });
  it('never reports a Leader for a lone drone, even with the MASTER role', () => {
    const lone = { builds: [{ name: 'Lone master', drones: [{ role: 'MASTER' }] }] };
    assert.equal(describeSearchDrone(lone, 'Lone master', catalog).hasLeader, false);
  });
  it('fails loudly on an unknown build, a squad, or parts missing from the catalog', () => {
    assert.throws(() => describeSearchDrone(buildFile, 'Nope', catalog), /Unknown build "Nope"/);
    assert.throws(() => describeSearchDrone(buildFile, 'Squad', catalog), /single drone/);
    assert.throws(() => describeSearchDrone(buildFile, 'Ghost sensor', catalog), /sens-ghost/);
    assert.throws(() => describeSearchDrone(buildFile, 'Ghost processor', catalog), /proc-ghost/);
  });
});

describe('createLoadoutBuilds', () => {
  const droneSpec = { parts: { sensor: 'sens-em' }, gambits: 'default' };
  it('writes one single-drone build per loadout, named by its pairs, keeping parts', () => {
    const loadout = [['trig_a', 'act_b'], ['trig_c', 'act_d']];
    const [build] = createLoadoutBuilds(droneSpec, [loadout]);
    assert.equal(build.name, loadoutName(loadout));
    assert.deepEqual(build.drones, [{ parts: { sensor: 'sens-em' }, gambits: loadout }]);
  });
  it('does not mutate the source drone spec', () => {
    createLoadoutBuilds(droneSpec, [[['trig_a', 'act_b']]]);
    assert.equal(droneSpec.gambits, 'default');
  });
  it('gives distinct loadouts distinct names', () => {
    assert.notEqual(loadoutName([['a', 'b'], ['c', 'd']]), loadoutName([['c', 'd'], ['a', 'b']]));
  });
});

describe('extensionBeatsCurrent', () => {
  it('continues only when the intervals do not overlap', () => {
    assert.equal(extensionBeatsCurrent({ wins: 40, trials: 100 }, { wins: 80, trials: 100 }), true);
    assert.equal(extensionBeatsCurrent({ wins: 40, trials: 100 }, { wins: 50, trials: 100 }), false);
  });
  it('never continues on equal or worse extensions, including the 0 and 100 edges', () => {
    assert.equal(extensionBeatsCurrent({ wins: 100, trials: 100 }, { wins: 100, trials: 100 }), false);
    assert.equal(extensionBeatsCurrent({ wins: 0, trials: 100 }, { wins: 0, trials: 100 }), false);
    assert.equal(extensionBeatsCurrent({ wins: 0, trials: 100 }, { wins: 100, trials: 100 }), true);
  });
});

describe('climbStep', () => {
  const oneSlot = { name: 'one', loadout: [['t1', 'a1']], wins: 95, trials: 100 };
  const extensionA = { name: 'ext-a', loadout: [['t1', 'a1'], ['t2', 'a2']], wins: 97, trials: 100 };
  const extensionB = { name: 'ext-b', loadout: [['t1', 'a1'], ['t3', 'a3']], wins: 90, trials: 100 };
  it('keeps the current loadout when the best extension only overlaps it', () => {
    const step = climbStep(oneSlot, [extensionB, extensionA]);
    assert.equal(step.accepted, false);
    assert.equal(step.best, oneSlot);
  });
  it('accepts the best extension when its Wilson low exceeds the current high', () => {
    const weak = { name: 'weak', loadout: [['t1', 'a1']], wins: 40, trials: 100 };
    const strong = { name: 'strong', loadout: [['t1', 'a1'], ['t2', 'a2']], wins: 80, trials: 100 };
    const step = climbStep(weak, [strong, extensionB]);
    assert.equal(step.accepted, true);
    assert.equal(step.best, extensionB);
  });
});

describe('STARTER_FORM_ID', () => {
  it('matches the starter form (formDesigns[0] in src/app/data/hardware-inventory.data.ts)', () => {
    assert.equal(STARTER_FORM_ID, 'form-shuriken');
    const source = readFileSync(new URL('../../src/app/data/hardware-inventory.data.ts', import.meta.url), 'utf8');
    const firstFormId = /formDesigns:\s*\[\s*\{\s*id:\s*'([^']+)'/.exec(source)?.[1];
    assert.equal(firstFormId, STARTER_FORM_ID);
  });
});

describe('parseSearchArgs --workers', () => {
  it('defaults to min(4, availableParallelism)', () => {
    assert.equal(parseSearchArgs(requiredArgs).workers, Math.min(4, availableParallelism()));
  });
  it('accepts an explicit integer', () => {
    assert.equal(parseSearchArgs([...requiredArgs, '--workers', '3']).workers, 3);
  });
  it('rejects 0, negatives and non-integers', () => {
    for (const bad of ['0', '-1', '2.5', 'x']) assert.throws(() => parseSearchArgs([...requiredArgs, '--workers', bad]), /--workers/);
  });
});

describe('estimateSeconds', () => {
  it('divides fight time by workers but not the Angular start', () => {
    assert.equal(estimateSeconds(3000, 1, 4), 122.5);
  });
  it('charges 0.15 s per fight plus 10 s per Angular start', () => {
    assert.equal(estimateSeconds(3000, 1), 460);
  });
});
