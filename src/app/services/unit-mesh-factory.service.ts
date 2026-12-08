import { Injectable } from '@angular/core';
import type * as THREE from 'three';
import { ARENA_3D_CONFIG } from '../constants/arena-3d-config';
import { CombatEntity } from '../models/combat-model';
import { UnitVisualProfile, UnitVisualRig } from '../models/visual-rig-model';
import { ThreeModule, disposeObject3D } from '../utils/three-loader.utils';

/**
 * Deterministic phase seed derived from entity ID so hovering units bob out of sync.
 */
function hashEntityPhase(entityId: string): number {
  let hash = 0;
  for (let i = 0; i < entityId.length; i++) {
    hash = (hash * 31 + entityId.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 360) * (Math.PI / 180);
}

/**
 * Computes a stable cache key for a UnitVisualProfile so rigs rebuild only when
 * visible hardware, role, or archetype actually changes.
 */
export function getVisualProfileKey(profile: UnitVisualProfile): string {
  return [
    profile.entityType,
    profile.formShape ?? 'none',
    profile.hullTier ?? 1,
    profile.damageType,
    profile.squadRole ?? 'SOLO',
    profile.archetype ?? 'none',
    profile.hasShieldCap ? 'sh' : 'no',
    profile.radius
  ].join('|');
}

/**
 * Derives a fallback UnitVisualProfile for any CombatEntity missing explicit visual metadata
 * (for example synthetic entities in unit tests).
 */
export function resolveEntityVisualProfile(entity: CombatEntity): UnitVisualProfile {
  if (entity.visual) {
    return {
      ...entity.visual,
      squadRole: entity.squadRole ?? entity.visual.squadRole
    };
  }
  return {
    entityType: entity.type,
    formShape: entity.type === 'PLAYER' ? 'shuriken' : undefined,
    hullTier: entity.stats.armorType === 'HEAVY_ARMOR' ? 2 : 1,
    damageType: entity.stats.damageType,
    squadRole: entity.squadRole ?? 'SOLO',
    archetype: entity.archetype,
    hasShieldCap: entity.stats.maxShields > 0,
    radius: entity.radius,
    baseColor: entity.color
  };
}

interface RigFpvMotionState {
  prevVx: number;
  prevVy: number;
  prevTimeElapsed: number;
  pitchRad: number;
  bankRad: number;
  initialized: boolean;
}

/**
 * Factory and animator for procedural flat-shaded low-poly UnitVisualRigs.
 * Shared by ThreeArenaRendererService and DroneTurntableComponent so Workshop previews
 * match live combat rigs 1:1 while allowing future .glb asset swaps without animation rewrites.
 */
@Injectable({ providedIn: 'root' })
export class UnitMeshFactoryService {
  private readonly fpvMotionState = new WeakMap<UnitVisualRig, RigFpvMotionState>();

  /**
   * Builds a complete hybrid UnitVisualRig with standardized animation and VFX anchors.
   */
  public createUnitRig(THREE: ThreeModule, profile: UnitVisualProfile): UnitVisualRig {
    const root = new THREE.Group();
    const spinGroup = new THREE.Group();
    // Apply world-space pitch/bank (X, Z) outside local rotor spin (Y) so FPV leaning never wobbles
    spinGroup.rotation.order = 'XZY';
    root.add(spinGroup);

    const visualRadius = Math.max(8, profile.radius) * ARENA_3D_CONFIG.ANIMATION.RIG_VISUAL_SCALE;
    const scaledProfile = { ...profile, radius: visualRadius };

    const { coreMesh, baseEmissiveHex, baseEmissiveIntensity } =
      profile.entityType === 'PLAYER'
        ? this.buildPlayerChassis(THREE, spinGroup, scaledProfile)
        : this.buildEnemyChassis(THREE, spinGroup, scaledProfile);

    const radius = visualRadius;

    // Translucent faceted energy shield dome
    const shieldGeo = new THREE.IcosahedronGeometry(radius * 1.48, 1);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
      emissive: ARENA_3D_CONFIG.PALETTE.SHIELD_HEX,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.24,
      wireframe: false,
      flatShading: true,
      depthWrite: false
    });
    const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
    shieldMesh.visible = profile.hasShieldCap;
    root.add(shieldMesh);

    // Shield Flare immunity ring
    const immunityGeo = new THREE.TorusGeometry(radius * 1.65, 1.6, 6, 20);
    immunityGeo.rotateX(Math.PI / 2);
    const immunityMat = new THREE.MeshBasicMaterial({
      color: ARENA_3D_CONFIG.PALETTE.IMMUNITY_HEX,
      transparent: true,
      opacity: 0.85,
      depthWrite: false
    });
    const immunityRingMesh = new THREE.Mesh(immunityGeo, immunityMat);
    immunityRingMesh.visible = false;
    root.add(immunityRingMesh);

    // Role identification cue (MASTER crown ring + diamond, SLAVE orbital ring)
    const roleRingMesh = this.buildRoleRing(THREE, profile, radius);
    if (roleRingMesh) {
      root.add(roleRingMesh);
    }

    // Magenta Chaos jitter ring (PLAYER only)
    let chaosRingMesh: THREE.Mesh | null = null;
    if (profile.entityType === 'PLAYER') {
      const chaosGeo = new THREE.TorusGeometry(radius * 1.56, 1.5, 5, 8);
      chaosGeo.rotateX(Math.PI / 2);
      const chaosMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.CHAOS_HEX,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      });
      chaosRingMesh = new THREE.Mesh(chaosGeo, chaosMat);
      chaosRingMesh.visible = false;
      root.add(chaosRingMesh);
    }

    // Grounded soft shadow disc kept at floor height during animation
    const shadowGeo = new THREE.CircleGeometry(radius * 1.05, 16);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.48,
      depthWrite: false
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.position.y = -20;
    root.add(shadowMesh);

    // Standardized anchor for ribbon trails and thruster VFX
    const trailAnchor = new THREE.Object3D();
    trailAnchor.position.set(0, 0, 0);
    root.add(trailAnchor);

    const profileKey = getVisualProfileKey(profile);

    return {
      root,
      spinGroup,
      coreMesh,
      shieldMesh,
      immunityRingMesh,
      trailAnchor,
      roleRingMesh,
      chaosRingMesh,
      shadowMesh,
      baseEmissiveHex,
      baseEmissiveIntensity,
      profileKey,
      dispose: () => {
        disposeObject3D(root);
      }
    };
  }

  /**
   * Updates a live arena UnitVisualRig's world transform, spin, velocity pitch/bank lean,
   * hover bobbing, hit-flash spike, power-down droop, and status rings from CombatEntity state.
   */
  public animateUnitRig(
    rig: UnitVisualRig,
    entity: CombatEntity,
    deltaTime: number,
    timeElapsed: number
  ): void {
    const anim = ARENA_3D_CONFIG.ANIMATION;
    const halfSize = ARENA_3D_CONFIG.WORLD_HALF_SIZE;
    const isDestroyed = entity.stats.hp <= 0;
    const isWithdrawn = entity.state === 'WITHDRAWN';
    const isPoweredDown = entity.state === 'REBOOTING' || entity.state === 'STUNNED';

    const worldX = entity.position.x - halfSize;
    const worldZ = entity.position.y - halfSize;

    const baseElevation =
      entity.z > 0
        ? entity.z
        : entity.type === 'ENEMY'
          ? anim.ENEMY_DEFAULT_ELEVATION
          : 25;

    const phase = hashEntityPhase(entity.id);
    const bobOffset =
      isDestroyed || isPoweredDown
        ? 0
        : Math.sin(timeElapsed * anim.HOVER_BOB_FREQUENCY + phase) * anim.HOVER_BOB_AMPLITUDE;

    let worldY = baseElevation + bobOffset;
    if (isDestroyed) {
      worldY = anim.WRECK_ELEVATION;
    } else if (isPoweredDown) {
      worldY = Math.max(4, baseElevation - anim.POWER_DOWN_DROOP_Y);
    }

    rig.root.position.set(worldX, worldY, worldZ);
    rig.shadowMesh.position.y = -worldY + 0.6;
    rig.shadowMesh.visible = !isWithdrawn;

    // Speed-scaled spin vs facing alignment
    const speed = Math.hypot(entity.velocity.x, entity.velocity.y);
    const formShape = entity.visual?.formShape;

    if (isDestroyed) {
      this.fpvMotionState.delete(rig);
      rig.spinGroup.rotation.x = 0.45;
      rig.spinGroup.rotation.z = 0.55;
    } else if (isPoweredDown) {
      this.fpvMotionState.delete(rig);
      rig.spinGroup.rotation.x = anim.POWER_DOWN_PITCH_RAD;
      rig.spinGroup.rotation.z = Math.sin(timeElapsed * 18) * (entity.state === 'STUNNED' ? 0.12 : 0.03);
    } else if (deltaTime > 0) {
      // Aggressive FPV dive-pitch into travel vector + lateral turn-banking roll (core_mechanics.md Sec 8.2)
      const isPlayer = entity.type === 'PLAYER';
      const isBoostedStrike =
        isPlayer &&
        (entity.state === 'STRIKING' ||
          (entity.activeGambit != null && entity.activeGambit.remainingDuration > 0));
      const maxPitch = isPlayer ? anim.MAX_VELOCITY_TILT_RAD : anim.ENEMY_MAX_TILT_RAD;
      const pitchBoost = isBoostedStrike ? anim.STRIKE_DIVE_PITCH_BOOST : 1.0;
      const targetPitch = Math.min(
        maxPitch,
        Math.min(1, speed / anim.VELOCITY_TILT_SPEED_REF) * maxPitch * pitchBoost
      );

      let motion = this.fpvMotionState.get(rig);
      if (!motion) {
        motion = {
          prevVx: entity.velocity.x,
          prevVy: entity.velocity.y,
          prevTimeElapsed: timeElapsed,
          pitchRad: targetPitch,
          bankRad: 0,
          initialized: false
        };
        this.fpvMotionState.set(rig, motion);
      }

      const safeDt = Math.max(0.001, Math.min(0.1, deltaTime));
      const fx = speed > 1 ? entity.velocity.x / speed : 0;
      const fz = speed > 1 ? entity.velocity.y / speed : 0;

      let targetBank = 0;
      if (motion.initialized && timeElapsed < motion.prevTimeElapsed) {
        // Encounter clock reset: clear previous velocity history so spawn does not spike bank
        motion.prevVx = entity.velocity.x;
        motion.prevVy = entity.velocity.y;
        motion.prevTimeElapsed = timeElapsed;
      } else if (motion.initialized && isPlayer && speed > 1) {
        const simDt = timeElapsed - motion.prevTimeElapsed;
        if (simDt > 1e-6) {
          // Finite-difference over elapsed simulation time so 1X and 2X speeds bank identically
          const clampedSimDt = Math.max(0.001, Math.min(0.2, simDt));
          const accelX = (entity.velocity.x - motion.prevVx) / clampedSimDt;
          const accelZ = (entity.velocity.y - motion.prevVy) / clampedSimDt;
          // Right vector on XZ plane (f x up) = (-fz, fx); positive lateral accel banks right wing down
          const lateralAccel = accelX * -fz + accelZ * fx;
          targetBank = Math.max(
            -anim.MAX_TURN_BANK_RAD,
            Math.min(
              anim.MAX_TURN_BANK_RAD,
              (lateralAccel / anim.TURN_BANK_ACCEL_REF) * anim.MAX_TURN_BANK_RAD
            )
          );
        } else {
          // Simulation clock held steady (e.g. hit-stop): preserve current bank angle
          targetBank = motion.bankRad;
        }
      }

      if (!motion.initialized) {
        motion.pitchRad = targetPitch;
        motion.bankRad = targetBank;
        motion.initialized = true;
      } else {
        const blendAlpha = 1 - Math.exp(-anim.FPV_TILT_LERP_SPEED * safeDt);
        motion.pitchRad += (targetPitch - motion.pitchRad) * blendAlpha;
        motion.bankRad += (targetBank - motion.bankRad) * blendAlpha;
      }

      motion.prevVx = entity.velocity.x;
      motion.prevVy = entity.velocity.y;
      motion.prevTimeElapsed = timeElapsed;

      rig.spinGroup.rotation.x = fz * motion.pitchRad + fx * motion.bankRad;
      rig.spinGroup.rotation.z = -fx * motion.pitchRad + fz * motion.bankRad;

      if (isPlayer && formShape !== 'dagger') {
        const spinRate = anim.PLAYER_BASE_SPIN_RAD_PER_SEC + speed * anim.PLAYER_SPEED_SPIN_FACTOR;
        rig.spinGroup.rotation.y += spinRate * safeDt;
      } else {
        // Align nose along entity.rotation (simulation +X = 0 rad, +Y = +PI/2 rad -> Three -rotation)
        rig.spinGroup.rotation.y = -entity.rotation;
      }
    }

    // Shield dome visibility & breathing pulse
    const hasShields = !isDestroyed && !isWithdrawn && entity.stats.shields > 0;
    rig.shieldMesh.visible = hasShields;
    if (hasShields) {
      const pulse = 1 + Math.sin(timeElapsed * anim.SHIELD_PULSE_SPEED + phase) * 0.04;
      rig.shieldMesh.scale.setScalar(pulse);
    }

    // Shield Flare immunity ring
    const hasImmunity = !isDestroyed && !isWithdrawn && (entity.damageImmunityTimer ?? 0) > 0;
    rig.immunityRingMesh.visible = hasImmunity;
    if (hasImmunity) {
      rig.immunityRingMesh.rotation.z = timeElapsed * 5.0;
    }

    // Role ring (hidden on destroyed/withdrawn)
    if (rig.roleRingMesh) {
      rig.roleRingMesh.visible = !isDestroyed && !isWithdrawn;
      if (rig.roleRingMesh.visible) {
        rig.roleRingMesh.rotation.y = timeElapsed * 1.4;
      }
    }

    // Magenta Chaos jitter ring (suppressed on WITHDRAWN or destroyed)
    if (rig.chaosRingMesh) {
      const inChaos = !isDestroyed && !isWithdrawn && (entity.chaosTimer ?? 0) > 0;
      const flickerOn = Math.floor(timeElapsed * anim.CHAOS_FLICKER_HZ) % 2 === 0;
      rig.chaosRingMesh.visible = inChaos && flickerOn;
      if (rig.chaosRingMesh.visible) {
        rig.chaosRingMesh.rotation.y = -timeElapsed * 9;
      }
    }

    // Core emissive state (hit flash, power-down, wreck)
    const coreMat = rig.coreMesh.material as THREE.MeshStandardMaterial;
    if (coreMat && 'emissive' in coreMat) {
      if (entity.hitFlash > 0 && !isDestroyed) {
        coreMat.emissive.setHex(anim.HIT_FLASH_EMISSIVE_HEX);
        coreMat.emissiveIntensity = anim.HIT_FLASH_EMISSIVE_INTENSITY;
      } else if (isDestroyed) {
        coreMat.emissive.setHex(ARENA_3D_CONFIG.PALETTE.WRECK_HEX);
        coreMat.emissiveIntensity = 0.08;
      } else if (isPoweredDown) {
        coreMat.emissive.setHex(rig.baseEmissiveHex);
        coreMat.emissiveIntensity = 0.12;
      } else {
        coreMat.emissive.setHex(rig.baseEmissiveHex);
        coreMat.emissiveIntensity = rig.baseEmissiveIntensity;
      }
    }

    // Ghosted WITHDRAWN transparency across chassis meshes
    this.applyChassisOpacity(rig.spinGroup, isWithdrawn ? anim.WITHDRAWN_OPACITY : 1.0);
  }

  private buildPlayerChassis(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    profile: UnitVisualProfile
  ): { coreMesh: THREE.Mesh; baseEmissiveHex: number; baseEmissiveIntensity: number } {
    const r = Math.max(8, profile.radius);
    const hullStyle =
      ARENA_3D_CONFIG.PALETTE.HULL_TINTS[profile.hullTier ?? 1] ??
      ARENA_3D_CONFIG.PALETTE.HULL_TINTS[1];
    const roleHex =
      ARENA_3D_CONFIG.PALETTE.ROLES[profile.squadRole ?? 'SOLO'] ??
      ARENA_3D_CONFIG.PALETTE.ROLES.SOLO;
    const bladeHex =
      ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS[profile.damageType] ??
      ARENA_3D_CONFIG.PALETTE.DAMAGE_ACCENTS.SLASHING;

    const hullMat = new THREE.MeshStandardMaterial({
      color: hullStyle.hex,
      metalness: hullStyle.metalness,
      roughness: hullStyle.roughness,
      flatShading: true
    });

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.78,
      roughness: 0.32,
      flatShading: true
    });

    const bladeMat = new THREE.MeshStandardMaterial({
      color: bladeHex,
      emissive: bladeHex,
      emissiveIntensity: 0.44,
      metalness: 0.65,
      roughness: 0.24,
      flatShading: true
    });

    const coreMat = new THREE.MeshStandardMaterial({
      color: roleHex,
      emissive: roleHex,
      emissiveIntensity: 0.92,
      metalness: 0.25,
      roughness: 0.22,
      flatShading: true
    });

    const shape = profile.formShape ?? 'shuriken';

    if (shape === 'disc') {
      // Segmented gold/gunmetal saucer: stepped concentric hull plates + armored rim segments + radial vents
      const lowerSaucer = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.92, r * 0.62, 2.4, 16),
        hullMat
      );
      lowerSaucer.position.y = -0.8;
      spinGroup.add(lowerSaucer);

      const upperDeck = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.56, r * 0.84, 2.2, 16),
        trimMat
      );
      upperDeck.position.y = 1.1;
      spinGroup.add(upperDeck);

      const outerRimGeo = new THREE.TorusGeometry(r * 0.98, r * 0.14, 6, 20);
      outerRimGeo.rotateX(Math.PI / 2);
      spinGroup.add(new THREE.Mesh(outerRimGeo, bladeMat));

      const goldCollarGeo = new THREE.TorusGeometry(r * 0.62, r * 0.08, 6, 16);
      goldCollarGeo.rotateX(Math.PI / 2);
      const goldCollar = new THREE.Mesh(goldCollarGeo, bladeMat);
      goldCollar.position.y = 1.8;
      spinGroup.add(goldCollar);

      for (let i = 0; i < 6; i++) {
        const segmentPlate = new THREE.Mesh(new THREE.BoxGeometry(r * 0.44, 1.4, r * 0.28), hullMat);
        const angle = (i * Math.PI * 2) / 6;
        segmentPlate.position.set(Math.cos(angle) * r * 0.68, 1.3, Math.sin(angle) * r * 0.68);
        segmentPlate.rotation.y = -angle;
        spinGroup.add(segmentPlate);
      }
    } else if (shape === 'dagger') {
      // Sleek carbon/crimson piercing needle aligned along +X nose with swept delta fins & dorsal spine
      const fuselageGeo = new THREE.ConeGeometry(r * 0.42, r * 2.35, 4);
      fuselageGeo.rotateZ(-Math.PI / 2);
      fuselageGeo.scale(1, 0.58, 1);
      const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
      fuselage.position.x = r * 0.25;
      spinGroup.add(fuselage);

      const dorsalRidge = new THREE.Mesh(new THREE.BoxGeometry(r * 1.45, 2.2, r * 0.16), trimMat);
      dorsalRidge.position.set(-r * 0.05, 1.2, 0);
      spinGroup.add(dorsalRidge);

      const noseTipGeo = new THREE.ConeGeometry(r * 0.18, r * 0.72, 4);
      noseTipGeo.rotateZ(-Math.PI / 2);
      const noseTip = new THREE.Mesh(noseTipGeo, bladeMat);
      noseTip.position.x = r * 1.22;
      spinGroup.add(noseTip);

      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(r * 1.15, 1.1, r * 0.42), trimMat);
        wing.position.set(-r * 0.36, -0.2, side * r * 0.46);
        wing.rotation.y = -side * 0.48;
        spinGroup.add(wing);

        const edgeStrip = new THREE.Mesh(new THREE.BoxGeometry(r * 1.12, 0.7, r * 0.12), bladeMat);
        edgeStrip.position.set(-r * 0.32, 0.2, side * r * 0.64);
        edgeStrip.rotation.y = -side * 0.48;
        spinGroup.add(edgeStrip);
      }

      const thrusterGeo = new THREE.CylinderGeometry(r * 0.18, r * 0.26, r * 0.38, 6);
      thrusterGeo.rotateZ(Math.PI / 2);
      const thruster = new THREE.Mesh(thrusterGeo, bladeMat);
      thruster.position.x = -r * 0.96;
      spinGroup.add(thruster);
    } else if (shape === 'sphere') {
      // Armored dark/amber mass-driver orb with machined equatorial collar and orthogonal armor ribs
      const innerOrb = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.88, 1), trimMat);
      spinGroup.add(innerOrb);

      const armorShell = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.94, 0), hullMat);
      armorShell.scale.set(1.04, 0.94, 1.04);
      spinGroup.add(armorShell);

      const eqBandGeo = new THREE.TorusGeometry(r * 1.02, r * 0.15, 6, 16);
      eqBandGeo.rotateX(Math.PI / 2);
      spinGroup.add(new THREE.Mesh(eqBandGeo, bladeMat));

      const ribGeo = new THREE.TorusGeometry(r * 0.96, r * 0.1, 5, 14);
      spinGroup.add(new THREE.Mesh(ribGeo, bladeMat));

      const crossRibGeo = new THREE.TorusGeometry(r * 0.96, r * 0.1, 5, 14);
      crossRibGeo.rotateY(Math.PI / 2);
      spinGroup.add(new THREE.Mesh(crossRibGeo, trimMat));
    } else if (shape === 'ion-edge') {
      // Brushed metallic low-profile disc encircled by glowing plasma containment ring & 4 emitter pylons
      const discBody = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.62, r * 0.7, 3.0, 16),
        hullMat
      );
      spinGroup.add(discBody);

      const topBevel = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.38, r * 0.58, 1.6, 16),
        trimMat
      );
      topBevel.position.y = 1.6;
      spinGroup.add(topBevel);

      const plasmaRingMat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: bladeHex,
        emissiveIntensity: 0.9,
        metalness: 0.3,
        roughness: 0.18,
        flatShading: true
      });
      const plasmaRingGeo = new THREE.TorusGeometry(r * 1.02, r * 0.12, 8, 24);
      plasmaRingGeo.rotateX(Math.PI / 2);
      spinGroup.add(new THREE.Mesh(plasmaRingGeo, plasmaRingMat));

      for (let i = 0; i < 4; i++) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(r * 0.44, 1.6, r * 0.18), bladeMat);
        const angle = (i * Math.PI) / 2 + Math.PI / 4;
        pylon.position.set(Math.cos(angle) * r * 0.8, 0, Math.sin(angle) * r * 0.8);
        pylon.rotation.y = -angle;
        spinGroup.add(pylon);
      }
    } else {
      // Canonical 4-point swept Shuriken (gunmetal/silver blades, zero quadcopter rotors)
      const hubOuter = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.44, r * 0.54, 2.8, 8),
        trimMat
      );
      spinGroup.add(hubOuter);

      const hubCap = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 0.28, r * 0.42, 1.8, 8),
        hullMat
      );
      hubCap.position.y = 1.4;
      spinGroup.add(hubCap);

      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const bladeGroup = new THREE.Group();
        bladeGroup.rotation.y = -angle;

        const spine = new THREE.Mesh(new THREE.BoxGeometry(r * 0.95, 1.6, r * 0.26), hullMat);
        spine.position.set(r * 0.62, 0, 0);
        spine.rotation.y = 0.28;
        bladeGroup.add(spine);

        const sweptTipGeo = new THREE.ConeGeometry(r * 0.25, r * 1.28, 4);
        sweptTipGeo.scale(1, 1, 0.34);
        sweptTipGeo.rotateZ(-Math.PI / 2);
        const sweptTip = new THREE.Mesh(sweptTipGeo, bladeMat);
        sweptTip.position.set(r * 0.82, 0.1, r * 0.14);
        sweptTip.rotation.y = 0.36;
        bladeGroup.add(sweptTip);

        spinGroup.add(bladeGroup);
      }
    }

    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.34, 0), coreMat);
    coreMesh.position.y = shape === 'sphere' ? r * 0.92 : 2.6;
    spinGroup.add(coreMesh);

    return { coreMesh, baseEmissiveHex: roleHex, baseEmissiveIntensity: 0.9 };
  }

  private buildEnemyChassis(
    THREE: ThreeModule,
    spinGroup: THREE.Group,
    profile: UnitVisualProfile
  ): { coreMesh: THREE.Mesh; baseEmissiveHex: number; baseEmissiveIntensity: number } {
    const r = Math.max(10, profile.radius);
    const archetype = profile.archetype ?? 'GUARDIAN_UNIT';
    const colors =
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES[archetype] ??
      ARENA_3D_CONFIG.PALETTE.ARCHETYPES.GUARDIAN_UNIT;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colors.body,
      metalness: 0.62,
      roughness: 0.36,
      flatShading: true
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.8,
      roughness: 0.3,
      flatShading: true
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: colors.accent,
      emissive: colors.accent,
      emissiveIntensity: 0.42,
      metalness: 0.48,
      roughness: 0.28,
      flatShading: true
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: colors.core,
      emissive: colors.core,
      emissiveIntensity: 0.95,
      metalness: 0.22,
      roughness: 0.2,
      flatShading: true
    });

    if (archetype === 'SCYTHE_DRONE') {
      const fuselage = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.72, 0), bodyMat);
      fuselage.scale.set(1.42, 0.5, 0.82);
      spinGroup.add(fuselage);

      const spine = new THREE.Mesh(new THREE.BoxGeometry(r * 1.1, 2.2, 2.8), trimMat);
      spine.position.y = 2.0;
      spinGroup.add(spine);

      for (const side of [-1, 1]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(r * 0.5, 1.4, r * 0.52), trimMat);
        strut.position.set(0, 0, side * r * 0.56);
        spinGroup.add(strut);

        const sickleGeo = new THREE.ConeGeometry(r * 0.24, r * 1.68, 3);
        sickleGeo.rotateZ(-Math.PI / 2);
        const sickle = new THREE.Mesh(sickleGeo, accentMat);
        sickle.position.set(r * 0.34, 0, side * r * 0.82);
        sickle.rotation.y = side * 0.42;
        spinGroup.add(sickle);
      }
    } else if (archetype === 'PHALANX_TANK') {
      const lowerHull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.5, 9.5, r * 1.42), bodyMat);
      spinGroup.add(lowerHull);

      for (const side of [-1, 1]) {
        const skirt = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, 5.5, 3.2), trimMat);
        skirt.position.set(0, -1.5, side * r * 0.78);
        spinGroup.add(skirt);
      }

      const prow = new THREE.Mesh(new THREE.BoxGeometry(4.8, 12.2, r * 1.58), accentMat);
      prow.position.set(r * 0.82, 0.4, 0);
      prow.rotation.z = -0.24;
      spinGroup.add(prow);

      const turret = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.46, r * 0.58, 5.5, 6), trimMat);
      turret.position.y = 7.2;
      spinGroup.add(turret);

      for (const side of [-1, 1]) {
        const barrel = new THREE.Mesh(new THREE.BoxGeometry(r * 0.9, 1.8, 1.8), accentMat);
        barrel.position.set(r * 0.62, 7.4, side * 3.0);
        spinGroup.add(barrel);
      }
    } else if (archetype === 'EMP_WARDEN') {
      const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.74, 0), bodyMat);
      obelisk.scale.set(0.84, 1.95, 0.84);
      spinGroup.add(obelisk);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, 3.0, 6), trimMat);
      spinGroup.add(collar);

      const coilGeo = new THREE.TorusGeometry(r * 1.12, 2.0, 6, 18);
      coilGeo.rotateX(Math.PI / 2);
      const coil = new THREE.Mesh(coilGeo, coreMat);
      spinGroup.add(coil);

      for (let i = 0; i < 3; i++) {
        const pylon = new THREE.Mesh(new THREE.ConeGeometry(3.0, 13.5, 4), accentMat);
        const angle = (i * Math.PI * 2) / 3;
        pylon.position.set(Math.cos(angle) * r * 0.92, 2.2, Math.sin(angle) * r * 0.92);
        spinGroup.add(pylon);
      }
    } else {
      // GUARDIAN_UNIT: armored hex carapace + twin articulated weapon pods + barrel emitters
      const carapace = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.84, r * 0.96, 8.2, 6), bodyMat);
      spinGroup.add(carapace);

      const crest = new THREE.Mesh(new THREE.BoxGeometry(r * 0.95, 2.8, r * 0.5), trimMat);
      crest.position.y = 5.0;
      spinGroup.add(crest);

      for (const side of [-1, 1]) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(r * 1.05, 4.4, 4.4), trimMat);
        pod.position.set(r * 0.3, 1.5, side * r * 0.82);
        spinGroup.add(pod);

        const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, r * 0.55, 6), accentMat);
        muzzle.rotation.z = Math.PI / 2;
        muzzle.position.set(r * 0.92, 1.5, side * r * 0.82);
        spinGroup.add(muzzle);
      }
    }

    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.34, 0), coreMat);
    coreMesh.position.set(archetype === 'EMP_WARDEN' ? 0 : r * 0.36, archetype === 'PHALANX_TANK' ? 11.2 : 4.6, 0);
    spinGroup.add(coreMesh);

    return { coreMesh, baseEmissiveHex: colors.core, baseEmissiveIntensity: 0.95 };
  }

  private buildRoleRing(
    THREE: ThreeModule,
    profile: UnitVisualProfile,
    radius: number
  ): THREE.Mesh | null {
    if (profile.entityType !== 'PLAYER') return null;

    if (profile.squadRole === 'MASTER') {
      const ringGeo = new THREE.TorusGeometry(radius * 1.44, 1.5, 6, 18);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.ROLES.MASTER,
        transparent: true,
        opacity: 0.88,
        depthWrite: false
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);

      const crown = new THREE.Mesh(
        new THREE.OctahedronGeometry(3.6, 0),
        new THREE.MeshBasicMaterial({
          color: ARENA_3D_CONFIG.PALETTE.ROLES.MASTER
        })
      );
      crown.position.y = 14;
      ringMesh.add(crown);
      return ringMesh;
    }

    if (profile.squadRole === 'SLAVE') {
      const ringGeo = new THREE.TorusGeometry(radius * 1.32, 0.95, 5, 14);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: ARENA_3D_CONFIG.PALETTE.ROLES.SLAVE,
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      });
      return new THREE.Mesh(ringGeo, ringMat);
    }

    return null;
  }

  private applyChassisOpacity(group: THREE.Group, opacity: number): void {
    const isTranslucent = opacity < 0.99;
    group.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const mat = mesh.material as THREE.Material | undefined;
      if (!mat || !('opacity' in mat)) return;
      if (mat.opacity !== opacity || mat.transparent !== isTranslucent) {
        mat.transparent = isTranslucent;
        mat.opacity = opacity;
      }
    });
  }
}
