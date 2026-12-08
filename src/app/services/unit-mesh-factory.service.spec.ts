import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { CombatEntity, EnemyArchetype } from '../models/combat-model';
import { FormShape, UnitVisualProfile } from '../models/visual-rig-model';
import { UnitMeshFactoryService, getVisualProfileKey } from './unit-mesh-factory.service';

function makePlayerEntity(overrides: Partial<CombatEntity> = {}): CombatEntity {
  return {
    id: 'shuriken-01',
    name: 'Rogue_Unit_01',
    type: 'PLAYER',
    position: { x: 400, y: 400 },
    z: 25,
    velocity: { x: 200, y: 0 },
    rotation: 0,
    stats: {
      hp: 100,
      maxHp: 100,
      shields: 50,
      maxShields: 50,
      armorValue: 5,
      armorType: 'UNARMORED',
      evasionRate: 0.05,
      stealthValue: 10,
      energy: 100,
      maxEnergy: 100,
      energyRegen: 4,
      energyDrain: 3,
      speed: 200,
      maxSpeed: 230,
      acceleration: 230,
      weight: 50,
      baseDamage: 20,
      damageType: 'SLASHING',
      critChance: 0.05,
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
      damageType: 'SLASHING',
      squadRole: 'SOLO',
      hasShieldCap: true,
      radius: 12,
      baseColor: '#06b6d4'
    },
    ...overrides
  };
}

