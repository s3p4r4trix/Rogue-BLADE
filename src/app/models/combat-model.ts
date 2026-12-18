import { GambitActionId, GambitRoutine } from './gambit-model';
import { SquadRole } from './hardware-model';
import type { UnitVisualProfile } from './visual-rig-model';

export type { SquadRole };

/**
 * Basic 2D Vector for position and velocity.
 */
export interface Vector2D {
  x: number;
  y: number;
}

/**
 * Axis-Aligned Bounding Box for obstacles and collision detection.
 */
export interface AABB {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zHeight: number;
  /** Visual prop family for procedural arena cover; plain monolith when absent. */
  propKind?: ArenaPropKind;
  /** Remaining hull points of Destructible Cover (core_mechanics.md Section 8.16.10). Absent = permanent. */
  hp?: number;
  /** Starting hull points of Destructible Cover. Absent = permanent. */
  maxHp?: number;
}

/** Seeded lane skeletons for procedural arena layouts (core_mechanics.md Section 8.16). */
export type ArenaTemplateId = 'CORRIDOR' | 'CROSSFIRE' | 'CHOKEPOINT' | 'COURTYARD' | 'OPEN_FIELD';

/** How pieces are twinned: mirrored across the vertical midline, rotated 180 degrees, or not at all. */
export type ArenaSymmetry = 'MIRROR_X' | 'ROTATIONAL' | 'NONE';

/** Cover density band that sets the layout's box budget. */
export type ArenaDensity = 'SPARSE' | 'MEDIUM' | 'DENSE';

/** Compound Three.js prop families used to dress procedural cover. */
export type ArenaPropKind =
  | 'ZENITH_PYLON'
  | 'INDUSTRIAL_CRATE'
  | 'RUINED_PILLAR'
  | 'WRECKED_VEHICLE'
  | 'SERVER_RACK'
  | 'BARRIER_FENCE';

/** A fully resolved arena layout: the seed it came from, its rolls, and its cover. */
export interface ArenaLayout {
  seed: number;
  templateId: ArenaTemplateId;
  symmetry: ArenaSymmetry;
  density: ArenaDensity;
  /** Solid cover pieces; boxes inside one piece touch and are exempt from the gap rule. */
  pieces: AABB[][];
  /** Flattened `pieces`, as consumed by the combat engine. */
  obstacles: AABB[];
}

export type DamageType = 'KINETIC' | 'SLASHING' | 'ENERGY' | 'EMP';
export type ArmorType = 'UNARMORED' | 'HEAVY_ARMOR' | 'ENERGY_SHIELD';
export type EnemyArchetype =
  | 'SCYTHE_DRONE'
  | 'GUARDIAN_UNIT'
  | 'PHALANX_TANK'
  | 'EMP_WARDEN'
  | 'CARRIER'
  | 'STALKER';

/**
 * Per-drone Workshop setting (core_mechanics.md Section 7.4): hostile archetype to lock first,
 * or `NEAREST` for the default closest-first lock.
 */
export type TargetPriority = 'NEAREST' | EnemyArchetype;

/** Every legal `TargetPriority`, in the order the Rogue OS selector lists them. */
export const TARGET_PRIORITY_VALUES: readonly TargetPriority[] = [
  'NEAREST',
  'EMP_WARDEN',
  'SCYTHE_DRONE',
  'GUARDIAN_UNIT',
  'PHALANX_TANK',
  'CARRIER',
  'STALKER'
];

/** Narrows unknown persisted data to a legal `TargetPriority`. */
export function isTargetPriority(value: unknown): value is TargetPriority {
  return typeof value === 'string' && (TARGET_PRIORITY_VALUES as readonly string[]).includes(value);
}

/**
 * Evaluates 16-direction Context Steering scores for transparent deterministic testing.
 */
export interface ContextSteeringMap {
  directions: readonly Vector2D[];
  interest: number[];
  danger: number[];
  scores: number[];
  selectedDirection: Vector2D;
}

