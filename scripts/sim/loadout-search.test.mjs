import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enumerateOneSlotLoadouts, extendLoadout } from './loadout-search.mjs';

const triggers = [
  { id: 'trg_always' },
  { id: 'trg_em', requiredSensor: 'EM Scanner' },
  { id: 'trg_radar', requiredSensor: 'Radar Array' },
];
const actions = [
  { id: 'act_attack' },
  { id: 'act_piercing_dash', requiredFormId: 'form-dagger' },
  { id: 'act_focus_master_target' },
];
const base = { triggers, actions, sensorName: 'Proximity Array', formId: 'form-orb', hasLeader: false, cap: 200, seed: 1 };
const idsOf = (pairs) => pairs.map(([trigger, action]) => `${trigger}|${action}`);

describe('enumerateOneSlotLoadouts', () => {
  it('keeps ungated triggers for a sensor that gates nothing', () => {
    const pairs = enumerateOneSlotLoadouts(base);
    assert.deepEqual(idsOf(pairs), ['trg_always|act_attack']);
  });
  it('only offers sensor-gated triggers matching the sensor name exactly', () => {
    const pairs = enumerateOneSlotLoadouts({ ...base, sensorName: 'EM Scanner' });
    assert.ok(pairs.some(([trigger]) => trigger === 'trg_em'));
    assert.ok(!pairs.some(([trigger]) => trigger === 'trg_radar'));
  });
  it('offers act_piercing_dash only for form-dagger', () => {
    assert.ok(!enumerateOneSlotLoadouts(base).some(([, action]) => action === 'act_piercing_dash'));
    assert.ok(enumerateOneSlotLoadouts({ ...base, formId: 'form-dagger' }).some(([, action]) => action === 'act_piercing_dash'));
  });
  it('offers act_focus_master_target only with a leader', () => {
    assert.ok(!enumerateOneSlotLoadouts(base).some(([, action]) => action === 'act_focus_master_target'));
    assert.ok(enumerateOneSlotLoadouts({ ...base, hasLeader: true }).some(([, action]) => action === 'act_focus_master_target'));
  });
  it('samples exactly cap pairs, reproducibly per seed', () => {
    const wide = { ...base, sensorName: 'EM Scanner', formId: 'form-dagger', hasLeader: true, cap: 3 };
    const first = enumerateOneSlotLoadouts({ ...wide, seed: 7 });
    assert.equal(first.length, 3);
    assert.deepEqual(enumerateOneSlotLoadouts({ ...wide, seed: 7 }), first);
    const differs = [8, 9, 10, 11].some((seed) => JSON.stringify(enumerateOneSlotLoadouts({ ...wide, seed })) !== JSON.stringify(first));
    assert.ok(differs);
    assert.equal(new Set(idsOf(first)).size, 3);
  });
  it('returns all pairs when under cap', () => {
    const pairs = enumerateOneSlotLoadouts({ ...base, sensorName: 'EM Scanner', formId: 'form-dagger', hasLeader: true });
    assert.equal(pairs.length, 2 * 3);
  });
});

describe('extendLoadout', () => {
  const extendBase = { ...base, slotLimit: 3 };
  it('returns [] when the loadout is full', () => {
    assert.deepEqual(extendLoadout({ ...extendBase, loadout: [['trg_always', 'act_attack'], ['trg_always', 'act_attack']], slotLimit: 2 }), []);
  });
  it('never repeats a pair already present and keeps the prefix', () => {
    const loadout = [['trg_always', 'act_attack']];
    const extended = extendLoadout({ ...extendBase, sensorName: 'EM Scanner', loadout });
    assert.ok(extended.length > 0);
    for (const candidate of extended) {
      assert.equal(candidate.length, 2);
      assert.deepEqual(candidate[0], loadout[0]);
      assert.notDeepEqual(candidate[1], loadout[0]);
    }
  });
  it('filters unusable actions', () => {
    const extended = extendLoadout({ ...extendBase, loadout: [['trg_always', 'act_attack']] });
    assert.deepEqual(extended, []);
  });
});
