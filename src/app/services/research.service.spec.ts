import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_RESEARCH_PROJECT_DEFINITIONS } from '../data/research-projects.data';
import { HARDWARE_INVENTORY, STARTER_UNLOCKED_COMPONENT_IDS } from '../data/hardware-inventory.data';
import { SAVE_KEYS, SAVE_SCHEMA_VERSION } from '../utils/storage.utils';
import { PlayerStore } from './player.store';
import { ResearchService } from './research.service';
import { WorkshopStore } from './workshop.store';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const backing = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => backing.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      backing.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      backing.delete(key);
    }),
    clear: vi.fn(() => {
      backing.clear();
    })
  };
}

describe('ResearchService', () => {
  let service: ResearchService;
  let workshopStore: InstanceType<typeof WorkshopStore>;
  let playerStore: InstanceType<typeof PlayerStore>;

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    TestBed.configureTestingModule({
      providers: [ResearchService, WorkshopStore, PlayerStore]
    });
    playerStore = TestBed.inject(PlayerStore);
    workshopStore = TestBed.inject(WorkshopStore);
    service = TestBed.inject(ResearchService);
  });

  /**
   * WHY: Genesis Chamber must expose all 23 hardware nodes plus Bays 2–5 and Semi-AI modules
   * matching core_mechanics.md Section 6.5 costs and prerequisites.
   */
  it('should load all 29 research projects including Drone Bays 2–5 and Semi-AI modules', () => {
    const projects = service.projects();
    expect(projects.length).toBe(29);

    const bay2 = projects.find((p) => p.id === 'res-bay-2');
    const feral = projects.find((p) => p.id === 'res-semi-feral');
    const guardian = projects.find((p) => p.id === 'res-semi-guardian');

    expect(bay2).toMatchObject({
      category: 'SQUAD',
      cost: { polymer: 100, zenithData: 25 },
      timeToCompleteSeconds: 8,
      unlockedBayNumber: 2,
      prerequisites: []
    });
    expect(feral).toMatchObject({
      category: 'AI',
      unlockedComponentId: 'semi-feral',
      prerequisites: ['res-bay-2']
    });
    expect(guardian).toMatchObject({
      category: 'AI',
      unlockedComponentId: 'semi-guardian',
      prerequisites: ['res-semi-feral', 'res-cortex']
    });
  });

  /**
   * WHY: Completing a Drone Bay project must unlock the bay in WorkshopStore,
   * and completing a Semi-AI project must unlock its blueprint ID.
   */
  it('should unlock Drone Bay 2 and Semi-AI blueprints upon project completion', () => {
    playerStore.addResources({ polymer: 500, zenithData: 100 });

    service.startResearch('res-bay-2');
    for (let i = 0; i < 8; i++) {
      (service as any).tick();
    }

    expect(workshopStore.unlockedBayCount()).toBe(2);
    // The bay is unlocked for good but empty: its drone is a run-bound fabrication.
    expect(workshopStore.emptyBayNumbers()).toEqual([2]);
    expect(service.projects().find((p) => p.id === 'res-bay-2')?.isCompleted).toBe(true);

    service.startResearch('res-semi-feral');
    for (let i = 0; i < 7; i++) {
      (service as any).tick();
    }

    expect(workshopStore.unlockedComponentIds()).toContain('semi-feral');
  });

  /**
   * WHY: IEEE-754 addition (12 * (100/12)) must still complete 12-second projects
   * in exactly 12 ticks without stalling at 99.99999999999999%.
   */
  it('should complete every research project in exact timeToCompleteSeconds ticks', () => {
    for (const def of DEFAULT_RESEARCH_PROJECT_DEFINITIONS) {
      TestBed.resetTestingModule();
      vi.stubGlobal('localStorage', createMemoryStorage());
      TestBed.configureTestingModule({ providers: [ResearchService, WorkshopStore, PlayerStore] });
      const ps = TestBed.inject(PlayerStore);
      const rs = TestBed.inject(ResearchService);

      rs.projects.update((list) =>
        list.map((p) => (def.prerequisites.includes(p.id) ? { ...p, isCompleted: true } : p))
      );
      ps.addResources({ polymer: 10000, zenithData: 10000 });
      rs.startResearch(def.id);
      for (let i = 0; i < def.timeToCompleteSeconds; i++) {
        (rs as any).tick();
      }
      const proj = rs.projects().find((p) => p.id === def.id)!;
      expect(proj.isCompleted).toBe(true);
      expect(proj.progressPercent).toBe(100);
      expect(rs.activeProjectId()).toBeNull();
    }
  });

  /**
   * WHY: Dangling/completed activeResearch IDs and out-of-range progressPercent values
   * in localStorage must sanitize cleanly so research never softlocks.
   */
  it('should sanitize dangling activeResearch IDs and clamp progressPercent on load', () => {
    TestBed.resetTestingModule();
    vi.stubGlobal(
      'localStorage',
      createMemoryStorage({
        [SAVE_KEYS.schemaVersion]: SAVE_SCHEMA_VERSION,
        [SAVE_KEYS.activeResearch]: 'res-nonexistent',
        [SAVE_KEYS.projects]: JSON.stringify([
          { id: 'res-carbon', isCompleted: false, isStarted: true, progressPercent: -500 },
          { id: 'res-hauler', isCompleted: false, isStarted: false, progressPercent: 150 }
        ])
      })
    );
    TestBed.configureTestingModule({ providers: [ResearchService, WorkshopStore, PlayerStore] });
    const rs = TestBed.inject(ResearchService);

    expect(rs.activeProjectId()).toBeNull();
    expect(rs.projects().find((p) => p.id === 'res-carbon')?.progressPercent).toBe(0);
    expect(rs.projects().find((p) => p.id === 'res-hauler')?.progressPercent).toBe(100);
  });

  /**
   * WHY: Every non-starter hardware component, Drone Bay 2–5, and Semi-AI must be reachable
   * through an acyclic Genesis research prerequisite DAG with zero dead/overlapping IDs.
   */
  it('should cover 100% of non-starter hardware, Drone Bays 2–5, and Semi-AIs via an acyclic DAG', () => {
    const allHardwareIds = [
      ...HARDWARE_INVENTORY.engines,
      ...HARDWARE_INVENTORY.energyCells,
      ...HARDWARE_INVENTORY.reactors,
      ...HARDWARE_INVENTORY.sensors,
      ...HARDWARE_INVENTORY.blades,
      ...HARDWARE_INVENTORY.formDesigns,
      ...HARDWARE_INVENTORY.hulls,
      ...HARDWARE_INVENTORY.processors,
      ...HARDWARE_INVENTORY.semiAIs,
      ...HARDWARE_INVENTORY.shields
    ].map((c) => c.id);

    const starterSet = new Set(STARTER_UNLOCKED_COMPONENT_IDS);
    const nonStarterIds = allHardwareIds.filter((id) => !starterSet.has(id));
    const unlockedByResearch = DEFAULT_RESEARCH_PROJECT_DEFINITIONS.map((p) => p.unlockedComponentId).filter(
      (id): id is string => !!id
    );

    expect(new Set(unlockedByResearch).size).toBe(unlockedByResearch.length);
    expect(unlockedByResearch.sort()).toEqual([...nonStarterIds].sort());
    expect(unlockedByResearch.some((id) => starterSet.has(id))).toBe(false);
    expect(unlockedByResearch).toContain('semi-feral');
    expect(unlockedByResearch).toContain('semi-guardian');

    const unlockedBays = DEFAULT_RESEARCH_PROJECT_DEFINITIONS.map((p) => p.unlockedBayNumber)
      .filter((n): n is number => typeof n === 'number')
      .sort();
    expect(unlockedBays).toEqual([2, 3, 4, 5]);

    // Topological BFS from zero-prerequisite roots must reach 100% of projects
    const byId = new Map(DEFAULT_RESEARCH_PROJECT_DEFINITIONS.map((p) => [p.id, p]));
    for (const project of DEFAULT_RESEARCH_PROJECT_DEFINITIONS) {
      for (const prereq of project.prerequisites) {
        expect(byId.has(prereq)).toBe(true);
      }
    }

    const completed = new Set<string>();
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const project of DEFAULT_RESEARCH_PROJECT_DEFINITIONS) {
        if (!completed.has(project.id) && project.prerequisites.every((req) => completed.has(req))) {
          completed.add(project.id);
          progressed = true;
        }
      }
    }
    expect(completed.size).toBe(DEFAULT_RESEARCH_PROJECT_DEFINITIONS.length);
  });
});