/**
 * Possible AI states for the entity state machine.
 */
export type AIState =
  | 'PATROLLING'
  | 'PURSUING'
  | 'STRIKING'
  | 'ORBITING'
  | 'SEARCHING'
  | 'REBOOTING'
  | 'FLEEING'
  | 'WITHDRAWN'
  | 'IDLE'
  | 'SHOOTING'
  | 'ENGAGING'
  | 'STUNNED';

/**
 * Tracks a Gambit action that is currently committed for its execution window.
 */
export interface ActiveGambitState {
  actionId: GambitActionId;
  remainingDuration: number;
}

/**
 * Immutable output produced by BaseAIService without mutating the input entity.
 */
export interface AIBehaviorResult {
  entity: CombatEntity;
  desiredVelocity: Vector2D;
  spawnedProjectiles?: Projectile[];
}

/**
 * Immutable output produced by RoutineService Gambit evaluation.
 */
export interface GambitTickResult {
  entity: CombatEntity;
  desiredVelocity: Vector2D | null;
}

/**
 * Per-drone battle accumulators tracked during a live simulation encounter.
 */
export interface DroneCombatTelemetry {
  damageDealt: number;
  kills: number;
  damageTaken: number;
  hitsEvaded: number;
  gambitsTriggered: number;
  gambitCounts: Partial<Record<GambitActionId, number>>;
  /** Per-action damage dealt while active and exact damage avoided (core_mechanics.md Section 8.11). */
  gambitImpact: Partial<Record<GambitActionId, GambitImpactStats>>;
  emergencyReboots: number;
}

/**
 * Exact impact accumulators for one Gambit action during a strike.
 * WHY: players cannot learn which rule won a fight from activation counts alone.
 */
export interface GambitImpactStats {
  /** Damage this drone dealt while the action was its active Gambit (a window, not a causal claim). */
  damageDealt: number;
  /** Damage of hits the action negated, by exact replay without its defences. */
  damageAvoided: number;
  /** Number of hits the action negated with a positive replayed damage. */
  hitsAvoided: number;
}

/**
 * One Gambit action's after-action row in a drone outcome.
 */
export interface GambitImpactRow extends GambitImpactStats {
  actionId: GambitActionId;
  fires: number;
}

/**
 * Per-drone lifecycle and combat telemetry snapshot recorded in post-battle settlement.
 */
export interface DroneOutcome {
  id: string;
  name: string;
  squadRole: SquadRole;
  hp: number;
  maxHp: number;
  status: 'ACTIVE' | 'WITHDRAWN' | 'DESTROYED';
  damageDealt: number;
  kills: number;
  damageTaken: number;
  hitsEvaded: number;
  gambitsTriggered: number;
  topGambitActionId: GambitActionId | null;
  /** One row per fired action, in routine priority order. */
  gambitImpact: GambitImpactRow[];
  emergencyReboots: number;
}

/**
 * Post-combat reward settlement snapshot returned to StrikeReport.
 */
export interface StrikeSettlement {
  success: boolean;
  durationSeconds: number;
  creditsEarned: number;
  polymerEarned: number;
  scrapEarned: number;
  /** Permanent Zenith Data awarded for kills and cleared waves (core_mechanics.md Section 6.7.1). */
  zenithDataEarned: number;
  convertedPolymerToScrap: number;
  /** True when every deployed drone was destroyed: run-bound resources and drones 2–5 are gone. */
  squadWiped: boolean;
  /** Drones destroyed in a strike that did not wipe the squad: scrapped with their parts (Section 6.8.3). Empty after a wipe. */
  scrappedDroneIds: string[];
  /** Scrap to repair every surviving drone to full hull after this strike (zero after a wipe). */
  repairScrapDue: number;
  /** Run-bound balances erased by the wipe (zero when `squadWiped` is false). */
  creditsLost: number;
  scrapLost: number;
  hullRemaining: number;
  maxHull: number;
  enemyName: string;
  wavesCleared?: number;
  totalWaves?: number;
  droneOutcomes?: DroneOutcome[];
}

