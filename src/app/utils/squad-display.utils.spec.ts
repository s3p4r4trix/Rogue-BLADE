import { describe, expect, it } from 'vitest';
import { SQUAD_ROLE_SHORT_LABEL } from './squad-display.utils';

describe('SQUAD_ROLE_SHORT_LABEL', () => {
  /**
   * WHY: Players read Solo / Leader / Follower, while the enum keeps the core_mechanics terms
   * (`MASTER` / `SLAVE`). Every chip, bay tab, and telemetry row reads from this one table, so a
   * regression here would put the old internal words back on every screen at once.
   */
  it('maps the internal enum to the player-facing role names', () => {
    expect(SQUAD_ROLE_SHORT_LABEL).toEqual({ SOLO: 'Solo', MASTER: 'Leader', SLAVE: 'Follower' });
  });

  /**
   * WHY: The label must fit a 375px five-column bay tab. Capping the length keeps a later
   * rename from silently overflowing the phone layout.
   */
  it('keeps every label at most 8 characters for the phone bay tabs', () => {
    for (const label of Object.values(SQUAD_ROLE_SHORT_LABEL)) {
      expect(label.length).toBeLessThanOrEqual(8);
    }
  });
});
