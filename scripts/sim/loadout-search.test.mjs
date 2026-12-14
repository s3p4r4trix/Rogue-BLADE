import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { enumerateOneSlotLoadouts, evaluateGate, extendLoadout, rankLoadouts } from './loadout-search.mjs';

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
  it('never repeats a trigger already in the loadout and keeps the prefix', () => {
    const loadout = [['trg_always', 'act_attack']];
    const extended = extendLoadout({ ...extendBase, sensorName: 'EM Scanner', loadout });
    assert.ok(extended.length > 0);
    for (const candidate of extended) {
      assert.equal(candidate.length, 2);
      assert.deepEqual(candidate[0], loadout[0]);
      assert.notEqual(candidate[1][0], loadout[0][0]);
    }
  });
  it('offers no extension when every usable trigger is already used', () => {
    assert.deepEqual(extendLoadout({ ...extendBase, sensorName: 'EM Scanner', loadout: [['trg_always', 'act_attack'], ['trg_em', 'act_attack']] }), []);
  });
  it('returns no extension that repeats a loadout trigger, even with a different action', () => {
    const richActions = [...actions, { id: 'act_flee' }];
    const loadout = [['trg_always', 'act_attack']];
    const extended = extendLoadout({ ...extendBase, actions: richActions, sensorName: 'EM Scanner', loadout });
    assert.ok(extended.length > 0);
    for (const candidate of extended) {
      const usedTriggers = candidate.map(([triggerId]) => triggerId);
      assert.equal(new Set(usedTriggers).size, usedTriggers.length);
    }
  });
  it('filters unusable actions', () => {
    const extended = extendLoadout({ ...extendBase, loadout: [['trg_always', 'act_attack']] });
    assert.deepEqual(extended, []);
  });
});

describe('rankLoadouts', () => {
  const one = [['trg_a', 'act_a']];
  const two = [['trg_a', 'act_a'], ['trg_b', 'act_b']];
  it('orders by rate descending', () => {
    const ranked = rankLoadouts([{ loadout: one, wins: 40, trials: 100 }, { loadout: two, wins: 60, trials: 100 }]);
    assert.deepEqual(ranked.map((entry) => entry.wins), [60, 40]);
  });
  it('compares fractions, not raw wins, across trial counts', () => {
    const ranked = rankLoadouts([{ loadout: one, wins: 60, trials: 200 }, { loadout: two, wins: 40, trials: 100 }]);
    assert.equal(ranked[0].loadout, two);
  });
  it('breaks rate ties with fewer slots first', () => {
    const ranked = rankLoadouts([{ loadout: two, wins: 50, trials: 100 }, { loadout: one, wins: 50, trials: 100 }]);
    assert.equal(ranked[0].loadout, one);
  });
  it('breaks remaining ties by JSON.stringify order', () => {
    const alpha = [['trg_a', 'act_a']];
    const beta = [['trg_b', 'act_b']];
    const ranked = rankLoadouts([{ loadout: beta, wins: 50, trials: 100 }, { loadout: alpha, wins: 50, trials: 100 }]);
    assert.equal(ranked[0].loadout, alpha);
  });
  it('does not mutate its input', () => {
    const input = [{ loadout: one, wins: 10, trials: 100 }, { loadout: two, wins: 90, trials: 100 }];
    const snapshot = [...input];
    const ranked = rankLoadouts(input);
    assert.notEqual(ranked, input);
    assert.deepEqual(input, snapshot);
  });
});

describe('evaluateGate', () => {
  const gate = (defaultWins, answerWins, trials = 100) =>
    evaluateGate({ defaultWins, defaultTrials: trials, answerWins, answerTrials: trials });
  // Computed Wilson(100): 50 -> [0.404, 0.596]; 55 -> [0.452, 0.644]; 80 -> [0.711, 0.867]; 85 -> [0.767, 0.907]; 75 -> low ~0.657.
  it('passes default 50/100 with answer 85/100', () => {
    const verdict = gate(50, 85);
    assert.equal(verdict.defaultOk, true);
    assert.equal(verdict.answerOk, true);
    assert.equal(verdict.pass, true);
    assert.ok(verdict.defaultInterval.high <= 0.6);
    assert.ok(verdict.answerInterval.low >= 0.7);
  });
  it('fails default 55/100: upper bound exceeds 0.60', () => {
    const verdict = gate(55, 85);
    assert.equal(verdict.defaultOk, false);
    assert.equal(verdict.pass, false);
  });
  it('passes answer 80/100: computed lower bound 0.711 clears 0.70 (the brief expected a failure; computation says pass)', () => {
    const verdict = gate(50, 80);
    assert.equal(verdict.answerOk, true);
  });
  it('fails answer 75/100: lower bound below 0.70', () => {
    const verdict = gate(50, 75);
    assert.equal(verdict.answerOk, false);
    assert.equal(verdict.pass, false);
  });
  it('fails answer on the wins >= 80% rule even if the bound held', () => {
    assert.equal(gate(50, 79).answerOk, false);
  });
  it('does not throw at 0/100 and 100/100', () => {
    const verdict = gate(0, 100);
    assert.equal(verdict.defaultOk, true);
    assert.equal(verdict.answerOk, true);
    assert.equal(verdict.pass, true);
    assert.equal(gate(100, 0).pass, false);
  });
  it('fails with a reason when trials < 100', () => {
    const verdict = gate(10, 90, 99);
    assert.equal(verdict.pass, false);
    assert.equal(typeof verdict.reason, 'string');
    assert.ok(verdict.reason.length > 0);
  });
  it('omits reason when enough trials', () => {
    assert.equal(gate(50, 85).reason, undefined);
  });
});
