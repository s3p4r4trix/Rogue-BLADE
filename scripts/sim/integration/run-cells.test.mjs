import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCatalog } from '../run-cells.mjs';

/**
 * Integration test: starts the Angular sim spec in catalog-only mode, so it is kept out of
 * `npm run check` (which only globs scripts/sim/*.test.mjs) and run on demand.
 */
test('readCatalog returns triggers, actions, sensors and processors', { timeout: 120000 }, async () => {
  const catalog = await readCatalog();
  assert.ok(catalog.triggers.some((trigger) => trigger.id === 'trig_target_acquired'));
  assert.ok(catalog.actions.some((action) => action.id === 'act_shield_flare'));
  assert.deepEqual(catalog.processors.find((processor) => processor.id === 'proc-cortex'), { id: 'proc-cortex', slots: 3 });
  assert.deepEqual(catalog.sensors.find((sensor) => sensor.id === 'sens-em'), { id: 'sens-em', name: 'EM Scanner' });
});