describe('UnitMeshFactoryService', () => {
  const factory = new UnitMeshFactoryService();

  it('builds distinct hybrid UnitVisualRigs for all 5 Form Designs and disposes resources cleanly', () => {
    const forms: FormShape[] = ['shuriken', 'disc', 'dagger', 'sphere', 'ion-edge'];

    for (const formShape of forms) {
      const profile: UnitVisualProfile = {
        entityType: 'PLAYER',
        formShape,
        hullTier: 2,
        damageType: 'ENERGY',
        squadRole: formShape === 'shuriken' ? 'MASTER' : 'SOLO',
        hasShieldCap: true,
        radius: 12,
        baseColor: '#06b6d4'
      };

      const rig = factory.createUnitRig(THREE, profile);
      expect(rig.root).toBeInstanceOf(THREE.Group);
      expect(rig.spinGroup.children.length).toBeGreaterThanOrEqual(2);
      expect(rig.coreMesh).toBeInstanceOf(THREE.Mesh);
      expect(rig.shieldMesh.visible).toBe(true);
      expect(rig.trailAnchor).toBeInstanceOf(THREE.Object3D);
      expect(rig.profileKey).toBe(getVisualProfileKey(profile));

      if (formShape === 'shuriken') {
        expect(rig.roleRingMesh).not.toBeNull();
      } else {
        expect(rig.roleRingMesh).toBeNull();
      }

      const disposeSpy = vi.spyOn(rig.coreMesh.geometry, 'dispose');
      rig.dispose();
      expect(disposeSpy).toHaveBeenCalledTimes(1);
    }
  });

  it('builds distinct procedural rigs for all 4 Zenith enemy archetypes', () => {
    const archetypes: EnemyArchetype[] = [
      'SCYTHE_DRONE',
      'GUARDIAN_UNIT',
      'PHALANX_TANK',
      'EMP_WARDEN'
    ];

    for (const archetype of archetypes) {
      const rig = factory.createUnitRig(THREE, {
        entityType: 'ENEMY',
        archetype,
        damageType: archetype === 'EMP_WARDEN' ? 'EMP' : 'ENERGY',
        hasShieldCap: archetype === 'EMP_WARDEN',
        radius: 18,
        baseColor: '#ef4444'
      });

      expect(rig.spinGroup.children.length).toBeGreaterThanOrEqual(2);
      expect(rig.chaosRingMesh).toBeNull();
      expect(rig.roleRingMesh).toBeNull();
      rig.dispose();
    }
  });

  it('animates spin, velocity lean, power-down droop, hit flash, and WITHDRAWN ghosting', () => {
    const entity = makePlayerEntity();
    const rig = factory.createUnitRig(THREE, entity.visual!);

    // Active flight spin + lean
    factory.animateUnitRig(rig, entity, 0.1, 1.0);
    expect(rig.spinGroup.rotation.y).toBeGreaterThan(0);
    expect(rig.spinGroup.rotation.z).toBeLessThan(0);
    expect(rig.shieldMesh.visible).toBe(true);

    // Hit flash spikes core emissive to white
    factory.animateUnitRig(rig, { ...entity, hitFlash: 0.15 }, 0.016, 1.1);
    const coreMat = rig.coreMesh.material as THREE.MeshStandardMaterial;
    expect(coreMat.emissive.getHex()).toBe(ARENA_3D_CONFIG.ANIMATION.HIT_FLASH_EMISSIVE_HEX);

    // REBOOTING droops elevation and pitches forward
    const activeY = rig.root.position.y;
    factory.animateUnitRig(
      rig,
      { ...entity, state: 'REBOOTING', velocity: { x: 0, y: 0 }, hitFlash: 0 },
      0.016,
      1.2
    );
    expect(rig.root.position.y).toBeLessThan(activeY);
    expect(rig.spinGroup.rotation.x).toBeCloseTo(ARENA_3D_CONFIG.ANIMATION.POWER_DOWN_PITCH_RAD, 3);

    // WITHDRAWN hides chaos ring and applies ghost opacity
    factory.animateUnitRig(
      rig,
      { ...entity, state: 'WITHDRAWN', chaosTimer: 4.0, damageImmunityTimer: 1.0 },
      0.016,
      0
    );
    expect(rig.chaosRingMesh?.visible).toBe(false);
    expect(rig.immunityRingMesh.visible).toBe(false);
    expect((rig.coreMesh.material as THREE.MeshStandardMaterial).opacity).toBeCloseTo(
      ARENA_3D_CONFIG.ANIMATION.WITHDRAWN_OPACITY,
      2
    );

    rig.dispose();
  });

  it('applies aggressive ~35deg FPV dive-pitch and lateral turn-banking roll on XZY spinGroup', () => {
    const entity = makePlayerEntity({
      state: 'STRIKING',
      velocity: { x: 420, y: 0 },
      stats: { ...makePlayerEntity().stats, maxSpeed: 340 }
    });
    const rig = factory.createUnitRig(THREE, entity.visual!);
    expect(rig.spinGroup.rotation.order).toBe('XZY');

    // High-speed dive along +X pitches nose steeply (~35deg = 0.61 rad) around -Z
    factory.animateUnitRig(rig, entity, 0.016, 0.1);
    expect(rig.spinGroup.rotation.z).toBeCloseTo(-ARENA_3D_CONFIG.ANIMATION.MAX_VELOCITY_TILT_RAD, 2);

    // Sharp turn toward +Y (world +Z) generates right-hand lateral acceleration and banking roll on +X
    const turningEntity = { ...entity, velocity: { x: 360, y: 180 } };
    factory.animateUnitRig(rig, turningEntity, 0.05, 0.15);
    expect(rig.spinGroup.rotation.x).toBeGreaterThan(0.15);

    rig.dispose();
  });

  it('keeps lateral turn-banking consistent across 1X/2X speeds and freezes tilt/spin when deltaTime <= 0', () => {
    const baseEntity = makePlayerEntity({ velocity: { x: 300, y: 0 } });
    const rig1x = factory.createUnitRig(THREE, baseEntity.visual!);
    const rig2x = factory.createUnitRig(THREE, baseEntity.visual!);
    const renderDt = 0.016;
    const trueLateralAccel = 450;

    factory.animateUnitRig(rig1x, baseEntity, renderDt, 0.1);
    factory.animateUnitRig(rig2x, baseEntity, renderDt, 0.1);

    // 1X advances 1 physics tick (0.016s); 2X advances 2 physics ticks (0.032s) in one render frame
    const vel1x = { x: 300, y: trueLateralAccel * renderDt };
    const vel2x = { x: 300, y: trueLateralAccel * renderDt * 2 };
    factory.animateUnitRig(rig1x, makePlayerEntity({ velocity: vel1x }), renderDt, 0.116);
    factory.animateUnitRig(rig2x, makePlayerEntity({ velocity: vel2x }), renderDt, 0.132);

    // Extract pure lateral bankRad via dot((rotX, rotZ), forwardUnit) to isolate roll from pitch
    const extractBank = (rig: typeof rig1x, vel: { x: number; y: number }): number => {
      const len = Math.hypot(vel.x, vel.y);
      return (rig.spinGroup.rotation.x * vel.x + rig.spinGroup.rotation.z * vel.y) / len;
    };
    expect(extractBank(rig2x, vel2x) / extractBank(rig1x, vel1x)).toBeCloseTo(1.0, 2);

    // deltaTime <= 0 leaves bank and rotor spin completely unchanged
    const bankBefore = rig1x.spinGroup.rotation.x;
    const spinBefore = rig1x.spinGroup.rotation.y;
    factory.animateUnitRig(rig1x, baseEntity, 0, 0.116);
    expect(rig1x.spinGroup.rotation.x).toBeCloseTo(bankBefore, 6);
    expect(rig1x.spinGroup.rotation.y).toBeCloseTo(spinBefore, 6);

    factory.animateUnitRig(rig1x, baseEntity, -0.5, 0.116);
    expect(rig1x.spinGroup.rotation.y).toBeCloseTo(spinBefore, 6);

    rig1x.dispose();
    rig2x.dispose();
  });
});
