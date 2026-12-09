import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { COMBAT_CONFIG } from '../constants/combat-config';
import {
  AVAILABLE_ACTIONS,
  AVAILABLE_TRIGGERS,
  DEFAULT_SHURIKEN,
  HARDWARE_INVENTORY,
  createDefaultRoutines
} from '../data/hardware-inventory.data';
import { AABB, ArenaLayout, CombatEntity } from '../models/combat-model';
import { ARENA_TEMPLATE_ORDER } from '../constants/arena-layout-config';
import { generateArenaLayout } from '../utils/arena-layout.utils';
import { GambitRoutine } from '../models/gambit-model';
import { Shuriken } from '../models/hardware-model';
import { MissionContract, MissionDifficulty } from '../models/mission-model';
import { resolveEntitySpeedCap } from '../utils/navigation.utils';
import { CollisionResolverService } from './collision-resolver.service';
import { CombatEngineService } from './combat-engine.service';
import { CombatStore } from './combat-store';
import { MovementPhysicsService } from './movement-physics.service';
import { ShurikenStatsService } from './shuriken-stats.service';
import { SteeringService } from './steering.service';

const ARENA_OBSTACLES: AABB[] = [
  { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 },
  { id: 'wall-2', x: 150, y: 500, width: 80, height: 120, zHeight: 50 },
  { id: 'wall-3', x: 550, y: 150, width: 80, height: 120, zHeight: 50 },
  { id: 'wall-4', x: 400, y: 600, width: 120, height: 60, zHeight: 50 }
];

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function findPart<T extends { id: string }>(list: T[], id: string): T {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`Missing part ${id}`);
  return found;
}

function buildDrone(
  bay: number,
  overrides: {
    engineId: string;
    hullId: string;
    formId: string;
    bladeId: string;
    cellId?: string;
    reactorId?: string;
    sensorId?: string;
    procId?: string;
    shieldId?: string | null;
    semiAiId?: string | null;
    role?: 'SOLO' | 'MASTER' | 'SLAVE';
    masterId?: string;
  }
): Shuriken {
  const padded = String(bay).padStart(2, '0');
  return {
    ...DEFAULT_SHURIKEN,
    id: `shuriken-${padded}`,
    name: `Unit_${padded}`,
    engine: findPart(HARDWARE_INVENTORY.engines, overrides.engineId),
    hull: findPart(HARDWARE_INVENTORY.hulls, overrides.hullId),
    formDesign: findPart(HARDWARE_INVENTORY.formDesigns, overrides.formId),
    blade: findPart(HARDWARE_INVENTORY.blades, overrides.bladeId),
    energyCell: findPart(HARDWARE_INVENTORY.energyCells, overrides.cellId ?? 'cell-scrap'),
    reactor: findPart(HARDWARE_INVENTORY.reactors, overrides.reactorId ?? 'react-atomic'),
    sensor: findPart(HARDWARE_INVENTORY.sensors, overrides.sensorId ?? 'sens-proximity'),
    processor: findPart(HARDWARE_INVENTORY.processors, overrides.procId ?? 'proc-abacus'),
    shield: overrides.shieldId ? findPart(HARDWARE_INVENTORY.shields, overrides.shieldId) : null,
    semiAI: overrides.semiAiId ? findPart(HARDWARE_INVENTORY.semiAIs, overrides.semiAiId) : null,
    coordinationMode: overrides.role ?? 'SOLO',
    masterId: overrides.masterId,
    stats: { ...DEFAULT_SHURIKEN.stats }
  };
}

function makeRoutines(actionIds: string[]): GambitRoutine[] {
  return actionIds.map((actId, idx) => ({
    priority: idx + 1,
    trigger:
      idx === 0
        ? findPart(AVAILABLE_TRIGGERS, 'trig_target_acquired')
        : findPart(AVAILABLE_TRIGGERS, 'trig_self_hull_critical'),
    action: findPart(AVAILABLE_ACTIONS, actId)
  }));
}

function makeMission(
  difficulty: MissionDifficulty,
  enemyTypeId: string,
  durationSeconds: number
): MissionContract {
  return {
    id: `sweep-${difficulty}-${enemyTypeId}`,
    targetName: `${difficulty} ${enemyTypeId}`,
    description: 'TTK sweep',
    difficulty,
    durationSeconds,
    expectedResistance:
      enemyTypeId === 'EMP_WARDEN'
        ? 'Shields'
        : enemyTypeId === 'PHALANX_TANK'
          ? 'Heavy Armor'
          : 'Balanced Defense',
    enemyTypeId,
    potentialLoot: { polymerMin: 10, polymerMax: 20, scrapMin: 10, scrapMax: 20, creditsBonus: 50 }
  };
}

