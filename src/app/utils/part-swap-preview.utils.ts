import { ComputedShurikenStats } from '../services/shuriken-stats.service';
import { armorDamageReduction } from './damage-math.utils';

/** Which direction of change helps the drone. Drives the better/worse tone of a delta chip. */
type BetterDirection = 'higher' | 'lower';

/**
 * One stat the Workshop part picker previews. Labels and units match the Stats panel
 * (`DroneDiagnosticsPanel`) so a chip reads the same as the row it will change.
 */
interface PreviewedStat {
  readonly key: string;
  readonly unitLabel: string;
  readonly betterWhen: BetterDirection;
  /** Reads the displayed value from computed stats; percent stats are converted to points here. */
  readonly read: (stats: ComputedShurikenStats) => number;
  /** Decimal places shown; deltas that round to zero at this precision are hidden as noise. */
  readonly decimals: number;
  /** Text after the signed number, including its leading space when it needs one (" HP" vs "% evasion"). */
  readonly suffix: string;
}

/**
 * Stats shown as before/after chips. WHY this set: these are the rows a part swap can move in
 * the Stats panel. Damage type, crit multiplier, and LOS bypass are not numbers that add up, and
 * acceleration is omitted because the panel shows it weight-adjusted, so its raw delta would
 * disagree with the row the player sees.
 */
export const PART_PREVIEW_STATS: readonly PreviewedStat[] = [
  { key: 'maxHp', unitLabel: 'Hull', betterWhen: 'higher', read: (stats) => stats.maxHp, decimals: 0, suffix: ' HP' },
  { key: 'maxShields', unitLabel: 'Shields', betterWhen: 'higher', read: (stats) => stats.maxShields, decimals: 0, suffix: ' shield' },
  // Armor previews the share of hull damage it blocks, not the raw rating: past the 75% cap more armor blocks nothing (core_mechanics.md Section 5.1).
  { key: 'armorValue', unitLabel: 'Armor', betterWhen: 'higher', read: (stats) => armorDamageReduction(stats.armorValue) * 100, decimals: 0, suffix: '% blocked' },
  { key: 'evasionRate', unitLabel: 'Evasion', betterWhen: 'higher', read: (stats) => stats.evasionRate * 100, decimals: 0, suffix: '% evasion' },
  { key: 'stealthValue', unitLabel: 'Stealth', betterWhen: 'higher', read: (stats) => stats.stealthValue, decimals: 0, suffix: ' stealth' },
  { key: 'baseDamage', unitLabel: 'Damage per hit', betterWhen: 'higher', read: (stats) => stats.baseDamage, decimals: 0, suffix: ' dmg' },
  { key: 'critChance', unitLabel: 'Critical hits', betterWhen: 'higher', read: (stats) => stats.critChance * 100, decimals: 0, suffix: '% crit' },
  { key: 'bladeEnergyCost', unitLabel: 'Energy per hit', betterWhen: 'lower', read: (stats) => stats.bladeEnergyCost, decimals: 0, suffix: ' EU/hit' },
  { key: 'topSpeed', unitLabel: 'Top speed', betterWhen: 'higher', read: (stats) => stats.topSpeed, decimals: 0, suffix: ' u/s' },
  { key: 'weight', unitLabel: 'Weight', betterWhen: 'lower', read: (stats) => stats.weight, decimals: 1, suffix: ' kg' },
  { key: 'maxEnergy', unitLabel: 'Capacity', betterWhen: 'higher', read: (stats) => stats.maxEnergy, decimals: 0, suffix: ' EU' },
  { key: 'netEnergy', unitLabel: 'Net per second', betterWhen: 'higher', read: (stats) => stats.energyRegen - stats.energyDrain, decimals: 0, suffix: ' EU/s' },
  { key: 'sensorRange', unitLabel: 'Sensor range', betterWhen: 'higher', read: (stats) => stats.sensorRange, decimals: 0, suffix: 'u range' },
  { key: 'routineCapacity', unitLabel: 'Gambit slots', betterWhen: 'higher', read: (stats) => stats.routineCapacity, decimals: 0, suffix: ' gambit slots' },
  { key: 'effectiveReactionTime', unitLabel: 'Reaction time', betterWhen: 'lower', read: (stats) => stats.effectiveReactionTime, decimals: 2, suffix: 's reaction' },
];

/**
 * Yes/no abilities a part swap can add or remove. WHY: some parts earn their slot through an
 * ability rather than a number (the Terahertz Array sees through cover). Without a chip the
 * picker would show such a part as all losses.
 */
export const PART_PREVIEW_TRAITS: readonly {
  readonly key: string;
  readonly label: string;
  readonly read: (stats: ComputedShurikenStats) => boolean;
}[] = [
  { key: 'canBypassObstacleLOS', label: 'sees through cover', read: (stats) => stats.canBypassObstacleLOS },
];

/** One signed change a candidate part would cause, ready to render as a chip. */
export interface StatDelta {
  readonly key: string;
  /** Rounded signed change at the stat's display precision. */
  readonly change: number;
  /** Player-facing chip text, e.g. "+12 HP" or "−0.05s reaction". */
  readonly text: string;
  /** Whether the change helps the drone, judged by the stat's better direction. */
  readonly isImprovement: boolean;
  /** The Stats panel row this chip changes, for the accessible name. */
  readonly statLabel: string;
}

/**
 * Lists the stat changes between the equipped build and a candidate build. WHY: the Workshop
 * previews a part before the player equips it. Both inputs come from
 * `ShurikenStatsService.calculateStats`, so this only subtracts values the game already computes
 * and adds no mechanics of its own. Changes that round to zero are dropped so chips show only
 * what actually moves.
 */
export function computeStatDeltas(
  equippedStats: ComputedShurikenStats,
  candidateStats: ComputedShurikenStats,
): StatDelta[] {
  const deltas: StatDelta[] = [];
  for (const stat of PART_PREVIEW_STATS) {
    const precision = 10 ** stat.decimals;
    const rawChange = stat.read(candidateStats) - stat.read(equippedStats);
    const change = Math.round(rawChange * precision) / precision;
    if (!Number.isFinite(change) || change === 0) continue;
    const sign = change > 0 ? '+' : '−';
    // `change` is already rounded, so String() prints it without trailing zeros ("+1.5 kg", "+15 kg").
    const magnitude = String(Math.abs(change));
    deltas.push({
      key: stat.key,
      change,
      text: `${sign}${magnitude}${stat.suffix}`,
      isImprovement: stat.betterWhen === 'higher' ? change > 0 : change < 0,
      statLabel: stat.unitLabel,
    });
  }
  for (const trait of PART_PREVIEW_TRAITS) {
    const isGained = trait.read(candidateStats);
    if (isGained === trait.read(equippedStats)) continue;
    deltas.push({
      key: trait.key,
      change: isGained ? 1 : -1,
      text: `${isGained ? '+' : '−'}${trait.label}`,
      isImprovement: isGained,
      statLabel: 'Ability',
    });
  }
  return deltas;
}
