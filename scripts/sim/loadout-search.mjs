/**
 * Pure candidate enumeration for the Gambit loadout search driver.
 * No I/O: the CLI feeds in the catalog from `readCatalog()` so these stay unit-testable.
 */

import { wilsonInterval } from './wilson.mjs';

/** Action id that is only meaningful when the build fields a Leader (master target exists). */
const LEADER_ONLY_ACTION_ID = 'act_focus_master_target';

/**
 * Seeded PRNG (mulberry32). WHY: cap sampling must be reproducible per seed so reruns and
 * confirmation rounds compare the same candidate set; Math.random would not.
 * @param {number} seed Integer seed.
 * @returns {() => number} Generator of floats in [0, 1).
 */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lists every trigger/action pair the build can actually run, in catalog order.
 * WHY: gated entries the build cannot use would silently be no-ops and waste search cells.
 * A trigger with `requiredSensor` needs that exact sensor name; an action with
 * `requiredFormId` needs that chassis form; Focus Fire needs a Leader.
 * @param {object} options
 * @returns {[string, string][]} Usable pairs.
 */
function listUsablePairs({ triggers, actions, sensorName, formId, hasLeader }) {
  const usableTriggers = triggers.filter((trigger) => !trigger.requiredSensor || trigger.requiredSensor === sensorName);
  const usableActions = actions.filter((action) => {
    if (action.requiredFormId && action.requiredFormId !== formId) return false;
    if (action.id === LEADER_ONLY_ACTION_ID && !hasLeader) return false;
    return true;
  });
  const pairs = [];
  for (const trigger of usableTriggers) {
    for (const action of usableActions) pairs.push([trigger.id, action.id]);
  }
  return pairs;
}

/**
 * Enumerates one-slot loadout candidates, deterministically sampled down to `cap`.
 * WHY: bounds cells per round while keeping the sample reproducible (Fisher-Yates with
 * mulberry32 seeded by `seed`). Under-cap input is returned whole, in catalog order.
 * @param {object} options
 * @param {{id: string, requiredSensor?: string}[]} options.triggers Catalog triggers.
 * @param {{id: string, requiredFormId?: string}[]} options.actions Catalog actions.
 * @param {string} options.sensorName Sensor part name of the build.
 * @param {string} options.formId Chassis form id of the build (filters `requiredFormId`).
 * @param {boolean} options.hasLeader Whether the build has a Leader.
 * @param {number} options.cap Maximum candidates returned.
 * @param {number} options.seed Sampling seed.
 * @returns {[string, string][]} Candidate pairs.
 */
export function enumerateOneSlotLoadouts({ triggers, actions, sensorName, formId, hasLeader, cap, seed }) {
  return sampleCandidates(listUsablePairs({ triggers, actions, sensorName, formId, hasLeader }), cap, seed);
}

/**
 * Deterministically samples `items` down to `cap` (Fisher-Yates, mulberry32 seeded by `seed`).
 * WHY shared: one-slot and extension rounds must obey the same candidate cap reproducibly.
 * @template T
 * @param {T[]} items Candidates (shuffled in place when over the cap).
 * @param {number} cap Maximum candidates returned.
 * @param {number} seed Sampling seed.
 * @returns {T[]}
 */