describe('MovementPhysicsService (Wave 6.5 FPV Agility & Strike Feel)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * WHY: core_mechanics.md Sec 4.1 requires SteeringService and MovementPhysicsService to share
   * resolveEntitySpeedCap so active Gambit multipliers (1.25x Hit & Run, 1.35x Kinetic Ram,
   * 1.15x Flank/Intercept/Focus Fire) are never clamped back to 1.0x maxSpeed.
   */
  it('allows active Gambit speedMult above 1.0x maxSpeed across SteeringService and MovementPhysicsService', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const steeringService = TestBed.inject(SteeringService);
    const physicsService = TestBed.inject(MovementPhysicsService);

    const starter = buildDrone(1, {
      engineId: 'eng-drifter',
      hullId: 'hull-scrap',
      formId: 'form-shuriken',
      bladeId: 'blade-edge'
    });
    const baseEntity = statsService.createPlayerCombatEntity(starter, [], { x: 400, y: 400 });

    // Without Gambit: clamped to 1.0x maxSpeed (340)
    expect(resolveEntitySpeedCap(baseEntity)).toBe(340);

    // Hit & Run (1.25x = 425) and Kinetic Ram (1.35x = 459) must preserve boosted speed end-to-end
    const cases = [
      { actionId: 'act_hit_and_run' as const, mult: 1.25 },
      { actionId: 'act_kinetic_ram' as const, mult: 1.35 },
      { actionId: 'act_flank_maneuver' as const, mult: 1.15 }
    ];

    for (const c of cases) {
      let entity: CombatEntity = {
        ...baseEntity,
        position: { x: 120, y: 400 },
        state: 'PURSUING',
        activeGambit: { actionId: c.actionId, remainingDuration: 1.2 },
        velocity: { x: baseEntity.stats.maxSpeed, y: 0 }
      };
      const desired = { x: baseEntity.stats.maxSpeed * c.mult, y: 0 };

      for (let i = 0; i < 30; i++) {
        const steered = steeringService.calculateFinalVelocity(entity, desired, [], [entity]);
        entity = physicsService.applyKinematics(entity, desired, steered, 1 / 60);
      }

      expect(Math.hypot(entity.velocity.x, entity.velocity.y)).toBeCloseTo(
        baseEntity.stats.maxSpeed * c.mult,
        1
      );
    }
  });

  /**
   * WHY: FPV thrust-vectoring applies a weight-scaled 2.2x turn-snap multiplier on player drones
   * when steering opposes or cuts across velocity, snapping light builds quickly while heavy Sphere
   * Neutronium builds retain weighty drift, and keeping enemy acceleration unchanged.
   */
  it('applies 2.2x weight-scaled turn-snap to player drones while keeping heavy builds drifty and enemies unchanged', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const physicsService = TestBed.inject(MovementPhysicsService);
    const steeringService = TestBed.inject(SteeringService);

    const lightShuriken = buildDrone(1, {
      engineId: 'eng-drifter',
      hullId: 'hull-scrap',
      formId: 'form-shuriken',
      bladeId: 'blade-edge'
    });
    const lightDagger = buildDrone(1, {
      engineId: 'eng-screamer',
      hullId: 'hull-carbon',
      formId: 'form-dagger',
      bladeId: 'blade-vibro'
    });
    const heavyNeutronium = buildDrone(1, {
      engineId: 'eng-hauler',
      hullId: 'hull-neutronium',
      formId: 'form-sphere',
      bladeId: 'blade-hammer',
      shieldId: 'shield-basic'
    });

    const measure90DegSnapSeconds = (drone: Shuriken): number => {
      let ent = statsService.createPlayerCombatEntity(drone, [], { x: 400, y: 400 });
      ent = { ...ent, state: 'PURSUING', velocity: { x: ent.stats.maxSpeed, y: 0 } };
      const targetVel = { x: 0, y: ent.stats.maxSpeed };
      let elapsed = 0;
      const dt = 1 / 60;
      while (elapsed < 3.0) {
        const steered = steeringService.calculateFinalVelocity(ent, targetVel, [], [ent]);
        ent = physicsService.applyKinematics(ent, targetVel, steered, dt);
        elapsed += dt;
        const speed = Math.hypot(ent.velocity.x, ent.velocity.y);
        if (speed > 0 && ent.velocity.y / speed >= 0.95) break;
      }
      return elapsed;
    };

    const lightSnap = measure90DegSnapSeconds(lightShuriken);
    const daggerSnap = measure90DegSnapSeconds(lightDagger);
    const heavySnap = measure90DegSnapSeconds(heavyNeutronium);

    expect(lightSnap).toBeLessThan(0.45);
    expect(daggerSnap).toBeLessThan(0.45);
    expect(heavySnap).toBeGreaterThan(lightSnap * 1.8);

    // Enemy braking must NOT receive player turn-snap boost
    const enemy = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'SCYTHE_DRONE', 60),
      0,
      { x: 400, y: 400 },
      'SCYTHE_DRONE'
    );
    const movingEnemy: CombatEntity = {
      ...enemy,
      state: 'PURSUING',
      velocity: { x: 200, y: 0 }
    };
    const afterBrake = physicsService.applyKinematics(
      movingEnemy,
      { x: -200, y: 0 },
      { x: -200, y: 0 },
      0.1
    );
    const expectedEnemyDeltaV =
      movingEnemy.stats.acceleration *
      (1 - movingEnemy.stats.weight / COMBAT_CONFIG.PHYSICS.WEIGHT_SCALE_DIVISOR) *
      0.1;
    expect(movingEnemy.velocity.x - afterBrake.velocity.x).toBeCloseTo(expectedEnemyDeltaV, 4);
  });

  /**
   * WHY: Connected player strikes apply weight-scaled knockback recoil to enemies, amplified on
   * critical hits and Kinetic Ram while heavier tanks recoil less than light Scythe drones.
   */
  it('applies weight-scaled enemy knockback recoil amplified on crits and Kinetic Ram', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const collisionResolver = TestBed.inject(CollisionResolverService);
    vi.spyOn(Math, 'random').mockReturnValue(0.99);

    const drone = buildDrone(1, {
      engineId: 'eng-drifter',
      hullId: 'hull-scrap',
      formId: 'form-shuriken',
      bladeId: 'blade-hammer'
    });
    const attackerBase = statsService.createPlayerCombatEntity(drone, [], { x: 400, y: 400 });
    const scythe = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'SCYTHE_DRONE', 60),
      0,
      { x: 418, y: 400 },
      'SCYTHE_DRONE'
    );
    const tank = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'PHALANX_TANK', 60),
      0,
      { x: 418, y: 400 },
      'PHALANX_TANK'
    );

    const standardStriker: CombatEntity = {
      ...attackerBase,
      state: 'STRIKING',
      targetId: scythe.id,
      velocity: { x: 340, y: 0 }
    };
    const ramStriker: CombatEntity = {
      ...standardStriker,
      activeGambit: { actionId: 'act_kinetic_ram', remainingDuration: 1.0 }
    };

    const [, scytheAfterStd] = collisionResolver.resolveStrikes(
      [standardStriker, scythe],
      [standardStriker, scythe]
    );
    const [, scytheAfterRam] = collisionResolver.resolveStrikes(
      [ramStriker, scythe],
      [ramStriker, scythe]
    );
    const [, tankAfterStd] = collisionResolver.resolveStrikes(
      [{ ...standardStriker, targetId: tank.id }, tank],
      [{ ...standardStriker, targetId: tank.id }, tank]
    );

    expect(scytheAfterStd.velocity.x).toBeGreaterThan(60);
    expect(scytheAfterRam.velocity.x).toBeGreaterThan(scytheAfterStd.velocity.x * 1.5);
    expect(tankAfterStd.velocity.x).toBeGreaterThan(30);
    expect(tankAfterStd.velocity.x).toBeLessThan(scytheAfterStd.velocity.x);
  });

  /**
   * WHY: Bays 1-5 / Tiers I-IV deterministic simulation sweep verifies crisp pacing, distinct
   * lightweight Shuriken/Dagger vs heavy Sphere performance, and clean battle termination.
   */
  it('completes Bays 1-5 / Tiers I-IV TTK sweep across lightweight and heavy builds cleanly', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);

    interface Scenario {
      label: string;
      bays: number;
      difficulty: MissionDifficulty;
      enemyTypeId: string;
      duration: number;
      build: 'STARTER_SHURIKEN' | 'LIGHT_SHURIKEN' | 'LIGHT_DAGGER' | 'HEAVY_SPHERE' | 'NEUTRONIUM_SPHERE';
    }

    const scenarios: Scenario[] = [
      { label: 'Bay1 Tier1 Starter Shuriken vs Scythe', bays: 1, difficulty: 'Tier I (Low)', enemyTypeId: 'SCYTHE_DRONE', duration: 60, build: 'STARTER_SHURIKEN' },
      { label: 'Bay1 Tier1 Starter Shuriken vs Guardian', bays: 1, difficulty: 'Tier I (Low)', enemyTypeId: 'GUARDIAN_UNIT', duration: 60, build: 'STARTER_SHURIKEN' },
      { label: 'Bay1 Tier1 Light Dagger vs Scythe', bays: 1, difficulty: 'Tier I (Low)', enemyTypeId: 'SCYTHE_DRONE', duration: 60, build: 'LIGHT_DAGGER' },
      { label: 'Bay1 Tier1 Heavy Sphere vs Guardian', bays: 1, difficulty: 'Tier I (Low)', enemyTypeId: 'GUARDIAN_UNIT', duration: 60, build: 'HEAVY_SPHERE' },
      { label: 'Bay2 Tier2 Light Shuriken vs Guardian', bays: 2, difficulty: 'Tier II (Moderate)', enemyTypeId: 'GUARDIAN_UNIT', duration: 90, build: 'LIGHT_SHURIKEN' },
      { label: 'Bay2 Tier2 Light Dagger vs Scythe', bays: 2, difficulty: 'Tier II (Moderate)', enemyTypeId: 'SCYTHE_DRONE', duration: 90, build: 'LIGHT_DAGGER' },
      { label: 'Bay2 Tier2 Heavy Sphere vs Phalanx', bays: 2, difficulty: 'Tier II (Moderate)', enemyTypeId: 'PHALANX_TANK', duration: 90, build: 'HEAVY_SPHERE' },
      { label: 'Bay3 Tier3 Light Shuriken vs Guardian', bays: 3, difficulty: 'Tier III (High)', enemyTypeId: 'GUARDIAN_UNIT', duration: 120, build: 'LIGHT_SHURIKEN' },
      { label: 'Bay3 Tier3 Light Dagger vs EMP Warden', bays: 3, difficulty: 'Tier III (High)', enemyTypeId: 'EMP_WARDEN', duration: 120, build: 'LIGHT_DAGGER' },
      { label: 'Bay3 Tier3 Heavy Sphere vs Phalanx', bays: 3, difficulty: 'Tier III (High)', enemyTypeId: 'PHALANX_TANK', duration: 120, build: 'HEAVY_SPHERE' },
      { label: 'Bay4 Tier3 Light Shuriken vs Phalanx', bays: 4, difficulty: 'Tier III (High)', enemyTypeId: 'PHALANX_TANK', duration: 120, build: 'LIGHT_SHURIKEN' },
      { label: 'Bay4 Tier3 Neutronium Sphere vs Phalanx', bays: 4, difficulty: 'Tier III (High)', enemyTypeId: 'PHALANX_TANK', duration: 120, build: 'NEUTRONIUM_SPHERE' },
      { label: 'Bay5 Tier4 Light Shuriken vs Guardian', bays: 5, difficulty: 'Tier IV (Extreme)', enemyTypeId: 'GUARDIAN_UNIT', duration: 150, build: 'LIGHT_SHURIKEN' },
      { label: 'Bay5 Tier4 Light Dagger vs EMP Warden', bays: 5, difficulty: 'Tier IV (Extreme)', enemyTypeId: 'EMP_WARDEN', duration: 150, build: 'LIGHT_DAGGER' },
      { label: 'Bay5 Tier4 Neutronium Sphere vs Phalanx', bays: 5, difficulty: 'Tier IV (Extreme)', enemyTypeId: 'PHALANX_TANK', duration: 150, build: 'NEUTRONIUM_SPHERE' }
    ];

    const origRandom = Math.random;

    try {
      for (let sIdx = 0; sIdx < scenarios.length; sIdx++) {
        const sc = scenarios[sIdx];
        Math.random = createSeededRandom(1337 + sIdx * 97);

        const squad: Shuriken[] = [];
        for (let b = 1; b <= sc.bays; b++) {
          const isMaster = sc.bays >= 2 && b === 1;
          const isSlave = sc.bays >= 2 && b > 1;
          if (sc.build === 'STARTER_SHURIKEN') {
            squad.push(
              buildDrone(b, {
                engineId: 'eng-drifter',
                hullId: 'hull-scrap',
                formId: 'form-shuriken',
                bladeId: 'blade-edge'
              })
            );
          } else if (sc.build === 'LIGHT_SHURIKEN') {
            squad.push(
              buildDrone(b, {
                engineId: sc.bays >= 4 ? 'eng-screamer' : 'eng-ghost',
                hullId: sc.bays >= 3 ? 'hull-durasteel' : 'hull-carbon',
                formId: 'form-shuriken',
                bladeId: sc.bays >= 4 ? 'blade-energy' : 'blade-vibro',
                cellId: 'cell-voltiac',
                reactorId: sc.bays >= 4 ? 'react-antimatter' : 'react-fusion',
                sensorId: 'sens-thermal',
                procId: sc.bays >= 3 ? 'proc-cortex' : 'proc-abacus',
                shieldId: 'shield-basic',
                semiAiId: isMaster ? 'semi-guardian' : null,
                role: isMaster ? 'MASTER' : isSlave ? 'SLAVE' : 'SOLO',
                masterId: isSlave ? 'shuriken-01' : undefined
              })
            );
          } else if (sc.build === 'LIGHT_DAGGER') {
            squad.push(
              buildDrone(b, {
                engineId: sc.bays >= 3 ? 'eng-screamer' : 'eng-drifter',
                hullId: sc.bays >= 3 ? 'hull-durasteel' : 'hull-carbon',
                formId: 'form-dagger',
                bladeId: sc.bays >= 3 ? 'blade-energy' : 'blade-vibro',
                cellId: 'cell-voltiac',
                reactorId: sc.bays >= 3 ? 'react-antimatter' : 'react-fusion',
                sensorId: 'sens-thermal',
                procId: 'proc-cortex',
                shieldId: 'shield-basic',
                semiAiId: isMaster ? 'semi-feral' : null,
                role: isMaster ? 'MASTER' : isSlave ? 'SLAVE' : 'SOLO',
                masterId: isSlave ? 'shuriken-01' : undefined
              })
            );
          } else if (sc.build === 'HEAVY_SPHERE') {
            squad.push(
              buildDrone(b, {
                engineId: 'eng-drifter',
                hullId: 'hull-durasteel',
                formId: 'form-sphere',
                bladeId: 'blade-hammer',
                cellId: 'cell-voltiac',
                reactorId: 'react-fusion',
                sensorId: 'sens-thermal',
                procId: 'proc-cortex',
                shieldId: 'shield-basic',
                semiAiId: isMaster ? 'semi-guardian' : null,
                role: isMaster ? 'MASTER' : isSlave ? 'SLAVE' : 'SOLO',
                masterId: isSlave ? 'shuriken-01' : undefined
              })
            );
          } else {
            squad.push(
              buildDrone(b, {
                engineId: 'eng-hauler',
                hullId: 'hull-neutronium',
                formId: 'form-sphere',
                bladeId: 'blade-hammer',
                cellId: 'cell-voltiac',
                reactorId: 'react-antimatter',
                sensorId: 'sens-thermal',
                procId: 'proc-omni',
                shieldId: 'shield-basic',
                semiAiId: isMaster ? 'semi-guardian' : null,
                role: isMaster ? 'MASTER' : isSlave ? 'SLAVE' : 'SOLO',
                masterId: isSlave ? 'shuriken-01' : undefined
              })
            );
          }
        }

        const routines =
          sc.build === 'HEAVY_SPHERE' || sc.build === 'NEUTRONIUM_SPHERE'
            ? makeRoutines(['act_kinetic_ram', 'act_shield_flare'])
            : createDefaultRoutines();

        const spacing = 120;
        const startX = 400 - ((squad.length - 1) * spacing) / 2;
        const playerEntities: CombatEntity[] = squad.map((drone, index) =>
          statsService.createPlayerCombatEntity(drone, routines, { x: startX + index * spacing, y: 720 }, squad)
        );

        const mission = makeMission(sc.difficulty, sc.enemyTypeId, sc.duration);
        engine.initializeEncounter(playerEntities, mission, 0, ARENA_OBSTACLES);

        let peakSpeed = 0;
        const dt = 1 / 60;
        const maxSteps = 60 * 240;
        for (let step = 0; step < maxSteps && !store.isFinished(); step++) {
          engine.updateTick(dt);
          for (const e of store.entities()) {
            if (e.type === 'PLAYER' && e.stats.speed > peakSpeed) {
              peakSpeed = e.stats.speed;
            }
          }
        }

        const survivors = store.entities().filter((e) => e.type === 'PLAYER' && e.stats.hp > 0).length;
        expect(store.isFinished()).toBe(true);
        if (sc.label === 'Bay1 Tier1 Starter Shuriken vs Scythe') {
          expect(store.success()).toBe(true);
          expect(store.timeElapsed()).toBeLessThan(20);
          expect(peakSpeed).toBeGreaterThan(340); // Hit & Run 1.25x > 1.0x Drifter
        }
        if (sc.label === 'Bay2 Tier2 Heavy Sphere vs Phalanx') {
          expect(store.success()).toBe(true);
          expect(store.timeElapsed()).toBeLessThan(25);
          expect(peakSpeed).toBeGreaterThan(238); // Kinetic Ram 1.35x > 1.0x Sphere
        }
        if (sc.label === 'Bay5 Tier4 Neutronium Sphere vs Phalanx') {
          expect(store.success()).toBe(true);
          // WHY 60: Sphere damage dropped from 2.0x to 1.2x (core_mechanics.md Section 2.D), so this
          // squad needs more hits per Phalanx and one measured clear took 51 s. The check guards against a stall.
          expect(store.timeElapsed()).toBeLessThan(60);
          expect(survivors).toBeGreaterThan(0);
        }
      }
    } finally {
      Math.random = origRandom;
    }
  }, 30000);

  /**
   * WHY: Enemy hit-recoil must displace moving/kiting targets during the 0.18s overspeed window
   * while 2-pass Circle-vs-AABB collision keeps struck enemies out of solid monoliths.
   */
  it('displaces moving enemies on recoil without pushing them into AABB obstacles', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);
    const collisionResolver = TestBed.inject(CollisionResolverService);
    const physics = TestBed.inject(MovementPhysicsService);
    const origRandom = Math.random;

    try {
      Math.random = () => 0.99;

      // 1. Moving Phalanx Tank struck from behind must visibly displace beyond maxSpeed on next tick
      const drone = buildDrone(1, {
        engineId: 'eng-drifter',
        hullId: 'hull-scrap',
        formId: 'form-shuriken',
        bladeId: 'blade-hammer'
      });
      const striker: CombatEntity = {
        ...statsService.createPlayerCombatEntity(drone, [], { x: 380, y: 400 }),
        state: 'STRIKING',
        targetId: 'enemy-tank',
        velocity: { x: 459, y: 0 },
        activeGambit: { actionId: 'act_kinetic_ram', remainingDuration: 1.0 }
      };
      const tankBase = statsService.createEnemyCombatEntity(
        makeMission('Tier I (Low)', 'PHALANX_TANK', 60),
        0,
        { x: 400, y: 400 },
        'PHALANX_TANK'
      );
      const movingTank: CombatEntity = {
        ...tankBase,
        id: 'enemy-tank',
        state: 'SHOOTING',
        velocity: { x: tankBase.stats.maxSpeed, y: 0 }
      };

      const [, struckTank] = collisionResolver.resolveStrikes(
        [striker, movingTank],
        [striker, movingTank]
      );
      const nextStruck = physics.applyKinematics(struckTank, { x: 140, y: 0 }, { x: 140, y: 0 }, 1 / 60);
      const nextBaseline = physics.applyKinematics(movingTank, { x: 140, y: 0 }, { x: 140, y: 0 }, 1 / 60);
      expect(nextStruck.position.x - nextBaseline.position.x).toBeGreaterThan(1.0);

      // 2. EMP Warden struck into wall-1 must stay strictly outside the solid AABB obstacle
      const wall: AABB = { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 };
      const wardenBase = statsService.createEnemyCombatEntity(
        makeMission('Tier III (High)', 'EMP_WARDEN', 60),
        0,
        { x: 400, y: 278 },
        'EMP_WARDEN'
      );
      const warden: CombatEntity = {
        ...wardenBase,
        state: 'SHOOTING',
        velocity: { x: 0, y: 0 },
        stats: { ...wardenBase.stats, hp: 5000, maxHp: 5000, shields: 0 }
      };
      const downwardStriker: CombatEntity = {
        ...statsService.createPlayerCombatEntity(drone, makeRoutines(['act_kinetic_ram']), { x: 400, y: 245 }),
        state: 'STRIKING',
        targetId: warden.id,
        velocity: { x: 0, y: 459 },
        activeGambit: { actionId: 'act_kinetic_ram', remainingDuration: 1.5 }
      };

      store.reset();
      store.setObstacles([wall]);
      store.setWaveState({ currentWave: 1, totalWaves: 1, waveTransitionTimer: 0, wavesCleared: 0 });
      store.setEntities([downwardStriker, warden]);

      for (let tick = 0; tick < 90; tick++) {
        engine.updateTick(1 / 60);
        const curr = store.entities().find((e) => e.id === warden.id)!;
        expect(curr.position.y).toBeLessThanOrEqual(wall.y - curr.radius + 0.01);
      }
    } finally {
      Math.random = origRandom;
    }
  });

  /**
   * WHY: Uncapped Gambit speed bursts (up to 939.6 u/s = 15.66u/tick) must promote PURSUING ->
   * STRIKING after kinematic integration instead of stepping over MELEE_RANGE_BUFFER into a Glancing Blow.
   */
  it('promotes high-speed Kinetic Ram charges across MELEE_RANGE_BUFFER without downgrading to Glancing Blow', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);
    const origRandom = Math.random;

    try {
      Math.random = () => 0.99;
      const fastDrone = buildDrone(1, {
        engineId: 'eng-screamer',
        hullId: 'hull-scrap',
        formId: 'form-dagger',
        bladeId: 'blade-hammer'
      });
      const basePlayer = statsService.createPlayerCombatEntity(
        fastDrone,
        makeRoutines(['act_kinetic_ram']),
        { x: 360.5, y: 400 }
      );
      const scytheBase = statsService.createEnemyCombatEntity(
        makeMission('Tier I (Low)', 'SCYTHE_DRONE', 60),
        0,
        { x: 400, y: 400 },
        'SCYTHE_DRONE'
      );
      const stationaryEnemy: CombatEntity = {
        ...scytheBase,
        state: 'PATROLLING',
        velocity: { x: 0, y: 0 },
        stats: { ...scytheBase.stats, hp: 500, maxHp: 500, maxSpeed: 0, evasionRate: 0 }
      };
      const chargingPlayer: CombatEntity = {
        ...basePlayer,
        state: 'PURSUING',
        targetId: stationaryEnemy.id,
        velocity: { x: basePlayer.stats.maxSpeed * 1.35, y: 0 },
        activeGambit: { actionId: 'act_kinetic_ram', remainingDuration: 1.5 }
      };

      store.reset();
      store.setObstacles([]);
      store.setWaveState({ currentWave: 1, totalWaves: 1, waveTransitionTimer: 0, wavesCleared: 0 });
      store.setEntities([chargingPlayer, stationaryEnemy]);

      engine.updateTick(1 / 60);

      const combatLogs = store.logs();
      const afterEnemy = store.entities().find((e) => e.id === stationaryEnemy.id)!;
      expect(combatLogs.some((line) => line.includes('glancing blow'))).toBe(false);
      expect(combatLogs.some((line) => line.includes('hit Zenith'))).toBe(true);
      expect(afterEnemy.velocity.x).toBeGreaterThan(100);
    } finally {
      Math.random = origRandom;
    }
  });

  /**
   * WHY: act_intercept_target must yield to ORBITING and obey STRIKE_COOLDOWN (0.45s) so a
   * starter Shuriken cannot machine-gun a Heavy Armor Phalanx Tank at 60 strikes/sec.
   */
  it('enforces STRIKE_COOLDOWN and ORBITING yield during act_intercept_target combat', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);
    const origRandom = Math.random;

    try {
      Math.random = createSeededRandom(42);
      const starter = buildDrone(1, {
        engineId: 'eng-drifter',
        hullId: 'hull-scrap',
        formId: 'form-shuriken',
        bladeId: 'blade-edge'
      });
      const starterEnt = statsService.createPlayerCombatEntity(
        starter,
        makeRoutines(['act_intercept_target']),
        { x: 400, y: 720 }
      );
      engine.initializeEncounter(
        [starterEnt],
        makeMission('Tier I (Low)', 'PHALANX_TANK', 60),
        0,
        ARENA_OBSTACLES
      );

      let lastSeq = 0;
      const hitTimes: number[] = [];
      for (let step = 0; step < 60 * 30 && !store.isFinished(); step++) {
        engine.updateTick(1 / 60);
        for (const ev of store.combatEvents()) {
          if (ev.seq <= lastSeq) continue;
          lastSeq = ev.seq;
          if (ev.type === 'HIT' && ev.targetType === 'ENEMY') {
            hitTimes.push(store.timeElapsed());
          }
        }
      }

      expect(hitTimes.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < hitTimes.length; i++) {
        expect(hitTimes[i] - hitTimes[i - 1]).toBeGreaterThanOrEqual(
          COMBAT_CONFIG.AI_TIMINGS.STRIKE_COOLDOWN - 0.02
        );
      }
    } finally {
      Math.random = origRandom;
    }
  });
  /**
   * WHY: The swept collision fix only works if MovementPhysicsService forwards the pre-step position
   * to resolveCircleObstacles. A 900 u/s step at the 0.05s frame clamp moves 45 units; without the
   * sweep the discrete resolver ejects the entity through the far side of a 60-unit wall. This locks
   * the call site for high-speed Gambit bursts and enemy hit-recoil overspeed.
   */
  it('forwards the pre-step position so a 45-unit step stops on the near face of a wall', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const physics = TestBed.inject(MovementPhysicsService);
    const wall: AABB = { id: 'wall-1', x: 300, y: 300, width: 200, height: 60, zHeight: 50 };
    const scytheBase = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'SCYTHE_DRONE', 60),
      0,
      { x: 400, y: 300 },
      'SCYTHE_DRONE'
    );
    const recoilingScythe: CombatEntity = {
      ...scytheBase,
      position: { x: 400, y: wall.y - scytheBase.radius },
      velocity: { x: 0, y: 900 },
      recoilTimer: COMBAT_CONFIG.PHYSICS.ENEMY_HIT_RECOIL_DURATION
    };

    const next = physics.applyKinematics(
      recoilingScythe,
      { x: 0, y: 900 },
      { x: 0, y: 900 },
      0.05,
      [wall]
    );

    expect(next.position.y).toBeLessThanOrEqual(wall.y - scytheBase.radius + 0.01);
    expect(next.velocity.y).toBeLessThan(0);
  });

  /**
   * WHY: Circle-vs-circle separation pushes can be large (up to half the radii sum). A heavy unit
   * landing on a drone resting on thin cover pushes it past the cover midpoint; without the
   * pre-push position forwarded to the sweep, the discrete resolver pops it out the far side.
   */
  it('keeps separation pushes from shoving an entity through thin cover', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const collisionResolver = TestBed.inject(CollisionResolverService);
    const thinWall: AABB = { id: 'thin', x: 300, y: 300, width: 200, height: 10, zHeight: 50 };
    const scytheBase = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'SCYTHE_DRONE', 60),
      0,
      { x: 400, y: 300 },
      'SCYTHE_DRONE'
    );
    const tankBase = statsService.createEnemyCombatEntity(
      makeMission('Tier I (Low)', 'PHALANX_TANK', 60),
      0,
      { x: 400, y: 300 },
      'PHALANX_TANK'
    );
    const restingScythe: CombatEntity = {
      ...scytheBase,
      id: 'scythe',
      position: { x: 400, y: thinWall.y - scytheBase.radius },
      velocity: { x: 0, y: 0 }
    };
    const landingTank: CombatEntity = {
      ...tankBase,
      id: 'tank',
      position: { x: 400, y: thinWall.y - scytheBase.radius - 1 },
      velocity: { x: 0, y: 0 }
    };
    // Push depth must exceed half the wall thickness for the legacy discrete path to tunnel
    const pushDepth = (scytheBase.radius + tankBase.radius - 1) / 2;
    expect(pushDepth).toBeGreaterThan(scytheBase.radius + thinWall.height / 2);

    const [scytheAfter] = collisionResolver.resolvePhysicalCollisions(
      [restingScythe, landingTank],
      [restingScythe, landingTank],
      [thinWall]
    );

    expect(scytheAfter.position.y).toBeLessThan(thinWall.y);
  });

  /**
   * WHY: Procedural layouts (core_mechanics.md Section 8.16) only help if real encounters play out on
   * them. Across every skeleton, symmetry mode, density band, and a compound-heavy dense layout, a
   * full squad vs Phalanx Tanks (the largest radius) must finish, land hits, and never leave a unit
   * embedded in cover, including at the seams between touching compound boxes.
   */
  it('plays full encounters across skeletons, symmetries, densities, and compound cover without embedding', () => {
    const statsService = TestBed.inject(ShurikenStatsService);
    const engine = TestBed.inject(CombatEngineService);
    const store = TestBed.inject(CombatStore);
    const origRandom = Math.random;

    // Pick seeds until every skeleton, symmetry mode, and density band has been played, plus a
    // dense layout with several compound pieces (L/T walls, clusters, stairs).
    const selectedLayouts: ArenaLayout[] = [];
    const uncovered = new Set<string>([
      ...ARENA_TEMPLATE_ORDER,
      'MIRROR_X',
      'ROTATIONAL',
      'NONE',
      'SPARSE',
      'MEDIUM',
      'DENSE',
      'COMPOUND_HEAVY'
    ]);
    for (let seed = 1; uncovered.size > 0 && seed < 5000; seed++) {
      const layout = generateArenaLayout(seed);
      const compoundCount = layout.pieces.filter((piece) => piece.length > 1).length;
      const keys: string[] = [layout.templateId, layout.symmetry, layout.density];
      if (layout.density === 'DENSE' && compoundCount >= 3) keys.push('COMPOUND_HEAVY');
      if (keys.some((key) => uncovered.has(key))) {
        keys.forEach((key) => uncovered.delete(key));
        selectedLayouts.push(layout);
      }
    }
    expect(uncovered.size).toBe(0);
    const layoutsByTemplate = selectedLayouts.map((layout) => [layout.templateId, layout] as const);

    try {
      for (const [templateId, layout] of layoutsByTemplate) {
        Math.random = createSeededRandom(layout.seed);
        const squad = [1, 2, 3].map((bay) =>
          buildDrone(bay, {
            engineId: 'eng-ghost',
            hullId: 'hull-durasteel',
            formId: 'form-shuriken',
            bladeId: 'blade-vibro',
            cellId: 'cell-voltiac',
            reactorId: 'react-fusion',
            sensorId: 'sens-thermal',
            procId: 'proc-cortex',
            shieldId: 'shield-basic'
          })
        );
        const playerEntities = squad.map((drone, index) =>
          statsService.createPlayerCombatEntity(
            drone,
            createDefaultRoutines(),
            { x: 280 + index * 120, y: 720 },
            squad
          )
        );
        engine.initializeEncounter(
          playerEntities,
          makeMission('Tier II (Moderate)', 'PHALANX_TANK', 90),
          0,
          layout.obstacles
        );

        let deepestPenetration = 0;
        let lastSeq = 0;
        let enemyHits = 0;
        for (let step = 0; step < 60 * 240 && !store.isFinished(); step++) {
          engine.updateTick(1 / 60);
          for (const ev of store.combatEvents()) {
            if (ev.seq <= lastSeq) continue;
            lastSeq = ev.seq;
            if (ev.type === 'HIT' && ev.targetType === 'ENEMY') enemyHits++;
          }
          for (const entity of store.entities()) {
            if (entity.stats.hp <= 0 || entity.state === 'WITHDRAWN') continue;
            // Live list: broken Destructible Cover (Sec 8.16.10) is open floor, not something to embed in.
            for (const obstacle of store.obstacles()) {
              if (entity.z >= obstacle.zHeight) continue;
              const nearestX = Math.max(obstacle.x, Math.min(entity.position.x, obstacle.x + obstacle.width));
              const nearestY = Math.max(obstacle.y, Math.min(entity.position.y, obstacle.y + obstacle.height));
              const penetration =
                entity.radius - Math.hypot(entity.position.x - nearestX, entity.position.y - nearestY);
              deepestPenetration = Math.max(deepestPenetration, penetration);
            }
          }
        }

        expect(store.isFinished(), `${templateId} seed ${layout.seed} finished`).toBe(true);
        expect(enemyHits, `${templateId} seed ${layout.seed} landed hits`).toBeGreaterThan(0);
        expect(deepestPenetration, `${templateId} seed ${layout.seed} penetration`).toBeLessThan(1);
      }
    } finally {
      Math.random = origRandom;
    }
  }, 180_000);
});
