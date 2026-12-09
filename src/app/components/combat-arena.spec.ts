import { TestBed } from '@angular/core/testing';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ARENA_DENSITY_LABELS, ARENA_TEMPLATE_LABELS } from '../constants/arena-layout-config';
import { describeHazardCounts } from '../utils/arena-hazard.utils';
import { DEFAULT_SHURIKEN } from '../data/hardware-inventory.data';
import { CombatEntity } from '../models/combat-model';
import { MissionContract } from '../models/mission-model';
import { ArenaRenderFrame, UnitVisualRig } from '../models/visual-rig-model';
import { ArenaVfxService } from '../services/arena-vfx.service';
import { CollisionResolverService } from '../services/collision-resolver.service';
import { CombatAudioService } from '../services/combat-audio.service';
import { CombatEngineService } from '../services/combat-engine.service';
import { CombatStore } from '../services/combat-store';
import { ThreeArenaRendererService } from '../services/three-arena-renderer.service';
import { UnitMeshFactoryService } from '../services/unit-mesh-factory.service';
import { deriveArenaSeed, generateArenaLayout } from '../utils/arena-layout.utils';
import { CombatArenaComponent } from './combat-arena';

interface TestableCombatArena {
  gameLoop: (timestamp: number) => void;
}

function makePlayer(overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id: 'shuriken-01',
    name: 'Rogue_Unit_01',
    type: 'PLAYER',
    position: { x: 400, y: 400 },
    z: 25,
    velocity: { x: 340, y: 0 },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 50,
      maxShields: 50,
      armorValue: 5,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 10,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 4,
      energyDrain: 3,
      speed: 340,
      maxSpeed: 340,
      acceleration: 620,
      weight: 50,
      baseDamage: 20,
      damageType: 'KINETIC',
      critChance: 0,
      critMultiplier: 1.5,
      sensorRange: 300
    },
    state: 'PURSUING',
    squadRole: 'SOLO',
    gambits: [],
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 12,
    color: '#06b6d4',
    hitFlash: 0,
    visual: {
      entityType: 'PLAYER',
      formShape: 'shuriken',
      hullTier: 1,
      damageType: 'KINETIC',
      squadRole: 'SOLO',
      hasShieldCap: true,
      radius: 12,
      baseColor: '#06b6d4'
    },
    ...overrides
  };
}

function makeEnemy(overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id: 'enemy-01',
    name: 'Guardian',
    type: 'ENEMY',
    archetype: 'GUARDIAN_UNIT',
    position: { x: 410, y: 400 },
    z: 14,
    velocity: { x: 0, y: 0 },
    rotation: Math.PI,
    stats: {
      hp: 300,
      maxHp: 300,
      shields: 0,
      maxShields: 0,
      armorValue: 0,
      armorType: 'UNARMORED',
      evasionRate: 0,
      stealthValue: 0,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 0,
      energyDrain: 0,
      speed: 0,
      maxSpeed: 120,
      acceleration: 200,
      weight: 100,
      baseDamage: 10,
      damageType: 'ENERGY',
      critChance: 0,
      critMultiplier: 1.5,
      sensorRange: 300
    },
    state: 'PATROLLING',
    gambits: [],
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 18,
    color: '#ef4444',
    hitFlash: 0,
    ...overrides
  };
}

