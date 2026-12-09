import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { CombatEntity, EnemyArchetype } from '../models/combat-model';
import { FormShape, UnitVisualProfile, UnitVisualRig } from '../models/visual-rig-model';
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
      hullFinish: 'scrap',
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
        hullFinish: 'durasteel',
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

  const ALL_FORMS: FormShape[] = ['shuriken', 'disc', 'dagger', 'sphere', 'ion-edge'];

  function makePlayerProfile(formShape: FormShape, overrides: Partial<UnitVisualProfile> = {}): UnitVisualProfile {
    return {
      entityType: 'PLAYER',
      formShape,
      hullFinish: 'neutronium',
      damageType: 'SLASHING',
      squadRole: 'SOLO',
      hasShieldCap: false,
      radius: 12,
      baseColor: '#06b6d4',
      ...overrides
    };
  }

  function countTriangles(root: THREE.Object3D): number {
    let triangleCount = 0;
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry;
      const vertexCount = geometry.index ? geometry.index.count : geometry.getAttribute('position').count;
      triangleCount += vertexCount / 3;
    });
    return triangleCount;
  }

  /**
   * WHY: Up to 5 drones render every frame on mid-range phones. The budget covers the whole rig,
   * including the shield dome and role, chaos, and immunity rings, so the worst case (a shielded
   * Leader) is what the test measures. The same budget applies to future glTF chassis.
   */
  it('keeps every whole player rig, worst-case overlays included, within the triangle budget', () => {
    for (const formShape of ALL_FORMS) {
      for (const squadRole of ['MASTER', 'SLAVE'] as const) {
        const rig = factory.createUnitRig(THREE, makePlayerProfile(formShape, { squadRole, hasShieldCap: true }));
        expect(countTriangles(rig.root), `${formShape}/${squadRole}`).toBeLessThanOrEqual(
          ARENA_3D_CONFIG.PALETTE.CHASSIS.MAX_TRIANGLES
        );
        rig.dispose();
      }
    }
  });

  /**
   * Three.js numbers every material and geometry from a module-private counter. Creating a probe
   * before and after a build reveals how many objects the build created, even ones never attached.
   */
  function createdCounts(build: () => UnitVisualRig): { materials: number; geometries: number; root: THREE.Object3D; rig: UnitVisualRig } {
    const materialBefore = new THREE.MeshBasicMaterial().id;
    const geometryBefore = new THREE.BufferGeometry().id;
    const rig = build();
    const materials = new THREE.MeshBasicMaterial().id - materialBefore - 1;
    const geometries = new THREE.BufferGeometry().id - geometryBefore - 1;
    return { materials, geometries, root: rig.root, rig };
  }

  /**
   * WHY: Twice in one day (PR 2 obstacles, PR 16 rigs) review found GPU resources created but never
   * attached to the scene graph, so disposeObject3D could not free them. Every material and geometry a
   * rig creates must be reachable from its root. Scope: unit rigs only; arena cover props are built inside
   * the WebGL-only renderer and are not covered here.
   */
  it('attaches every material and geometry it creates, so disposal can free them', () => {
    for (const formShape of ALL_FORMS) {
      for (const squadRole of ['MASTER', 'SLAVE', 'SOLO'] as const) {
        for (const hasShieldCap of [true, false]) {
          const { materials, geometries, root, rig } = createdCounts(() =>
            factory.createUnitRig(THREE, makePlayerProfile(formShape, { squadRole, hasShieldCap }))
          );
          const reachableMaterials = new Set<THREE.Material>();
          const reachableGeometries = new Set<THREE.BufferGeometry>();
          root.traverse((node) => {
            const mesh = node as THREE.Mesh;
            if (!mesh.geometry) return;
            reachableGeometries.add(mesh.geometry);
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
              reachableMaterials.add(material);
            }
          });
          const label = `${formShape}/${squadRole}/shield:${hasShieldCap}`;
          expect(reachableMaterials.size, `${label} materials`).toBe(materials);
          expect(reachableGeometries.size, `${label} geometries`).toBe(geometries);
          rig.dispose();
        }
      }
    }
  });

  /**
   * WHY: The glTF asset contract names exactly four chassis material slots (face, edge, glow,
   * grip) plus the separate role core. A form that invents a fifth chassis material breaks the
   * contract and adds draw-state changes on phones.
   */
  it('uses at most the four chassis material slots plus the role core', () => {
    for (const formShape of ALL_FORMS) {
      const rig = factory.createUnitRig(THREE, makePlayerProfile(formShape));
      const chassisMaterials = new Set<THREE.Material>();
      rig.spinGroup.traverse((node) => {
        const material = (node as THREE.Mesh).material;
        const materials = Array.isArray(material) ? material : material ? [material] : [];
        for (const candidate of materials) {
          if (candidate !== rig.coreMesh.material) chassisMaterials.add(candidate);
        }
      });
      expect(chassisMaterials.size, formShape).toBeLessThanOrEqual(
        ARENA_3D_CONFIG.PALETTE.CHASSIS.MAX_MATERIAL_SLOTS
      );
      rig.dispose();
    }
  });

  /**
   * WHY: The shield dome (1.48x), Leader ring (1.44x), Follower ring (1.32x), and Chaos ring (1.56x)
   * are sized from the visual radius. A blade tip or pommel that reaches past them pokes through
   * the overlay and reads as a rendering bug.
   */
  it('keeps every chassis vertex inside the smallest role ring', () => {
    for (const formShape of ALL_FORMS) {
      const profile = makePlayerProfile(formShape);
      const rig = factory.createUnitRig(THREE, profile);
      const visualRadius = Math.max(8, profile.radius) * ARENA_3D_CONFIG.ANIMATION.RIG_VISUAL_SCALE;
      rig.root.updateMatrixWorld(true);
      let maxDistance = 0;
      const vertex = new THREE.Vector3();
      rig.spinGroup.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        const positions = mesh.geometry.getAttribute('position');
        for (let index = 0; index < positions.count; index++) {
          vertex.fromBufferAttribute(positions, index).applyMatrix4(mesh.matrixWorld);
          maxDistance = Math.max(maxDistance, vertex.length());
        }
      });
      expect(maxDistance / visualRadius, formShape).toBeLessThanOrEqual(
        ARENA_3D_CONFIG.PALETTE.CHASSIS.MAX_EXTENT_RADIUS_MULT
      );
      rig.dispose();
    }
  });

  /**
   * WHY: Wrecked and rebooting drones drop low and tilt. A tall form (Sphere) or a wide form tilted
   * on edge must not sink through the arena floor; the rig measures its own clearance so this also
   * holds for future glTF chassis.
   */
  it('keeps wrecked and rebooting chassis above the arena floor', () => {
    for (const formShape of ALL_FORMS) {
      for (const pose of ['wreck', 'rebooting'] as const) {
        const rig = factory.createUnitRig(THREE, makePlayerProfile(formShape));
        const baseEntity = makePlayerEntity({ visual: makePlayerProfile(formShape) });
        const entity =
          pose === 'wreck'
            ? makePlayerEntity({ visual: baseEntity.visual, stats: { ...baseEntity.stats, hp: 0 } })
            : makePlayerEntity({ visual: baseEntity.visual, state: 'REBOOTING' });
        factory.animateUnitRig(rig, entity, 0.016, 1);
        rig.root.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(rig.spinGroup, true);
        expect(bounds.min.y, `${formShape}/${pose}`).toBeGreaterThanOrEqual(0);
        rig.dispose();
      }
    }
  });

  /**
   * WHY: The Workshop turntable floats the rig at y = 3 with a 2-unit bob over a pedestal at y = -11.
   * A form that reaches lower than that cuts through the pedestal in the most-viewed close-up.
   */
  it('keeps every form above the Workshop turntable pedestal at the bottom of the hover bob', () => {
    const lowestTurntableRootY = 1;
    const pedestalY = -11;
    for (const formShape of ALL_FORMS) {
      const rig = factory.createUnitRig(THREE, makePlayerProfile(formShape, { radius: 11 }));
      rig.root.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(rig.spinGroup, true);
      expect(bounds.min.y + lowestTurntableRootY, formShape).toBeGreaterThan(pedestalY);
      rig.dispose();
    }
  });

  /**
   * WHY: All player rigs share one studio reflection map. Each WebGLRenderer that drew it hooks a
   * 'dispose' listener onto it, so a map that is never disposed keeps every past renderer and canvas
   * alive after route changes. Rigs must share it while any is alive, free it with the last one, and
   * survive a double dispose without freeing it early for the others.
   */
  it('shares one reflection map across live rigs and disposes it with the last rig', () => {
    const findEnvMap = (rig: ReturnType<typeof factory.createUnitRig>): THREE.Texture | null => {
      let found: THREE.Texture | null = null;
      rig.spinGroup.traverse((node) => {
        const material = (node as THREE.Mesh).material;
        const materials = Array.isArray(material) ? material : material ? [material] : [];
        for (const candidate of materials) {
          const envMap = (candidate as THREE.MeshStandardMaterial).envMap;
          if (envMap) found = envMap;
        }
      });
      return found;
    };
    const firstRig = factory.createUnitRig(THREE, makePlayerProfile('shuriken'));
    const secondRig = factory.createUnitRig(THREE, makePlayerProfile('dagger'));
    const sharedMap = findEnvMap(firstRig);
    expect(sharedMap).not.toBeNull();
    expect(findEnvMap(secondRig)).toBe(sharedMap);

    const disposeSpy = vi.spyOn(sharedMap!, 'dispose');
    firstRig.dispose();
    firstRig.dispose();
    expect(disposeSpy).not.toHaveBeenCalled();
    secondRig.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);

    const thirdRig = factory.createUnitRig(THREE, makePlayerProfile('disc'));
    expect(findEnvMap(thirdRig)).not.toBe(sharedMap);
    thirdRig.dispose();
  });

  /**
   * WHY: three.js compiles opaque materials with an OPAQUE shader define. Flipping `transparent`
   * without `needsUpdate` keeps that program, so a WITHDRAWN drone stayed fully opaque in WebGL.
   * Extruded plates also carry a [face, edge] material pair that the ghosting pass must reach.
   */
  it('ghosts every chassis material, pairs included, and flags a shader rebuild when WITHDRAWN', () => {
    const rig = factory.createUnitRig(THREE, makePlayerEntity().visual!);
    const allMaterials: THREE.Material[] = [];
    let pairedMaterialCount = 0;
    rig.spinGroup.traverse((node) => {
      const material = (node as THREE.Mesh).material;
      if (Array.isArray(material)) pairedMaterialCount += material.length;
      allMaterials.push(...(Array.isArray(material) ? material : material ? [material] : []));
    });
    expect(pairedMaterialCount).toBeGreaterThan(0);
    const versionsBefore = allMaterials.map((material) => material.version);

    factory.animateUnitRig(rig, makePlayerEntity({ state: 'WITHDRAWN' }), 0.016, 1);
    allMaterials.forEach((material, index) => {
      expect(material.opacity).toBeCloseTo(ARENA_3D_CONFIG.ANIMATION.WITHDRAWN_OPACITY);
      expect(material.transparent).toBe(true);
      expect(material.version).toBeGreaterThan(versionsBefore[index]);
    });
    rig.dispose();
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
