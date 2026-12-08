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
      hullTier: 1,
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
});
