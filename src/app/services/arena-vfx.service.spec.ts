import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CombatEntity, CombatEvent } from '../models/combat-model';
import { UnitVisualRig } from '../models/visual-rig-model';
import { ArenaVfxService } from './arena-vfx.service';
import { UnitMeshFactoryService } from './unit-mesh-factory.service';

function makeEntity(id: string, x: number, y: number, vx: number, vy: number): CombatEntity {
  return {
    id,
    name: id,
    type: 'PLAYER',
    position: { x, y },
    z: 25,
    velocity: { x: vx, y: vy },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 50,
      maxShields: 50,
      armorValue: 2,
      armorType: 'UNARMORED',
      evasionRate: 0.05,
      stealthValue: 10,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 4,
      energyDrain: 3,
      speed: Math.hypot(vx, vy),
      maxSpeed: 230,
      acceleration: 230,
      weight: 50,
      baseDamage: 20,
      damageType: 'KINETIC',
      critChance: 0.1,
      critMultiplier: 1.5,
      sensorRange: 300
    },
    state: 'PURSUING',
    squadRole: 'MASTER',
    gambits: [],
    stateTimer: 0,
    retaliationTimer: 0,
    radius: 12,
    color: '#f59e0b',
    hitFlash: 0
  };
}

describe('ArenaVfxService', () => {
  it('spawns velocity trails, hit sparks, shield shatters, and decaying screenshake then disposes cleanly', () => {
    const vfx = new ArenaVfxService();
    const factory = new UnitMeshFactoryService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);

    const entity = makeEntity('shuriken-01', 420, 420, 210, 0);
    const rig = factory.createUnitRig(THREE, {
      entityType: 'PLAYER',
      formShape: 'shuriken',
      hullFinish: 'scrap',
      damageType: 'KINETIC',
      squadRole: 'MASTER',
      hasShieldCap: true,
      radius: 12,
      baseColor: '#f59e0b'
    });
    const rigs = new Map<string, UnitVisualRig>([['shuriken-01', rig]]);

    const events: CombatEvent[] = [
      {
        seq: 1,
        type: 'HIT',
        x: 420,
        y: 420,
        z: 25,
        vx: 200,
        vy: 0,
        damageType: 'KINETIC',
        totalDamage: 65,
        isCrit: true,
        isKineticRam: true,
        shieldAbsorbed: false,
        shieldBroke: false,
        targetType: 'ENEMY'
      },
      {
        seq: 2,
        type: 'SHIELD_BREAK',
        entityId: 'enemy-1',
        x: 420,
        y: 420,
        z: 18,
        radius: 18
      }
    ];

    const shake1 = vfx.update([entity], rigs, events, 0.016, 1.0);
    const diag1 = vfx.getDiagnostics();
    expect(diag1.activeSparks).toBeGreaterThanOrEqual(14);
    expect(diag1.activeShatters).toBe(1);
    expect(diag1.activeSlashArcs).toBe(1);
    expect(diag1.activeTrails).toBe(1);
    expect(diag1.shakeIntensity).toBeGreaterThan(0);
    expect(Math.hypot(shake1.offsetX, shake1.offsetZ)).toBeGreaterThan(0);

    // Re-passing same events does not duplicate bursts (monotonic cursor)
    vfx.update([entity], rigs, events, 0.016, 1.02);
    expect(vfx.getDiagnostics().activeShatters).toBe(1);
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    // Speed-reactive thicker luminous trail during STRIKING / active Gambit
    const normalTrailMesh = group.children.find(
      (child) => child instanceof THREE.Mesh && child.name === 'vfx-trail'
    ) as THREE.Mesh | undefined;
    expect(normalTrailMesh).toBeDefined();
    const normalOpacity = (normalTrailMesh!.material as THREE.MeshBasicMaterial).opacity;

    const strikingEntity: CombatEntity = {
      ...entity,
      position: { x: 460, y: 420 },
      velocity: { x: 425, y: 0 },
      state: 'STRIKING',
      activeGambit: { actionId: 'act_hit_and_run', remainingDuration: 1.0 }
    };
    factory.animateUnitRig(rig, strikingEntity, 0.016, 1.05);
    vfx.update([strikingEntity], rigs, events, 0.016, 1.05);
    const boostedOpacity = (normalTrailMesh!.material as THREE.MeshBasicMaterial).opacity;
    expect(boostedOpacity).toBeGreaterThan(normalOpacity);

    // Advancing past shatter/spark/slash lifetimes clears transient effects and decays shake
    for (let i = 0; i < 40; i++) {
      vfx.update([strikingEntity], rigs, events, 0.05, 1.1 + i * 0.05);
    }
    const diag2 = vfx.getDiagnostics();
    expect(diag2.activeShatters).toBe(0);
    expect(diag2.activeSlashArcs).toBe(0);
    expect(diag2.activeSparks).toBe(0);
    expect(diag2.shakeIntensity).toBe(0);

    vfx.dispose();
    rig.dispose();
    expect(group.children.length).toBe(0);
  });

  it('clears active VFX and trails on CombatStore.reset() (events=[] or seq=1 restart) and freezes on deltaTime<=0', () => {
    const vfx = new ArenaVfxService();
    const factory = new UnitMeshFactoryService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);

    const droneM1 = makeEntity('shuriken-01', 100, 100, 300, 0);
    const rig = factory.createUnitRig(THREE, {
      entityType: 'PLAYER',
      formShape: 'shuriken',
      hullFinish: 'scrap',
      damageType: 'KINETIC',
      squadRole: 'SOLO',
      hasShieldCap: true,
      radius: 12,
      baseColor: '#06b6d4'
    });
    const rigs = new Map<string, UnitVisualRig>([['shuriken-01', rig]]);

    const hitEvt: CombatEvent = {
      seq: 1,
      type: 'HIT',
      x: 100,
      y: 100,
      z: 25,
      vx: 300,
      vy: 0,
      damageType: 'KINETIC',
      totalDamage: 65,
      isCrit: true,
      isKineticRam: true,
      isMelee: true,
      shieldAbsorbed: false,
      shieldBroke: false,
      targetType: 'ENEMY'
    };

    factory.animateUnitRig(rig, droneM1, 0.016, 0.5);
    vfx.update([droneM1], rigs, [hitEvt], 0.016, 0.5);
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    // Paused frames (deltaTime = 0) freeze active slash-arcs without expiring them
    for (let i = 0; i < 20; i++) {
      vfx.update([droneM1], rigs, [hitEvt], 0, 0.5);
    }
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    // CombatStore.reset() clears events to [] -> wipes slashArcs, sparks, shake, and trail drawRange
    const droneM2 = makeEntity('shuriken-01', 400, 720, 0, -300);
    factory.animateUnitRig(rig, droneM2, 0.016, 0);
    vfx.update([droneM2], rigs, [], 0.016, 0);
    const diagAfterReset = vfx.getDiagnostics();
    expect(diagAfterReset.activeSlashArcs).toBe(0);
    expect(diagAfterReset.activeSparks).toBe(0);
    expect(diagAfterReset.shakeIntensity).toBe(0);

    const trailMesh = group.children.find(
      (c) => c instanceof THREE.Mesh && c.name === 'vfx-trail'
    ) as THREE.Mesh;
    expect(trailMesh.geometry.drawRange.count).toBe(0);

    // Fresh encounter restarting directly at seq=1 processes the new event cleanly
    const freshHit: CombatEvent = { ...hitEvt, seq: 1, x: 500, y: 500 };
    vfx.update([droneM2], rigs, [freshHit], 0.016, 0.016);
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    // Back-to-back single-event reset (seq=1 -> new object seq=1) also resets and spawns
    for (let i = 0; i < 20; i++) {
      vfx.update([droneM2], rigs, [freshHit], 0.05, 0.1 + i * 0.05);
    }
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(0);
    const nextEncounterHit: CombatEvent = { ...hitEvt, seq: 1, x: 250, y: 250 };
    vfx.update([droneM2], rigs, [nextEncounterHit], 0.016, 0.016);
    expect(vfx.getDiagnostics().activeSlashArcs).toBe(1);

    vfx.dispose();
    rig.dispose();
  });

  /**
   * WHY: The Arc Lash is hitscan, so the bolt is the only cue that tells the player which drone the
   * Warden is zapping. It must appear on the event, stay unique per event (monotonic cursor), and
   * be disposed after its 0.15s lifetime so repeated lashes never leak WebGL geometry.
   */
  /**
   * WHY: The engine is the only non-modeled part that shows in the arena, through its exhaust.
   * A Ghost (stealth) engine must leave a short, faint ribbon and a Screamer a long, bright one,
   * otherwise the visual contradicts the stealth stat the player paid for.
   */
  it('shapes the ribbon by engine exhaust preset: baffled is short and faint, overdrive long and bright', () => {
    const sampleTrail = (exhaust: 'baffled' | 'overdrive') => {
      const vfx = new ArenaVfxService();
      const factory = new UnitMeshFactoryService();
      const group = new THREE.Group();
      vfx.attach(THREE, group);
      const visual = {
        entityType: 'PLAYER' as const,
        formShape: 'shuriken' as const,
        damageType: 'SLASHING' as const,
        hasShieldCap: false,
        radius: 12,
        baseColor: '#06b6d4',
        exhaust
      };
      const rig = factory.createUnitRig(THREE, visual);
      const rigs = new Map<string, UnitVisualRig>([['drone', rig]]);
      for (let frame = 0; frame < 40; frame++) {
        const drone = { ...makeEntity('drone', 100 + frame * 5, 400, 230, 0), visual };
        factory.animateUnitRig(rig, drone, 0.016, frame * 0.016);
        vfx.update([drone], rigs, [], 0.016, frame * 0.016);
      }
      const trail = group.children.find(
        (child) => child instanceof THREE.Mesh && child.name === 'vfx-trail'
      ) as THREE.Mesh;
      const result = {
        segments: trail.geometry.drawRange.count / 6,
        opacity: (trail.material as THREE.MeshBasicMaterial).opacity
      };
      vfx.dispose();
      rig.dispose();
      return result;
    };

    const baffled = sampleTrail('baffled');
    const overdrive = sampleTrail('overdrive');
    expect(baffled.segments).toBe(ARENA_3D_CONFIG.VFX.EXHAUST_PROFILES.baffled.lengthPoints - 1);
    expect(overdrive.segments).toBe(ARENA_3D_CONFIG.VFX.EXHAUST_PROFILES.overdrive.lengthPoints - 1);
    expect(baffled.opacity).toBeLessThan(overdrive.opacity);
  });

  it('spawns one Arc Lash bolt per event and disposes it after its lifetime', () => {
    const vfx = new ArenaVfxService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);
    const events: CombatEvent[] = [
      { seq: 1, type: 'ARC_LASH', fromX: 400, fromY: 400, fromZ: 20, toX: 480, toY: 400, toZ: 25 }
    ];

    vfx.update([], new Map(), events, 0.016, 1.0);
    expect(vfx.getDiagnostics().activeLightningBolts).toBe(1);
    expect(group.children.some((child) => child instanceof THREE.Line && !(child instanceof THREE.LineSegments))).toBe(true);

    vfx.update([], new Map(), events, 0.016, 1.02);
    expect(vfx.getDiagnostics().activeLightningBolts).toBe(1);

    for (let i = 0; i < 5; i++) {
      vfx.update([], new Map(), events, 0.05, 1.05 + i * 0.05);
    }
    expect(vfx.getDiagnostics().activeLightningBolts).toBe(0);
    vfx.dispose();
  });

  /**
   * WHY: A zero-length lash (Warden overlapping its target) would divide by zero when computing the
   * bolt's lateral normal and write NaN positions into the GPU buffer.
   */
  it('builds finite bolt geometry for a zero-length Arc Lash', () => {
    const vfx = new ArenaVfxService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);
    vfx.update(
      [],
      new Map(),
      [{ seq: 1, type: 'ARC_LASH', fromX: 300, fromY: 300, fromZ: 0, toX: 300, toY: 300, toZ: 0 }],
      0.016,
      1.0
    );
    const bolt = group.children.find(
      (child) => child instanceof THREE.Line && !(child instanceof THREE.LineSegments)
    ) as THREE.Line;
    const positions = bolt.geometry.getAttribute('position').array as Float32Array;
    expect(Array.from(positions).every(Number.isFinite)).toBe(true);
    vfx.dispose();
  });
  /**
   * WHY: Broken cover vanishes from the renderer on the same frame it leaves the simulation, so the
   * shatter is the only cue the player gets (Section 8.16.10). It must spawn once per event, throw
   * debris that stays above the floor, shake the camera, and be disposed after its lifetime so a
   * long fight full of breaking crates never leaks WebGL geometry.
   */
  it('shatters broken cover into floor-bounded debris once per event and disposes it', () => {
    const vfx = new ArenaVfxService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);
    const events: CombatEvent[] = [
      {
        seq: 1,
        type: 'COVER_DESTROYED',
        obstacleId: 'crate-1',
        propKind: 'INDUSTRIAL_CRATE',
        x: 380,
        y: 380,
        width: 40,
        height: 40,
        zHeight: 44
      }
    ];

    vfx.update([], new Map(), events, 0.016, 1.0);
    expect(vfx.getDiagnostics().activeCoverDebris).toBe(1);
    expect(vfx.getDiagnostics().activeSparks).toBeGreaterThan(0);
    expect(vfx.getDiagnostics().shakeIntensity).toBeGreaterThan(0);

    const debrisGroup = group.children.find((child) => child instanceof THREE.Group) as THREE.Group;
    expect(debrisGroup.children.length).toBeGreaterThanOrEqual(8);

    for (let step = 0; step < 15; step++) {
      vfx.update([], new Map(), events, 0.05, 1.05 + step * 0.05);
      for (const chunk of debrisGroup.children) {
        expect(Number.isFinite(chunk.position.y)).toBe(true);
        expect(chunk.position.y).toBeGreaterThan(0);
      }
    }
    expect(vfx.getDiagnostics().activeCoverDebris).toBe(1);

    for (let step = 0; step < 10; step++) {
      vfx.update([], new Map(), events, 0.05, 2.0 + step * 0.05);
    }
    expect(vfx.getDiagnostics().activeCoverDebris).toBe(0);
    expect(group.children.includes(debrisGroup)).toBe(false);
    vfx.dispose();
  });

  /**
   * WHY: A plain monolith (no prop kind) or a zero-area box must still shatter safely using the
   * default palette and the minimum chunk count instead of crashing on a missing palette key.
   */
  it('shatters a plain zero-area box with the default palette', () => {
    const vfx = new ArenaVfxService();
    const group = new THREE.Group();
    vfx.attach(THREE, group);
    vfx.update(
      [],
      new Map(),
      [{ seq: 1, type: 'COVER_DESTROYED', obstacleId: 'plain', x: 0, y: 0, width: 0, height: 0, zHeight: 0 }],
      0.016,
      1.0
    );
    expect(vfx.getDiagnostics().activeCoverDebris).toBe(1);
    vfx.resetSession();
    expect(vfx.getDiagnostics().activeCoverDebris).toBe(0);
    vfx.dispose();
  });
});
