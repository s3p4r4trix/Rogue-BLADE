import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHURIKEN, HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CombatEntity } from '../models/combat-model';
import { CombatStore } from './combat-store';
import { ProjectileManagerService } from './projectile-manager.service';
import { ShurikenStatsService } from './shuriken-stats.service';

describe('ProjectileManagerService EMP pulse vs processor hardening', () => {
  let service: ProjectileManagerService;
  const statsService = new ShurikenStatsService();
  const mockStore = { addLog: vi.fn(), emitCombatEvent: vi.fn(), addPulse: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [ProjectileManagerService, { provide: CombatStore, useValue: mockStore }],
    });
    service = TestBed.inject(ProjectileManagerService);
  });

  /** Builds an unshielded player drone at the pulse origin with the given processor. */
  function droneWithProcessor(processorId: string): CombatEntity {
    const processor = HARDWARE_INVENTORY.processors.find((candidate) => candidate.id === processorId)!;
    const drone = statsService.createPlayerCombatEntity(
      { ...DEFAULT_SHURIKEN, processor, id: `drone-${processorId}`, name: processorId },
      [],
      { x: 400, y: 400 },
    );
    return { ...drone, velocity: { x: 120, y: 0 }, stats: { ...drone.stats, shields: 0, maxShields: 0 } };
  }

  const warden = { position: { x: 400, y: 400 } } as CombatEntity;

  /**
   * WHY: EMP stun immunity is the Abacus Chip's reason to exist (core_mechanics.md Sec 2.E, 2.I).
   * If the pulse still stunned it, the Abacus would go back to being strictly worse than the
   * Cortex CPU, and the anti-EMP-Warden build would be a lie on the Parts screen.
   */
  it('never stuns a drone with an EMP-hardened Abacus Chip', () => {
    const [result] = service.executeAoEPulse(warden, 150, [droneWithProcessor('proc-abacus')]);
    expect(result.state).toBe('PATROLLING');
    expect(result.velocity).toEqual({ x: 120, y: 0 });
    expect(mockStore.addLog).toHaveBeenCalledWith(expect.stringContaining('EMP_HARDENED'));
  });

  /**
   * WHY: The hardening must come from the processor, not apply to every drone. A Cortex CPU
   * build has no hardening and must still freeze, or the trade-off disappears in the other direction.
   */
  it('still stuns an unshielded drone with a Cortex CPU', () => {
    const [result] = service.executeAoEPulse(warden, 150, [droneWithProcessor('proc-cortex')]);
    expect(result.state).toBe('STUNNED');
    expect(result.velocity).toEqual({ x: 0, y: 0 });
  });

  /**
   * WHY: Shields sit in front of the processor. A shielded Abacus drone must still lose its
   * shields to the pulse; hardening only stops the stun, it is not a full EMP immunity.
   */
  it('still collapses shields on a hardened drone', () => {
    const hardened = droneWithProcessor('proc-abacus');
    const shielded = { ...hardened, stats: { ...hardened.stats, shields: 40, maxShields: 50 } };
    const [result] = service.executeAoEPulse(warden, 150, [shielded]);
    expect(result.stats.shields).toBe(0);
  });
});
