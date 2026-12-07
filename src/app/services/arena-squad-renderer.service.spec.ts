import { describe, expect, it, vi } from 'vitest';
import { CombatEntity } from '../models/combat-model';
import { getDroneStatusLabel } from '../utils/squad-display.utils';
import { ArenaSquadRendererService } from './arena-squad-renderer.service';

function createStubContext() {
  return {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    fillText: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    arc: vi.fn(),
    closePath: vi.fn(),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle'
  };
}

function makePlayer(id: string, overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id,
    name: id,
    type: 'PLAYER',
    position: { x: 200, y: 300 },
    z: 10,
    velocity: { x: 0, y: 0 },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 0,
      maxShields: 0,
      armorValue: 2,
      armorType: 'HEAVY_ARMOR',
      evasionRate: 0.05,
      stealthValue: 10,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 2,
      energyDrain: 5,
      speed: 0,
      maxSpeed: 230,
      acceleration: 230,
      weight: 50,
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0.05,
      critMultiplier: 1.5,
      sensorRange: 400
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

describe('ArenaSquadRendererService', () => {
  const service = new ArenaSquadRendererService();

  it('draws a tether for an active MASTER and linked SLAVE pair', () => {
    const stub = createStubContext();
    const master = makePlayer('shuriken-01', { squadRole: 'MASTER', position: { x: 100, y: 200 } });
    const slave = makePlayer('shuriken-02', {
      squadRole: 'SLAVE',
      masterId: 'shuriken-01',
      position: { x: 300, y: 400 }
    });

    service.drawTethers(stub as unknown as CanvasRenderingContext2D, [master, slave], 0.7);
    expect(stub.stroke).toHaveBeenCalledTimes(1);
  });

  it('skips tether drawing when the SLAVE is in Chaos Mode', () => {
    const stub = createStubContext();
    const master = makePlayer('shuriken-01', { squadRole: 'MASTER' });
    const slave = makePlayer('shuriken-02', {
      squadRole: 'SLAVE',
      masterId: 'shuriken-01',
      chaosTimer: 3.5
    });

    service.drawTethers(stub as unknown as CanvasRenderingContext2D, [master, slave], 0.7);
    expect(stub.stroke).not.toHaveBeenCalled();
  });

  it('skips tether drawing when the MASTER is WITHDRAWN', () => {
    const stub = createStubContext();
    const master = makePlayer('shuriken-01', { squadRole: 'MASTER', state: 'WITHDRAWN' });
    const slave = makePlayer('shuriken-02', {
      squadRole: 'SLAVE',
      masterId: 'shuriken-01'
    });

    service.drawTethers(stub as unknown as CanvasRenderingContext2D, [master, slave], 0.7);
    expect(stub.stroke).not.toHaveBeenCalled();
  });

  it('skips Chaos flicker ring and prioritizes WITHDRAWN label when drone is WITHDRAWN', () => {
    const stub = createStubContext();
    const withdrawnChaos = makePlayer('shuriken-02', {
      state: 'WITHDRAWN',
      chaosTimer: 3.5,
      iffGlitchTimer: 0.4
    });

    service.drawChaosCue(stub as unknown as CanvasRenderingContext2D, withdrawnChaos, 200, 0, 0.7);
    expect(stub.stroke).not.toHaveBeenCalled();
    expect(
      getDroneStatusLabel({
        state: withdrawnChaos.state,
        chaosTimer: withdrawnChaos.chaosTimer,
        iffGlitchTimer: withdrawnChaos.iffGlitchTimer,
        activeGambit: null,
        hp: withdrawnChaos.stats.hp
      })
    ).toBe('WITHDRAWN');
  });
});