describe('CombatArenaComponent (Hit-Stop, Pause & Glancing Blow Lifecycle)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /**
   * WHY: Pausing during active hit-stop and strike VFX must freeze hit-stop timers, slash-arcs,
   * and velocity ribbon trails rather than draining them while paused.
   */
  it('freezes hit-stop timers, slash-arcs, and velocity ribbon trails while paused', () => {
    const vfx = new ArenaVfxService();
    const factory = new UnitMeshFactoryService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);

    const player = makePlayer({ position: { x: 200, y: 400 }, velocity: { x: 340, y: 0 } });
    const rig = factory.createUnitRig(THREE, player.visual!);
    const rigs = new Map<string, UnitVisualRig>([['shuriken-01', rig]]);

    for (let i = 0; i < 18; i++) {
      const moved: CombatEntity = { ...player, position: { x: 200 + i * 6, y: 400 } };
      factory.animateUnitRig(rig, moved, 0.016, i * 0.016);
      vfx.update([moved], rigs, [], 0.016, i * 0.016);
    }

    const rendererMock = {
      init: vi.fn().mockResolvedValue(false),
      resize: vi.fn(),
      dispose: vi.fn(),
      resetSession: vi.fn(),
      projectSimToViewport: vi.fn().mockReturnValue(null),
      renderFrame: vi.fn((frame: ArenaRenderFrame) => {
        for (const e of frame.entities) {
          const r = rigs.get(e.id);
          if (r) factory.animateUnitRig(r, e, frame.deltaTime, frame.timeElapsed);
        }
        vfx.update(frame.entities, rigs, frame.combatEvents ?? [], frame.deltaTime, frame.timeElapsed);
      })
    };
    const audioMock = { processEvents: vi.fn(), resetSession: vi.fn() };
    let tickCount = 0;

    TestBed.configureTestingModule({
      imports: [CombatArenaComponent],
      providers: [
        { provide: ThreeArenaRendererService, useValue: rendererMock },
        { provide: CombatAudioService, useValue: audioMock }
      ]
    });

    const store = TestBed.inject(CombatStore);
    store.reset();
    store.setEntities([{ ...player, position: { x: 308, y: 400 } }]);

    const engine = TestBed.inject(CombatEngineService);
    vi.spyOn(engine, 'updateTick').mockImplementation((dt: number) => {
      if (store.isPaused() || store.isFinished()) return;
      tickCount++;
      store.setDeltaTime(dt);
      if (tickCount === 1) {
        store.emitCombatEvent({
          type: 'HIT',
          x: 320,
          y: 400,
          z: 25,
          vx: 340,
          vy: 0,
          damageType: 'KINETIC',
          totalDamage: 60,
          isCrit: true,
          isKineticRam: false,
          isMelee: true,
          shieldAbsorbed: false,
          shieldBroke: false,
          targetType: 'ENEMY'
        });
      }
    });
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    const fixture = TestBed.createComponent(CombatArenaComponent);
    const arena = fixture.componentInstance as unknown as TestableCombatArena;

    arena.gameLoop(1000);
    expect(tickCount).toBe(1);
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    store.setPaused(true);
    for (let f = 1; f <= 20; f++) {
      arena.gameLoop(1000 + f * 16);
    }

    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);
    const trailMesh = group.children.find(
      (c) => c instanceof THREE.Mesh && c.name === 'vfx-trail'
    ) as THREE.Mesh;
    const posAttr = trailMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let maxSpan = 0;
    for (let i = 0; i < trailMesh.geometry.drawRange.count; i++) {
      maxSpan = Math.max(
        maxSpan,
        Math.hypot(posAttr.getX(i) - posAttr.getX(0), posAttr.getZ(i) - posAttr.getZ(0))
      );
    }
    expect(maxSpan).toBeGreaterThan(50);

    // Resuming preserves the armed hit-stop on frame 1
    store.setPaused(false);
    arena.gameLoop(1000 + 21 * 16);
    expect(tickCount).toBe(1);

    vfx.dispose();
    rig.dispose();
  });

  /**
   * WHY: At 2X speed, hit-stop must arm immediately after step 0 emits a crit/Kinetic Ram
   * so step 1 is frozen rather than advancing past the impact frame.
   */
  it('halts step 1 on a 2X frame when step 0 emits a crit/Kinetic Ram hit-stop event', () => {
    const rendererMock = {
      init: vi.fn().mockResolvedValue(false),
      resize: vi.fn(),
      dispose: vi.fn(),
      resetSession: vi.fn(),
      projectSimToViewport: vi.fn().mockReturnValue(null),
      renderFrame: vi.fn()
    };
    const audioMock = { processEvents: vi.fn(), resetSession: vi.fn() };

    TestBed.configureTestingModule({
      imports: [CombatArenaComponent],
      providers: [
        { provide: ThreeArenaRendererService, useValue: rendererMock },
        { provide: CombatAudioService, useValue: audioMock }
      ]
    });

    const store = TestBed.inject(CombatStore);
    store.reset();
    store.setSimulationSpeed(2);

    const engine = TestBed.inject(CombatEngineService);
    let ticksExecuted = 0;
    vi.spyOn(engine, 'updateTick').mockImplementation((dt: number) => {
      ticksExecuted++;
      store.setDeltaTime(dt);
      if (ticksExecuted === 1) {
        store.emitCombatEvent({
          type: 'HIT',
          x: 400,
          y: 400,
          z: 25,
          vx: 400,
          vy: 0,
          damageType: 'KINETIC',
          totalDamage: 90,
          isCrit: true,
          isKineticRam: true,
          isMelee: true,
          shieldAbsorbed: false,
          shieldBroke: false,
          targetType: 'ENEMY'
        });
      }
    });
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    const fixture = TestBed.createComponent(CombatArenaComponent);
    const arena = fixture.componentInstance as unknown as TestableCombatArena;

    arena.gameLoop(1000);
    expect(ticksExecuted).toBe(1);
  });

  /**
   * WHY: Low-speed Glancing Blows (state !== STRIKING) must never emit isKineticRam=true,
   * trigger 35ms micro hit-stop, or fire heavy Kinetic Ram screenshake.
   */
  it('does not trigger hit-stop or Kinetic Ram VFX on low-speed Glancing Blows', () => {
    const rendererMock = {
      init: vi.fn().mockResolvedValue(false),
      resize: vi.fn(),
      dispose: vi.fn(),
      resetSession: vi.fn(),
      projectSimToViewport: vi.fn().mockReturnValue(null),
      renderFrame: vi.fn()
    };
    const audioMock = { processEvents: vi.fn(), resetSession: vi.fn() };

    TestBed.configureTestingModule({
      imports: [CombatArenaComponent],
      providers: [
        { provide: ThreeArenaRendererService, useValue: rendererMock },
        { provide: CombatAudioService, useValue: audioMock }
      ]
    });

    const store = TestBed.inject(CombatStore);
    const resolver = TestBed.inject(CollisionResolverService);
    const engine = TestBed.inject(CombatEngineService);
    store.reset();

    const lowSpeedPlayer = makePlayer({
      position: { x: 400, y: 400 },
      velocity: { x: 20, y: 0 },
      state: 'PURSUING',
      activeGambit: { actionId: 'act_kinetic_ram', remainingDuration: 1.5 }
    });
    const enemy = makeEnemy({ position: { x: 415, y: 400 } });

    let engineTicks = 0;
    vi.spyOn(engine, 'updateTick').mockImplementation((dt: number) => {
      engineTicks++;
      store.setDeltaTime(dt);
      if (engineTicks === 1) {
        resolver.resolvePhysicalCollisions([lowSpeedPlayer, enemy], [lowSpeedPlayer, enemy]);
      }
    });
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    const fixture = TestBed.createComponent(CombatArenaComponent);
    const arena = fixture.componentInstance as unknown as TestableCombatArena;

    arena.gameLoop(1000);
    arena.gameLoop(1016);

    const events = store.combatEvents();
    const hitEvent = events.find((e) => e.type === 'HIT');
    expect(hitEvent).toBeDefined();
    expect(hitEvent?.type === 'HIT' && hitEvent.isKineticRam).toBe(false);
    expect(engineTicks).toBe(2);

    const vfx = new ArenaVfxService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);
    vfx.update([lowSpeedPlayer, enemy], new Map(), events, 0.001, 0.1);
    expect(vfx.getDiagnostics().shakeIntensity).toBe(0);
    vfx.dispose();
  });

  /**
   * WHY: The arena must deploy the seeded layout for the contract it was given, and tell the player
   * which template they are fighting on. A component still wired to fixed walls, or a label that
   * disagrees with the deployed cover, would make the procedural layouts invisible or misleading.
   * The dev-only re-roll must restart on a new seeded layout so variety can be reviewed quickly.
   */
  it('deploys the seeded layout for the mission and labels its template in the header', () => {
    const rendererMock = {
      init: vi.fn().mockResolvedValue(false),
      resize: vi.fn(),
      dispose: vi.fn(),
      resetSession: vi.fn(),
      projectSimToViewport: vi.fn().mockReturnValue(null),
      renderFrame: vi.fn()
    };
    TestBed.configureTestingModule({
      imports: [CombatArenaComponent],
      providers: [
        { provide: ThreeArenaRendererService, useValue: rendererMock },
        { provide: CombatAudioService, useValue: { processEvents: vi.fn(), resetSession: vi.fn() } }
      ]
    });
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation(() => 1);
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});
    const engine = TestBed.inject(CombatEngineService);
    const initializeSpy = vi.spyOn(engine, 'initializeEncounter').mockImplementation(() => {});

    const mission: MissionContract = {
      id: 'mission-1765270000000-2',
      targetName: 'Layout Probe',
      description: 'Seeded layout wiring',
      difficulty: 'Tier I (Low)',
      durationSeconds: 60,
      expectedResistance: 'Balanced Defense',
      enemyTypeId: 'SCYTHE_DRONE',
      potentialLoot: { polymerMin: 1, polymerMax: 2, scrapMin: 1, scrapMax: 2, creditsBonus: 0 }
    };
    const expectedLayout = generateArenaLayout(deriveArenaSeed(mission.id));

    const fixture = TestBed.createComponent(CombatArenaComponent);
    fixture.componentRef.setInput('mission', mission);
    fixture.componentRef.setInput('shurikens', [{ ...DEFAULT_SHURIKEN, id: 'shuriken-01', name: 'Rogue_Unit_01' }]);
    fixture.detectChanges();

    expect(initializeSpy).toHaveBeenCalledTimes(1);
    expect(initializeSpy.mock.calls[0][3]).toEqual(expectedLayout);
    const label = fixture.nativeElement.querySelector('[data-testid="arena-layout-label"]') as HTMLElement;
    expect(label.textContent?.trim()).toBe(
      `· ${[
        `${ARENA_TEMPLATE_LABELS[expectedLayout.templateId]} layout`,
        ARENA_DENSITY_LABELS[expectedLayout.density],
        ...describeHazardCounts(expectedLayout.hazards)
      ].join(', ')}`
    );

    // Dev re-roll restarts the encounter on a different, still valid seeded layout.
    vi.spyOn(Math, 'random').mockReturnValue(0.123456);
    const rerollButton = fixture.nativeElement.querySelector('[data-testid="arena-reroll-layout"]') as HTMLButtonElement;
    rerollButton.click();
    fixture.detectChanges();
    const rerolledSeed = Math.floor(0.123456 * 2 ** 32) >>> 0;
    expect(initializeSpy).toHaveBeenCalledTimes(2);
    expect(initializeSpy.mock.calls[1][3]).toEqual(generateArenaLayout(rerolledSeed));
    expect(rerollButton.title).toBe(`Dev only. Seed ${rerolledSeed}`);
  });
});
