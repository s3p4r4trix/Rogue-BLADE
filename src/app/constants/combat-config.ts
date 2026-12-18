import { GambitActionId } from '../models/gambit-model';
import { MissionDifficulty } from '../models/mission-model';

export interface GambitActionConfig {
  energyCost: number;
  duration: number;
  cooldown: number;
  speedMult: number;
  evasionBonus?: number;
  orbitRadius?: number;
  flankDistance?: number;
}

export interface TierScalingConfig {
  hpMult: number;
  shieldMult: number;
  fireRateSeconds: number;
  leadAimRatio: number;
  /** Multiplier on hostile weapon damage (projectiles and Arc Lash) so higher tiers hit harder, not only faster. */
  damageMult: number;
}

/**
 * Global Combat Configuration Constants.
 * Central source of truth for AI timings, distances, physics thresholds, Gambit actions, and Tier scaling.
 */
export const COMBAT_CONFIG = {
  /** Size of the square arena in pixels/units. */
  ARENA_SIZE: 800,

  /** AI State Machine Timings (seconds). */
  AI_TIMINGS: {
    SEARCH_SCAN_TIME: 2,
    SEARCH_TOTAL_TIME: 3,
    RETREAT_DURATION: 0.45,
    EXTENDED_RETREAT_DURATION: 0.65,
    STRIKE_COOLDOWN: 0.45,
    FIRE_RATE: 2.0
  },

  /** Distances and Ranges (pixels/units). */
  RANGES: {
    RADAR_RANGE: 400,
    MELEE_RANGE_BASE: 30,
    MELEE_RANGE_BUFFER: 15,
    RETREAT_DISTANCE: 105,
    EXTENDED_RETREAT_DISTANCE: 155,
    STRIKE_HIT_THRESHOLD: 10,
    DEFAULT_ORBIT_RADIUS: 130,
    FLANK_OFFSET_DISTANCE: 100,
    COVER_ARRIVAL_RADIUS: 12
  },

  /** Physics and Navigation Thresholds. */
  PHYSICS: {
    MIN_STRIKE_SPEED_RATIO: 0.4,
    POST_STRIKE_FRICTION_MULT: 0.8,
    MAX_MOMENTUM_MULTIPLIER: 3.0,
    /** Divisor in the Kinetic momentum formula (Sec 4.2): mult = 1 + speed * weight / MOMENTUM_DIVISOR. */
    MOMENTUM_DIVISOR: 30000,
    /** Armor at which hull damage is halved (Sec 5.1): reduction = armor / (armor + ARMOR_HALF_VALUE). */
    ARMOR_HALF_VALUE: 25,
    /** Ceiling on armor damage reduction (Sec 5.1), so no hull is immune. */
    MAX_ARMOR_REDUCTION: 0.75,
    TURN_SNAP_ACCEL_MULT: 2.2,
    ENEMY_HIT_RECOIL_BASE: 85,
    ENEMY_HIT_RECOIL_RAM_MULT: 1.65,
    ENEMY_HIT_RECOIL_MIN_WEIGHT_SCALE: 0.35,
    ENEMY_HIT_RECOIL_DURATION: 0.18,
    OBSTACLE_COLLISION_PASSES: 2,
    OBSTACLE_BOUNCE_DAMPING: 0.2,
    /** Max swept contacts (hit + slide) resolved per tick before the entity halts at the last contact (Sec 8.4). */
    OBSTACLE_SWEEP_MAX_CONTACTS: 3,
    /** Outward separation applied at each swept contact so float error never starts the next sweep inside cover (Sec 8.4). */
    OBSTACLE_SWEEP_CONTACT_SKIN: 0.001,
    EMP_GROUNDING_DURATION: 3.0,
    MAX_DEPLOYABLE_WEIGHT: 999,
    WEIGHT_SCALE_DIVISOR: 1000,
    MIN_REACTION_TIME_FLOOR: 0.15,
    STUCK_SPEED_THRESHOLD_RATIO: 0.2,
    STUCK_DURATION_LIMIT: 0.5,
    ESCAPE_SWEEP_DISTANCE: 1000,
    ESCAPE_RECOVERY_SPEED_RATIO: 0.5,
    ESCAPE_TIMEOUT: 0.5,
    /** Hostile heading clearance below which Cornered Breakout swaps to a strafe tangent (Sec 8.15.4). */
    CORNERED_CLEARANCE_THRESHOLD: 48,
    /** Seconds a cornered hostile commits to its breakout tangent before re-checking (Sec 8.15.4). */
    CORNERED_BREAKOUT_COMMIT_SECONDS: 1.0,
    PROJECTILE_SPEED: 300,
    PROJECTILE_RADIUS: 3,
    LEAD_AIM_MAX_SECONDS: 1.2,
    STEALTH_RANGE_PENALTY_PER_POINT: 3,
    MIN_DETECTION_RANGE: 80,
    MAX_EVASION_CAP: 0.75,
    STUN_DURATION: 1.5,
    REBOOT_DURATION: 3.0,
    REBOOT_SURGE_DURATION: 3.0,
    REBOOT_RESTORE_RATIO: 0.3,
    REBOOT_SURGE_MULTIPLIER: 1.5,
    REBOOT_VULNERABILITY_MULT: 1.5,
    UNPOWERED_BLADE_DAMAGE_MULT: 0.5,
    OVERDRIVE_STEP_SECONDS: 10,
    OVERDRIVE_DAMAGE_STEP: 0.25
  },

  /** 16-Direction Context Steering parameters (core_mechanics.md Section 8.4). */
  CONTEXT_STEERING: {
    DIRECTIONS: 16,
    LOOKAHEAD_BASE: 48,
    LOOKAHEAD_SPEED_FACTOR: 0.45,
    OBSTACLE_CLEARANCE_MARGIN: 2,
    OBSTACLE_DANGER_WEIGHT: 1.0,
    NEIGHBOR_DANGER_BLEED: 0.45,
    WALL_DANGER_MARGIN: 48,
    WALL_DANGER_WEIGHT: 0.95,
    ALLY_SEPARATION_PADDING: 56,
    ALLY_SEPARATION_DANGER_WEIGHT: 0.9,
    ALLY_SEPARATION_INTEREST_WEIGHT: 0.45,
    MOMENTUM_CONTINUITY_WEIGHT: 0.15,
    SYMMETRY_TIEBREAK_WEIGHT: 0.03
  },

  /** Base AI fluid movement parameters (core_mechanics.md Section 8.3). */
  BASE_AI_MOVEMENT: {
    ORBIT_OUTWARD_START: 0.72,
    ORBIT_OUTWARD_END: -0.35,
    ORBIT_TANGENT_WEIGHT: 0.95,
    PURSUIT_STRAIGHTEN_DISTANCE: 90,
    PURSUIT_CURVE_FULL_DISTANCE: 260,
    PURSUIT_CURVE_MAX_BLEND: 0.42,
    PURSUIT_TANGENT_LOCK_THRESHOLD: 0.15,
    PATROL_SWEEP_RADIUS: 190,
    PATROL_ARRIVAL_RADIUS: 20,
    PATROL_WAYPOINT_SLOTS: 5,
    PATROL_STEP_SLOTS: 2,
    /** Seconds of no progress toward the patrol waypoint before the unit gives up on it (Sec 8.4 patrol watchdog). */
    PATROL_STALL_TIMEOUT: 3,
    /** Pixels the distance to the waypoint must shrink below its best so far to count as progress. */
    PATROL_PROGRESS_MIN_GAIN: 10
  },

  /** Zenith enemy archetype movement parameters (core_mechanics.md Section 8.10). */
  ARCHETYPE_AI: {
    SCYTHE_DRONE: {
      preferredRangeMin: 210,
      preferredRangeMax: 300,
      kiteSpeedMult: 0.95,
      strafeSpeedMult: 0.85,
      advanceSpeedMult: 0.7,
      kiteRadialWeight: 0.85,
      kiteTangentWeight: 0.55,
      advanceRadialWeight: 0.55,
      advanceTangentWeight: 0.75,
      strafeFlipPeriod: 2.6
    },
    GUARDIAN_UNIT: {
      preferredRangeMin: 190,
      preferredRangeMax: 290,
      strafeSpeedMult: 0.65,
      coverAnchorWeight: 0.45,
      coverAnchorMinDist: 35,
      radialAdjustWeight: 0.45,
      strafeFlipPeriod: 3.4
    },
    PHALANX_TANK: {
      preferredRangeMin: 110,
      preferredRangeMax: 175,
      advanceSpeedMult: 0.65,
      screenSpeedMult: 0.7,
      holdSwaySpeedMult: 0.25,
      soloStrafeSpeedMult: 0.3,
      screenOffsetDistance: 95,
      screenMaxFraction: 0.55,
      screenStationTolerance: 20
    },
    EMP_WARDEN: {
      pulseRangeMin: 95,
      pulseRangeMax: 135,
      cooldownRangeMin: 155,
      cooldownRangeMax: 215,
      pulseChargeWindow: 1.2,
      weaveSpeedMult: 0.8,
      weaveFrequency: 2.4,
      weaveRadialAmp: 0.35,
      approachRadialWeight: 0.8,
      approachTangentWeight: 0.6,
      backoffRadialWeight: 0.7,
      backoffTangentWeight: 0.7,
      defaultAoeRadius: 150,
      /** Arc Lash reach; matches the pulse dive band so the Warden lashes while closing to pulse. */
      arcLashRange: 130,
      /** Gross damage multiplier against STUNNED drones, turning the pulse stun into a damage window. */
      arcLashStunnedDamageMult: 2.0
    },
    /** Elite support unit; every value is a placeholder until the Section 6.10.6 sim gate. */
    CARRIER: {
      /** Distance band from the target the Carrier tries to hold, so escorts stay between it and the squad. */
      holdRangeMin: 260,
      holdRangeMax: 340,
      retreatSpeedMult: 0.8,
      advanceSpeedMult: 0.5,
      holdSwaySpeedMult: 0.2,
      /** Seconds from fight start (or wave spawn) until the first launch. */
      firstLaunchDelaySeconds: 3,
      /** Seconds between launches. */
      launchCooldownSeconds: 5,
      /** At most this many of one Carrier's adds alive at once. */
      maxAddsAlive: 3,
      /** At most this many adds launched by one Carrier in a fight. */
      maxAddsPerFight: 6,
      /** Template launched from the bay. */
      addTemplateId: 'SCYTHE_DRONE',
      /** Spawn offset from the Carrier centre, in px, spread around the bay. */
      launchOffset: 30
    },
    /** Elite hunter; every value is a placeholder until the Section 6.10.6 sim gate. */
    STALKER: {
      /** Centre-to-centre distance at which a claw lands. */
      clawRange: 34,
      /** Seconds between claw strikes. */
      clawCooldownSeconds: 1.0,
      /** The lock breaks after this many seconds without a landed hit; the Stalker then locks anew. */
      lockBreakSeconds: 8
    }
  },

  /** Damage Effectiveness Matrix against Armor Types. */
  EFFECTIVENESS_MATRIX: {
    SLASHING: { UNARMORED: 1.5, HEAVY_ARMOR: 0.6, ENERGY_SHIELD: 0.8 },
    KINETIC: { UNARMORED: 1.0, HEAVY_ARMOR: 1.5, ENERGY_SHIELD: 0.5 },
    ENERGY: { UNARMORED: 1.0, HEAVY_ARMOR: 1.0, ENERGY_SHIELD: 2.0 },
    EMP: { UNARMORED: 0.0, HEAVY_ARMOR: 0.0, ENERGY_SHIELD: 1.0 }
  } as Record<string, Record<string, number>>,

  /** Parameter table for all 8 Gambit actions (core_mechanics.md Section 7.2). */
  GAMBIT_ACTIONS: {
    act_hit_and_run: { energyCost: 8, duration: 1.5, cooldown: 2.5, speedMult: 1.25 },
    act_kinetic_ram: { energyCost: 30, duration: 1.8, cooldown: 4.0, speedMult: 1.35 },
    act_piercing_dash: { energyCost: 35, duration: 1.0, cooldown: 5.0, speedMult: 1.5 },
    act_flank_maneuver: {
      energyCost: 15,
      duration: 1.5,
      cooldown: 3.5,
      speedMult: 1.15,
      flankDistance: 100
    },
    act_take_cover: { energyCost: 10, duration: 2.0, cooldown: 4.0, speedMult: 1.1 },
    act_evasive_orbit: {
      energyCost: 8,
      duration: 1.8,
      cooldown: 3.0,
      speedMult: 1.15,
      evasionBonus: 0.25,
      orbitRadius: 130
    },
    act_intercept_target: { energyCost: 6, duration: 1.5, cooldown: 2.5, speedMult: 1.15 },
    act_shield_flare: { energyCost: 40, duration: 1.5, cooldown: 6.0, speedMult: 1.0 },
    act_focus_master_target: { energyCost: 0, duration: 1.5, cooldown: 2.0, speedMult: 1.15 }
  } as Record<GambitActionId, GambitActionConfig>,

  /** Milestone 2 Swarm coordination, wave transition, and withdrawal thresholds (core_mechanics.md Sections 2.H, 6.4, 8.9). */
  SWARM: {
    MAX_DRONE_BAYS: 5,
    MAX_SLAVES_PER_MASTER: 4,
    SLAVE_LATENCY_MULT: 0.85,
    IFF_GLITCH_DURATION: 0.5,
    CHAOS_MODE_DURATION: 5.0,
    WITHDRAWAL_HP_THRESHOLD: 0.2,
    FLEE_SPEED_MULT: 1.2,
    WITHDRAWAL_EDGE_RADIUS: 30,
    WAVE_TRANSITION_DURATION: 1.5,
    WAVE_DEFEAT_SALVAGE_BONUS: 0.2
  },

  /** Tier scaling configuration for enemy archetypes (core_mechanics.md Section 6.3). */
  TIER_SCALING: {
    'Tier I (Low)': { hpMult: 1.0, shieldMult: 1.0, fireRateSeconds: 2.0, leadAimRatio: 0.25, damageMult: 1.0 },
    'Tier II (Moderate)': { hpMult: 1.4, shieldMult: 1.4, fireRateSeconds: 1.3, leadAimRatio: 0.4, damageMult: 1.25 },
    'Tier III (High)': { hpMult: 1.85, shieldMult: 1.85, fireRateSeconds: 0.7, leadAimRatio: 0.55, damageMult: 1.6 },
    'Tier IV (Extreme)': { hpMult: 2.3, shieldMult: 2.3, fireRateSeconds: 0.5, leadAimRatio: 0.7, damageMult: 2.9 }
  } as Record<MissionDifficulty, TierScalingConfig>
} as const;
