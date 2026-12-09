import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilsonInterval } from './wilson.mjs';

/** WHY: balance claims quote these bounds, so the textbook values must hold, including at 0% and 100%. */
test('matches textbook Wilson 95% bounds', () => {
  const half = wilsonInterval(50, 100);
  assert.ok(Math.abs(half.low - 0.4038) < 1e-4 && Math.abs(half.high - 0.5962) < 1e-4);
  const none = wilsonInterval(0, 100);
  assert.ok(none.low < 1e-12 && Math.abs(none.high - 0.037) < 1e-3);
  const all = wilsonInterval(100, 100);
  assert.ok(Math.abs(all.low - 0.963) < 1e-3 && all.high === 1);
});
