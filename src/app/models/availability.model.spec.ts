import { describe, expect, it } from 'vitest';
import {
  AVAILABILITY_PRESENTATION,
  AvailabilityState,
  resolveResearchAvailability,
  STATUS_TONE_BADGE_CLASSES,
} from './availability.model';

describe('resolveResearchAvailability', () => {
  /**
   * WHY: Players read the badge to decide what to do next. A project with every condition
   * satisfied must show as Available, otherwise the Decode button looks dead for no reason.
   */
  it('returns available when prerequisites are met and the player can afford it', () => {
    expect(
      resolveResearchAvailability({ isCompleted: false, isStarted: false, prerequisitesMet: true, canAfford: true }),
    ).toBe('available');
  });

  /**
   * WHY: Locked must outrank unaffordable. Telling a player "need resources" for a project whose
   * prerequisite is missing sends them grinding for resources that still will not unlock it.
   */
  it('returns locked, not unaffordable, when prerequisites are missing and resources are short', () => {
    expect(
      resolveResearchAvailability({ isCompleted: false, isStarted: false, prerequisitesMet: false, canAfford: false }),
    ).toBe('locked');
  });

  /**
   * WHY: The original bug report: a card with red (unaffordable) costs still showed a live-looking
   * Decode button. Short resources with prerequisites met must resolve to the non-actionable
   * unaffordable state.
   */
  it('returns unaffordable when prerequisites are met but resources are short', () => {
    const state = resolveResearchAvailability({
      isCompleted: false,
      isStarted: false,
      prerequisitesMet: true,
      canAfford: false,
    });
    expect(state).toBe('unaffordable');
    expect(AVAILABILITY_PRESENTATION[state].actionable).toBe(false);
  });

  /**
   * WHY: A project being decoded has already been paid for. Showing "need resources" because the
   * player spent below its cost would be wrong, so in-progress must outrank affordability.
   */
  it('returns in-progress for a started project even when the player can no longer afford it', () => {
    expect(
      resolveResearchAvailability({ isCompleted: false, isStarted: true, prerequisitesMet: true, canAfford: false }),
    ).toBe('in-progress');
  });

  /**
   * WHY: Save resets or migrations can leave a completed project whose prerequisite flags are
   * inconsistent. Completion is permanent progress and must always win.
   */
  it('returns done for a completed project regardless of every other flag', () => {
    expect(
      resolveResearchAvailability({ isCompleted: true, isStarted: true, prerequisitesMet: false, canAfford: false }),
    ).toBe('done');
  });
});

describe('AVAILABILITY_PRESENTATION', () => {
  /**
   * WHY: Only the available state may enable the primary action; any other actionable state
   * would let a click reach the store with a request it must reject.
   */
  it('marks only the available state as actionable', () => {
    const actionableStates = (Object.keys(AVAILABILITY_PRESENTATION) as AvailabilityState[]).filter(
      (state) => AVAILABILITY_PRESENTATION[state].actionable,
    );
    expect(actionableStates).toEqual(['available']);
  });

  /**
   * WHY: The overhaul's color rule is that locked is grey, never red. Red badges are reserved
   * for shortages and danger so the color keeps one meaning across every room.
   */
  it('never renders the locked state with the danger tone', () => {
    expect(AVAILABILITY_PRESENTATION.locked.tone).toBe('muted');
    expect(STATUS_TONE_BADGE_CLASSES[AVAILABILITY_PRESENTATION.locked.tone]).not.toMatch(/rose|red/);
  });
});
