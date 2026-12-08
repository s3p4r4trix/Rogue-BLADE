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
    RETREAT_DURATION: 1.0,
    EXTENDED_RETREAT_DURATION: 1.4,
    FIRE_RATE: 2.0
  },

  /** Distances and Ranges (pixels/units). */
  RANGES: {
    RADAR_RANGE: 400,
    MELEE_RANGE_BASE: 30,
    MELEE_RANGE_BUFFER: 15,
    RETREAT_DISTANCE: 150,
    EXTENDED_RETREAT_DISTANCE: 220,
    STRIKE_HIT_THRESHOLD: 10,
    DEFAULT_ORBIT_RADIUS: 130,
    FLANK_OFFSET_DISTANCE: 100
  },

  /** Physics and Navigation Thresholds. */
  PHYSICS: {
    MIN_STRIKE_SPEED_RATIO: 0.4,
    BASE_FEELER_LENGTH: 40,
    SPEED_LOOKAHEAD_FACTOR: 0.5,
    MAX_AVOIDANCE_FORCE: 250,
    POST_STRIKE_FRICTION_MULT: 0.8,
    MAX_MOMENTUM_MULTIPLIER: 5.0,
    EMP_GROUNDING_DURATION: 3.0,
    MAX_DEPLOYABLE_WEIGHT: 999,
    WEIGHT_SCALE_DIVISOR: 1000,
    MIN_REACTION_TIME_FLOOR: 0.15,
    STUCK_SPEED_THRESHOLD_RATIO: 0.2,
    STUCK_DURATION_LIMIT: 0.5,
    ESCAPE_SWEEP_DISTANCE: 1000,
    ESCAPE_RECOVERY_SPEED_RATIO: 0.5,
    ESCAPE_TIMEOUT: 0.5,
    PROJECTILE_SPEED: 300,
    PROJECTILE_RADIUS: 3,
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

  /** Damage Effectiveness Matrix against Armor Types. */
  EFFECTIVENESS_MATRIX: {
    SLASHING: { UNARMORED: 1.5, HEAVY_ARMOR: 0.4, ENERGY_SHIELD: 0.8 },
    KINETIC: { UNARMORED: 1.0, HEAVY_ARMOR: 1.5, ENERGY_SHIELD: 0.5 },
    ENERGY: { UNARMORED: 1.0, HEAVY_ARMOR: 1.0, ENERGY_SHIELD: 2.0 },
    EMP: { UNARMORED: 0.0, HEAVY_ARMOR: 0.0, ENERGY_SHIELD: 1.0 }
  } as Record<string, Record<string, number>>,

  /** Parameter table for all 8 Gambit actions (core_mechanics.md Section 7.2). */
  GAMBIT_ACTIONS: {
    act_hit_and_run: { energyCost: 8, duration: 1.5, cooldown: 2.5, speedMult: 1.25 },
    act_kinetic_ram: { energyCost: 30, duration: 1.8, cooldown: 4.0, speedMult: 1.35 },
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
    'Tier I (Low)': { hpMult: 1.0, shieldMult: 1.0, fireRateSeconds: 2.0 },
    'Tier II (Moderate)': { hpMult: 1.6, shieldMult: 1.6, fireRateSeconds: 1.3 },
    'Tier III (High)': { hpMult: 2.4, shieldMult: 2.4, fireRateSeconds: 0.7 },
    'Tier IV (Extreme)': { hpMult: 3.2, shieldMult: 3.2, fireRateSeconds: 0.5 }
  } as Record<MissionDifficulty, TierScalingConfig>,

  RUN_SCALE_STEP: 0.02,
  RUN_SCALE_MAX: 1.5
} as const;
