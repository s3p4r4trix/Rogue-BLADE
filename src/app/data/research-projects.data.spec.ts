import { describe, expect, it } from 'vitest';
import { HARDWARE_INVENTORY } from './hardware-inventory.data';
import { DEFAULT_RESEARCH_PROJECT_DEFINITIONS } from './research-projects.data';

describe('hull research ladder', () => {
  /** WHY: Neutronium must require Tungsten-Weave, which requires Durasteel, or the mid hull can be skipped. */
  it('chains Durasteel, Tungsten-Weave, Neutronium', () => {
    const byId = new Map(DEFAULT_RESEARCH_PROJECT_DEFINITIONS.map((project) => [project.id, project]));
    expect(byId.get('res-tungsten')?.prerequisites).toEqual(['res-durasteel']);
    expect(byId.get('res-neutronium')?.prerequisites).toEqual(['res-tungsten']);
  });
});

describe('research project descriptions', () => {
  /**
   * WHY: Regression. Hulls grant no shields, so a hull research card must not advertise shields
   * the player will never receive.
   */
  it('does not advertise shields on hull unlocks', () => {
    const hullIds = new Set(HARDWARE_INVENTORY.hulls.map((hull) => hull.id));
    const hullProjects = DEFAULT_RESEARCH_PROJECT_DEFINITIONS.filter((project) =>
      hullIds.has(project.unlockedComponentId ?? '')
    );
    expect(hullProjects.length).toBeGreaterThan(0);
    for (const project of hullProjects) {
      expect(project.description.toLowerCase(), project.id).not.toContain('shield');
    }
  });
});
