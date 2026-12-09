import { TestBed } from '@angular/core/testing';
import { describe, it, expect, beforeEach } from 'vitest';
import { CombatEntity, Vector2D } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { generateArenaLayout } from '../utils/arena-layout.utils';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';

/**
 * Playtest regression: hostiles ended up pinned in arena corners and never left them.
 * Two causes, both covered here (core_mechanics.md Sec 8.4 border response, Sec 8.15.4 breakout):
 * the arena border kept the full into-wall velocity, and archetype back-off headings aimed into
 * the corner, where Context Steering balanced the push exactly at the wall.
 */
describe('Corner trap regression (Sec 8.4 border response + Sec 8.15.4 Cornered Breakout)', () => {
  let engine: CombatEngineService;
  let store: InstanceType<typeof CombatStore>;
  const TICK = 1 / 30;
  const ALL_ARCHETYPES = ['SCYTHE_DRONE', 'GUARDIAN_UNIT', 'PHALANX_TANK', 'EMP_WARDEN'];

  /** Immortal, harmless drone so the fight never ends and only movement is measured. */
  const createDrone = (id: string, position: Vector2D, maxSpeed: number): CombatEntity => ({
    id,
    name: `Drone-${id}`,
    type: 'PLAYER',
    position,
    z: 25,
    velocity: { x: 0, y: 0 },
    rotation: -Math.PI / 2,
    radius: 12,
    color: '#06b6d4',
    state: 'PATROLLING',
    squadRole: 'SOLO',
    gambits: [],
    gambitCooldowns: {},
    gambitEvalTimer: 0.2,
    activeGambit: null,
    damageImmunityTimer: 0,
    evasionBonus: 0,
    stateTimer: 0,
    retaliationTimer: 0,
    hitFlash: 0,
    stats: {
      hp: 1e9,
      maxHp: 1e9,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      sensorRange: 400,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 10,
      energyDrain: 0,
      speed: 0,
      maxSpeed,
      acceleration: 230,
      weight: 100,
      baseDamage: 0,
      damageType: 'SLASHING',
      critChance: 0,
      critMultiplier: 1.5,
      effectiveReactionTime: 0.2,
      baseEffectiveReactionTime: 0.25
    }
  });

  const mission: MissionContract = {
    id: 'm-corner-trap',
    targetName: 'Zenith Corner',
    description: 'Corner trap regression',
    difficulty: 'Tier II (Moderate)',
    durationSeconds: 9999,
    expectedResistance: 'Balanced Defense',
    enemyTypeId: 'GUARDIAN_UNIT',
    totalWaves: 1,
    potentialLoot: { polymerMin: 0, polymerMax: 0, scrapMin: 0, scrapMax: 0, creditsBonus: 0 }
  };

  /**
   * Spawned hostile IDs are random UUIDs, and handedness (Sec 8.3) derives from the ID. Pinning the
   * IDs keeps tie-breaks reproducible: 'enemy-a' has handedness +1 and 'enemy-b' has -1.
   */
  const pinHostileIds = (overrides: Partial<CombatEntity>[] = []): void => {
    let hostileIndex = 0;
    store.setEntities(
      store.entities().map((entity) => {
        if (entity.type !== 'ENEMY') return entity;
        const pinned = {
          ...entity,
          id: `enemy-${String.fromCharCode(97 + hostileIndex)}`,
          ...(overrides[hostileIndex] ?? {})
        };
        hostileIndex++;
        return pinned;
      })
    );
  };

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(CombatStore);
    engine = TestBed.inject(CombatEngineService);
    store.reset();
  });

  /**
   * WHY: The Phalanx solo back-off heads straight away from the drone. With the drone on the
   * corner diagonal that heading points into both walls, and before the fix the tank moved less
   * than 16 units in 10 seconds in every corner. A hostile must always be able to leave a corner.
   */
  it.each([
    ['enemy-a', { x: 30, y: 30 }, { x: 110, y: 110 }],
    ['enemy-a', { x: 770, y: 30 }, { x: 690, y: 110 }],
    ['enemy-a', { x: 30, y: 770 }, { x: 110, y: 690 }],
    ['enemy-a', { x: 770, y: 770 }, { x: 690, y: 690 }],
    ['enemy-b', { x: 30, y: 30 }, { x: 110, y: 110 }],
    ['enemy-b', { x: 770, y: 30 }, { x: 690, y: 110 }],
    ['enemy-b', { x: 30, y: 770 }, { x: 110, y: 690 }],
    ['enemy-b', { x: 770, y: 770 }, { x: 690, y: 690 }]
  ])('lets a solo Phalanx (%s) leave the corner at %o when a drone holds the diagonal', (hostileId, corner, dronePosition) => {
    engine.initializeEncounter([createDrone('p1', dronePosition, 0)], mission, 0, [], [['PHALANX_TANK']]);
    store.setEntities(
      store.entities().map((entity) =>
        entity.type === 'ENEMY' ? { ...entity, id: hostileId, position: { ...corner }, state: 'SHOOTING' } : entity
      )
    );

    let maxDisplacement = 0;
    for (let step = 0; step < 10 / TICK; step++) {
      engine.updateTick(TICK);
      const current = store.enemyEntities()[0].position;
      maxDisplacement = Math.max(maxDisplacement, Math.hypot(current.x - corner.x, current.y - corner.y));
    }

    expect(maxDisplacement).toBeGreaterThan(100);
  });

  /**
   * WHY: The border bug in isolation. A unit clamped against the arena edge must not carry its
   * into-wall speed into the next tick, or slow hulls stay glued to the edge for seconds.
   */
  it('does not carry into-wall velocity after a hostile is clamped against the arena edge', () => {
    engine.initializeEncounter([createDrone('p1', { x: 400, y: 700 }, 0)], mission, 0, [], [['EMP_WARDEN']]);
    const wardenRadius = store.enemyEntities()[0].radius;
    pinHostileIds([{ position: { x: 800 - wardenRadius, y: 300 }, velocity: { x: 150, y: 0 }, state: 'PATROLLING' }]);

    engine.updateTick(TICK);

    expect(store.enemyEntities()[0].velocity.x).toBeLessThanOrEqual(0);
  });

  /**
   * WHY: End-to-end playtest repro. These seeded layouts pinned at least one hostile (mostly the
   * EMP Warden) in an arena corner before the fix. No hostile may stay inside a 20-unit box for 4
   * seconds while two drones harass it.
   */
  it.each([63352, 87109, 197975])('keeps every hostile moving on seeded layout %i', (seed) => {
    const layout = generateArenaLayout(seed);
    engine.initializeEncounter(
      [createDrone('p1', { x: 300, y: 720 }, 230), createDrone('p2', { x: 500, y: 720 }, 230)],
      mission,
      0,
      layout.obstacles,
      [ALL_ARCHETYPES]
    );
    pinHostileIds();

    const windowTicks = Math.round(4 / TICK);
    const history = new Map<string, Vector2D[]>();
    const pinned = new Map<string, string>();

    for (let step = 0; step < 30 / TICK; step++) {
      engine.updateTick(TICK);
      for (const hostile of store.enemyEntities()) {
        const trail = history.get(hostile.id) ?? [];
        trail.push({ ...hostile.position });
        if (trail.length > windowTicks) trail.shift();
        history.set(hostile.id, trail);
        if (trail.length < windowTicks || pinned.has(hostile.id)) continue;

        const spanX = Math.max(...trail.map((point) => point.x)) - Math.min(...trail.map((point) => point.x));
        const spanY = Math.max(...trail.map((point) => point.y)) - Math.min(...trail.map((point) => point.y));
        if (Math.max(spanX, spanY) < 20) pinned.set(hostile.id, `${hostile.archetype}@${(step * TICK).toFixed(1)}s`);
      }
    }

    expect([...pinned.values()]).toEqual([]);
  });
});