/**
 * Represents a player drone or hostile unit inside the combat arena.
 */
export interface CombatEntity {
  id: string;
  name: string;
  type: 'PLAYER' | 'ENEMY';

  // Physics / Transform
  position: Vector2D;
  z: number;
  velocity: Vector2D;
  rotation: number;

  stats: {
    hp: number;
    maxHp: number;
    shields: number;
    maxShields: number;
    shieldRegenRate?: number;
    shieldEnergyCostPerRegen?: number;
    armorValue: number;
    armorType: ArmorType;
    evasionRate: number;
    stealthValue: number;
    energy: number;
    maxEnergy: number;
    energyRegen: number;
    energyDrain: number;
    bladeEnergyCost?: number;
    speed: number;
    maxSpeed: number;
    acceleration: number;
    weight: number;
    baseDamage: number;
    damageType: DamageType;
    critChance: number;
    critMultiplier: number;
    critArmorPenetration?: number;
    sensorRange: number;
    canBypassObstacleLOS?: boolean;
    effectiveReactionTime?: number;
    baseEffectiveReactionTime?: number;
    aoeRadius?: number;
    pulseCooldownSeconds?: number;
    arcLashDamage?: number;
    fireCooldownSeconds?: number;
    leadAimRatio?: number;
  };

  // AI / Logic
  state: AIState;
  archetype?: EnemyArchetype;
  /** Player drones only: hostile archetype ranked first by the sensor (Section 7.4). Absent means `NEAREST`. */
  targetPriority?: TargetPriority;
  squadRole?: SquadRole;
  masterId?: string;
  iffAccuracy?: number;
  chaosTimer?: number;
  iffGlitchTimer?: number;
  pulseTriggered?: boolean;
  /** Seconds since the Carrier's last bay launch (core_mechanics 6.10.1). */
  carrierLaunchTimer?: number;
  /** Adds this Carrier has launched this fight; capped by `CARRIER_MAX_ADDS_PER_FIGHT`. */
  carrierLaunchedCount?: number;
  /** Stalker only: the drone it has locked (core_mechanics 6.10.1b); it ignores every other drone. */
  stalkerLockTargetId?: string;
  /** Stalker only: seconds since its last landed hit (or since the lock began); the lock breaks at `lockBreakSeconds`. */
  stalkerLockTimer?: number;
  /** Stalker only: drone marked for a claw strike this tick; resolved in Phase 2c. */
  clawTargetId?: string;
  /** Set on a Carrier add: the launching Carrier's id. Adds pay no kill credit (core_mechanics 6.10.1). */
  carrierParentId?: string;
  /** Seconds since the EMP Warden's last Arc Lash. */
  arcLashTimer?: number;
  /** Player drone the EMP Warden marked for an Arc Lash this tick; resolved in Phase 2. */
  arcLashTargetId?: string;
  gambits: GambitRoutine[];
  activeGambit?: ActiveGambitState | null;
  gambitCooldowns?: Record<string, number>;
  gambitEvalTimer?: number;
  damageImmunityTimer?: number;
  evasionBonus?: number;
  postHitExtendedRetreat?: boolean;
  targetId?: string;
  lastSeenPos?: Vector2D;

  // State machine helpers
  stateTimer: number;
  retaliationTimer: number;
  strikeCooldown?: number;
  recoilTimer?: number;
  waypoint?: Vector2D;
  /** Closest distance reached to the current patrol waypoint, for the patrol progress watchdog (Sec 8.4). */
  patrolBestDistance?: number;
  /** Seconds since the patrol waypoint distance last improved (Sec 8.4). */
  patrolStallTimer?: number;