export function sampleCandidates(items, cap, seed) {
  if (items.length <= cap) return items;
  const nextRandom = createSeededRandom(seed);
  for (let index = items.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(nextRandom() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items.slice(0, cap);
}

/**
 * Builds hill-climb neighbours: the loadout plus one usable pair appended.
 * WHY: priority order matters in Gambits, so extension only appends (never reorders) and stops at
 * the processor slot limit (2 Abacus, 3 Cortex, 5 Omni-Node). An extension must use a trigger not
 * already in the loadout: the Workshop UI disables a trigger used by another rule
 * (gambit-slot `usedTriggerIds`), so only such loadouts are player-programmable and only they
 * may certify the gate.
 * @param {object} options
 * @param {[string, string][]} options.loadout Current ordered loadout.
 * @param {{id: string, requiredSensor?: string}[]} options.triggers Catalog triggers.
 * @param {{id: string, requiredFormId?: string}[]} options.actions Catalog actions.
 * @param {string} options.sensorName Sensor part name of the build.
 * @param {string} options.formId Chassis form id of the build.
 * @param {boolean} options.hasLeader Whether the build has a Leader.
 * @param {number} options.slotLimit Processor slot count.
 * @returns {[string, string][][]} Extended loadouts; empty when full.
 */
export function extendLoadout({ loadout, triggers, actions, sensorName, formId, hasLeader, slotLimit }) {
  if (loadout.length >= slotLimit) return [];
  const usedTriggerIds = new Set(loadout.map(([triggerId]) => triggerId));
  return listUsablePairs({ triggers, actions, sensorName, formId, hasLeader })
    .filter(([triggerId]) => !usedTriggerIds.has(triggerId))
    .map((pair) => [...loadout, pair]);
}

/** Minimum fights per measured cell; below this the Wilson bounds are too wide to gate on. */
const MIN_GATE_TRIALS = 100;
/** Default (unprogrammed) loadout must win at most this fraction, and its upper bound at most the cap below. */
const DEFAULT_MAX_WIN_RATE = 0.5;
const DEFAULT_MAX_UPPER_BOUND = 0.6;
/** Answer loadout must win at least this fraction, and its lower bound at least the floor below. */
const ANSWER_MIN_WIN_RATE = 0.8;
const ANSWER_MIN_LOWER_BOUND = 0.7;

/**
 * Rank search results best-first with a fully deterministic order.
 * WHY: rates are compared as fractions so cells with different trial counts stay comparable; ties
 * fall to fewer slots (simpler loadout) then JSON order so reruns never reshuffle the winner.
 * Sorts a copy so callers keep their original array.
 *
 * @param {{ loadout: [string, string][], wins: number, trials: number }[]} results
 * @returns {{ loadout: [string, string][], wins: number, trials: number }[]}
 */
export function rankLoadouts(results) {
  return [...results].sort((left, right) => {
    const rateDifference = right.wins / right.trials - left.wins / left.trials;
    if (rateDifference !== 0) return rateDifference;
    const slotDifference = left.loadout.length - right.loadout.length;
    if (slotDifference !== 0) return slotDifference;
    const leftKey = JSON.stringify(left.loadout);
    const rightKey = JSON.stringify(right.loadout);
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
  });
}

/**
 * Evaluate the M2.9 win-rate gate: the default build must lose and the searched answer must win.
 * WHY bounds as well as point rates: a lucky 80/100 is not proof; the Wilson bound demands the
 * claim survives sampling noise. Under-sampled cells fail with a reason instead of passing loosely.
 *
 * @param {{ defaultWins: number, defaultTrials: number, answerWins: number, answerTrials: number }} counts
 * @returns {{ pass: boolean, defaultOk: boolean, answerOk: boolean, defaultInterval: { low: number, high: number }, answerInterval: { low: number, high: number }, reason?: string }}
 */
export function evaluateGate({ defaultWins, defaultTrials, answerWins, answerTrials }) {
  const defaultInterval = wilsonInterval(defaultWins, defaultTrials);
  const answerInterval = wilsonInterval(answerWins, answerTrials);
  if (defaultTrials < MIN_GATE_TRIALS || answerTrials < MIN_GATE_TRIALS) {
    return {
      pass: false,
      defaultOk: false,
      answerOk: false,
      defaultInterval,
      answerInterval,
      reason: `need at least ${MIN_GATE_TRIALS} trials per cell (default ${defaultTrials}, answer ${answerTrials})`,
    };
  }
  const defaultOk = defaultWins / defaultTrials <= DEFAULT_MAX_WIN_RATE && defaultInterval.high <= DEFAULT_MAX_UPPER_BOUND;
  const answerOk = answerWins / answerTrials >= ANSWER_MIN_WIN_RATE && answerInterval.low >= ANSWER_MIN_LOWER_BOUND;
  return { pass: defaultOk && answerOk, defaultOk, answerOk, defaultInterval, answerInterval };
}
