import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CombatEntity } from '../models/combat-model';
import { getDroneStatusLabel } from '../utils/squad-display.utils';
import { ThreeArenaRendererService, getActiveTetherPairs } from './three-arena-renderer.service';

function makePlayer(id: string, overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id,
    name: id,
    type: 'PLAYER',
    position: { x: 200, y: 300 },
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 2,
      armorType: 'UNARMORED',
      evasionRate: 0.05,
      stealthValue: 10,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 4,
      energyDrain: 3,
      speed: 0,
      maxSpeed: 230,
      acceleration: 230,
      weight: 50,
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0.05,
      critMultiplier: 1.5,
      sensorRange: 300
    },
    state: 'PATROLLING',
    squadRole: 'SOLO',
    gambits: [],
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 12,
    color: '#06b6d4',
    hitFlash: 0,
    ...overrides
  };
}

describe('ThreeArenaRendererService', () => {
  it('returns active SLAVE -> MASTER tether pairs and excludes Chaos or WITHDRAWN units', () => {
    const master = makePlayer('shuriken-01', { squadRole: 'MASTER' });
    const activeSlave = makePlayer('shuriken-02', {
      squadRole: 'SLAVE',
      masterId: 'shuriken-01'
    });
    const chaosSlave = makePlayer('shuriken-03', {
      squadRole: 'SLAVE',
      masterId: 'shuriken-01',
      chaosTimer: 3.5
    });

    const activePairs = getActiveTetherPairs([master, activeSlave, chaosSlave]);
    expect(activePairs).toHaveLength(1);
    expect(activePairs[0].slave.id).toBe('shuriken-02');
    expect(activePairs[0].master.id).toBe('shuriken-01');

    const withdrawnMasterPairs = getActiveTetherPairs([
      { ...master, state: 'WITHDRAWN' },
      activeSlave
    ]);
    expect(withdrawnMasterPairs).toHaveLength(0);

    expect(
      getDroneStatusLabel({
        state: 'WITHDRAWN',
        chaosTimer: 3.5,
        iffGlitchTimer: 0.4,
        activeGambit: null,
        hp: 40
      })
    ).toBe('Withdrawn');
  });

  it('gracefully no-ops in Vitest/jsdom when WebGL is unavailable and disposes idempotently', async () => {
    const renderer = TestBed.inject(ThreeArenaRendererService);
    const canvas = document.createElement('canvas');

    const ready = await renderer.init(canvas, 'ISO');
    expect(ready).toBe(false);
    expect(renderer.isActive()).toBe(false);

    expect(() =>
      renderer.renderFrame({
        entities: [makePlayer('shuriken-01')],
        obstacles: [],
        hazards: [],
        projectiles: [],
        pulses: [],
        showTacticalOverlays: true,
        cameraMode: 'TOP',
        timeElapsed: 1.0,
        deltaTime: 0.016
      })
    ).not.toThrow();

    expect(() => renderer.dispose()).not.toThrow();
    expect(() => renderer.dispose()).not.toThrow();
  });
});
