import type * as THREE from 'three';
import {
  AABB,
  CombatEntity,
  CombatEvent,
  DamageType,
  EnemyArchetype,
  Projectile,
  PulseEffect,
  SquadRole
} from './combat-model';
import { FormDesign } from './hardware-model';

/**
 * Supported orthographic camera views for the 3D combat diorama.
 */
export type CameraMode = 'ISO' | 'TOP';

/**
 * Canonical player chassis geometry shapes matching HardwareInventory FormDesigns.
 */
export type FormShape = FormDesign['shape'];

/**
 * Metal finish of the chassis edges, chosen per Hull part (not per tier) so every hull
 * in the catalog reads differently (docs/game_design.md §9.1).
 */
export type HullFinish = 'scrap' | 'carbon' | 'durasteel' | 'tungsten' | 'neutronium';

/**
 * Exhaust trail preset chosen per Engine part. The trail shows the engine's speed and
 * stealth trade-off without modeling engine geometry (docs/game_design.md §9.1).
 */
export type ExhaustProfile = 'standard' | 'heavy' | 'overdrive' | 'baffled';

/**
 * Pure visual configuration shared between CombatArena and HardwareWorkshop turntable.
 * Decouples 3D mesh construction from simulation physics and store structures.
 */
export interface UnitVisualProfile {
  entityType: 'PLAYER' | 'ENEMY';
  formShape?: FormShape;
  hullFinish?: HullFinish;
  damageType: DamageType;
  /** False for plain blades: their accent parts render dim instead of glowing. Absent means true. */
  bladeGlow?: boolean;
  exhaust?: ExhaustProfile;
  squadRole?: SquadRole;
  archetype?: EnemyArchetype;
  hasShieldCap: boolean;
  radius: number;
  baseColor: string;
}

/**
 * Hybrid procedural/asset visual rig contract.
 * Exposes standardized animation and VFX anchors so future .glb models can swap in
 * without rewriting animation, status cues, or ribbon trail logic.
 */
export interface UnitVisualRig {
  readonly root: THREE.Group;
  readonly spinGroup: THREE.Group;
  readonly coreMesh: THREE.Mesh;
  readonly shieldMesh: THREE.Mesh;
  readonly immunityRingMesh: THREE.Mesh;
  readonly trailAnchor: THREE.Object3D;
  readonly roleRingMesh: THREE.Mesh | null;
  readonly chaosRingMesh: THREE.Mesh | null;
  readonly shadowMesh: THREE.Mesh;
  readonly baseEmissiveHex: number;
  readonly baseEmissiveIntensity: number;
  readonly profileKey: string;
  /** Minimum root heights that keep the tilted chassis above the floor in wreck/power-down poses. */
  readonly floorClearance: { readonly wreck: number; readonly poweredDown: number };
  dispose(): void;
}

/**
 * Complete snapshot passed to ThreeArenaRendererService each animation frame.
 */
export interface ArenaRenderFrame {
  entities: CombatEntity[];
  obstacles: AABB[];
  projectiles: Projectile[];
  pulses: PulseEffect[];
  combatEvents?: CombatEvent[];
  showTacticalOverlays: boolean;
  cameraMode: CameraMode;
  timeElapsed: number;
  deltaTime: number;
  isPaused?: boolean;
}