  // Visual / Status
  radius: number;
  color: string;
  hitFlash: number;
  visual?: UnitVisualProfile;
  empGroundingTimer?: number;
  rebootSurgeTimer?: number;
  stuckTimer?: number;
  escapeTimer?: number;
  escapeDirection?: Vector2D;
  /** Simulation time until which a cornered hostile keeps its committed breakout tangent (Sec 8.15.4). */
  corneredBreakoutUntil?: number;
  /** Committed breakout tangent side: +1 = target direction rotated +90 degrees, -1 = rotated -90 degrees. */
  corneredBreakoutSign?: 1 | -1;

  // Battle Telemetry
  telemetry?: DroneCombatTelemetry;
}

/**
 * Represents a flying projectile in the combat arena.
 */
export interface Projectile {
  id: string;
  position: Vector2D;
  velocity: Vector2D;
  damage: number;
  damageType: DamageType;
  sourceId: string;
  sourceType?: 'PLAYER' | 'ENEMY';
  targetId?: string;
  radius: number;
}

/**
 * Visual representation of an EMP pulse or other AoE effect.
 */
export interface PulseEffect {
  id: string;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  timer: number;
  duration: number;
}

/**
 * Decoupled, typed combat telemetry event emitted by pure simulation services and consumed
 * independently by ArenaVfxService and CombatAudioService via monotonic sequence cursors.
 */
export type CombatEventPayload =
  | {
      type: 'HIT';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      damageType: DamageType;
      totalDamage: number;
      isCrit: boolean;
      isKineticRam: boolean;
      isMelee?: boolean;
      shieldAbsorbed: boolean;
      shieldBroke: boolean;
      targetType: 'PLAYER' | 'ENEMY';
    }
  | {
      type: 'SHIELD_BREAK';
      entityId: string;
      x: number;
      y: number;
      z: number;
      radius: number;
    }
  | {
      type: 'PROJECTILE_FIRED';
      x: number;
      y: number;
      damageType: DamageType;
    }
  | {
      type: 'EMP_PULSE';
      x: number;
      y: number;
      maxRadius: number;
    }
  | {
      type: 'ARC_LASH';
      fromX: number;
      fromY: number;
      fromZ: number;
      toX: number;
      toY: number;
      toZ: number;
    }
  | {
      type: 'GAMBIT_TRIGGERED';
      entityId: string;
      x: number;
      y: number;
      z: number;
      actionId: GambitActionId;
      label: string;
    }
  | {
      type: 'WAVE_CLEARED';
      clearedWave: number;
      totalWaves: number;
    }
  | {
      type: 'WAVE_STARTED';
      wave: number;
      totalWaves: number;
    }
  | {
      type: 'COVER_DESTROYED';
      obstacleId: string;
      propKind?: ArenaPropKind;
      x: number;
      y: number;
      width: number;
      height: number;
      zHeight: number;
    }
  | {
      type: 'UNIT_DESTROYED';
      entityId: string;
      entityType: 'PLAYER' | 'ENEMY';
      x: number;
      y: number;
      z: number;
    };

export type CombatEvent = CombatEventPayload & { seq: number };

/**
 * State definition for the CombatStore and simulation context.
 */
export interface CombatState {
  entities: CombatEntity[];
  obstacles: AABB[];
  projectiles: Projectile[];
  pulses: PulseEffect[];
  combatEvents: CombatEvent[];
  eventSeq: number;
  deltaTime: number;
  timeElapsed: number;
  overdriveStartSeconds: number;
  isFinished: boolean;
  success: boolean;
  logs: string[];
  isPaused: boolean;
  simulationSpeed: 1 | 2;
  currentWave: number;
  totalWaves: number;
  waveTransitionTimer: number;
  wavesCleared: number;
}

/**
 * Contextual data provided to AI and Gambit evaluation during a tick.
 */
export interface BehaviorContext extends CombatState {
  nearbyEnemies?: CombatEntity[];
  currentTarget?: CombatEntity | null;
}
