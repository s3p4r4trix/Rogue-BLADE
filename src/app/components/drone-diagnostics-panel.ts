import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { Shuriken } from '../models/hardware-model';
import { ComputedShurikenStats } from '../services/shuriken-stats.service';
import { armorDamageReduction } from '../utils/damage-math.utils';

interface StatRow {
  readonly label: string;
  readonly value: string;
  /** Optional text color class for values that signal a problem or a highlight. */
  readonly tone?: string;
}

interface StatGroup {
  readonly title: string;
  readonly rows: StatRow[];
}

/**
 * Read-only stat sheet for the active drone, shown beside the part pickers in the Workshop.
 * WHY a row table: the previous four nested stat boxes with "01 // SURVIVAL" headings forced
 * players to hunt across a grid; one labeled list reads top to bottom on any screen width.
 */
@Component({
  selector: 'app-drone-diagnostics-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <section data-testid="drone-diagnostics-hud"
             aria-labelledby="drone-stats-heading"
             class="substrata-panel sx-accent-cyan border border-cyan-500/40 p-4 sm:p-5 space-y-4">
      <div class="sx-divider flex flex-wrap items-center justify-between gap-2">
        <h2 id="drone-stats-heading" class="sx-title text-sm text-cyan-300">Stats</h2>
        <span class="sx-chip"
              [ngClass]="stats().isDeployable
                ? 'border-emerald-500/70 bg-emerald-950/50 text-emerald-300'
                : 'border-rose-500/70 bg-rose-950/50 text-rose-300'">
          {{ stats().isDeployable ? 'Flight ready' : 'Cannot deploy' }}
        </span>
      </div>

      @if (!stats().isDeployable) {
        <ul role="alert" class="border-l-2 border-rose-500 pl-3 text-sm text-rose-200 space-y-1">
          @for (err of stats().validationErrors; track err) {
            <li>{{ err }}</li>
          }
        </ul>
      }

      @for (group of statGroups(); track group.title) {
        <div>
          <h3 class="sx-label text-cyan-300/90 mb-1.5">{{ group.title }}</h3>
          <dl class="text-sm divide-y divide-white/5">
            @for (row of group.rows; track row.label) {
              <div class="flex justify-between items-baseline gap-3 py-1">
                <dt class="text-slate-300">{{ row.label }}</dt>
                <dd class="sx-readout text-right" [ngClass]="row.tone ?? 'text-white'">{{ row.value }}</dd>
              </div>
            }
          </dl>
        </div>
      }

      <div>
        <div class="flex justify-between text-xs text-slate-400 mb-1">
          <span>Thrust left after weight</span>
          <span class="sx-readout" [ngClass]="thrustEfficiencyPercent() <= 0 ? 'text-rose-300' : 'text-cyan-300'">{{ thrustEfficiencyPercent() }}%</span>
        </div>
        <div class="sx-meter w-full h-2">
          <div class="h-full transition-[width] duration-200"
               [ngClass]="stats().weight > maxWeight ? 'bg-rose-500' : 'bg-cyan-400'"
               [style.width.%]="thrustEfficiencyPercent()"></div>
        </div>
      </div>
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DroneDiagnosticsPanel {
  readonly stats = input.required<ComputedShurikenStats>();
  readonly shuriken = input.required<Shuriken>();
  protected readonly maxWeight = COMBAT_CONFIG.PHYSICS.MAX_DEPLOYABLE_WEIGHT;

  /**
   * Computes remaining thrust efficiency from core_mechanics.md Sec 4.1:
   * weightFactor = max(0, 1 - baseWeight / 1000).
   */
  thrustEfficiencyPercent(): number {
    const factor = Math.max(
      0,
      1 - this.stats().weight / COMBAT_CONFIG.PHYSICS.WEIGHT_SCALE_DIVISOR
    );
    return Math.round(factor * 100);
  }

  /**
   * Computes actual in-combat acceleration after mass penalty (core_mechanics.md Sec 4.1).
   */
  effectiveAcceleration(): number {
    const factor = Math.max(
      0,
      1 - this.stats().weight / COMBAT_CONFIG.PHYSICS.WEIGHT_SCALE_DIVISOR
    );
    return Math.round(this.stats().acceleration * factor);
  }

  netEnergyPerSec(): number {
    return this.stats().energyRegen - this.stats().energyDrain;
  }

  /** Groups every stat into labeled rows; formatting lives here so the template stays a loop. */
  readonly statGroups = computed<StatGroup[]>(() => {
    const stats = this.stats();
    const netEnergy = this.netEnergyPerSec();
    const offenseRows: StatRow[] = [
      { label: 'Damage per hit', value: `${stats.baseDamage} ${stats.damageType.toLowerCase()}`, tone: 'text-amber-300' },
      { label: 'Critical hits', value: `${(stats.critChance * 100).toFixed(0)}% for ${stats.critMultiplier}x` },
    ];
    if (stats.bladeEnergyCost > 0) {
      offenseRows.push({ label: 'Energy per hit', value: `-${stats.bladeEnergyCost} EU` });
    }
    return [
      {
        title: 'Survival',
        rows: [
          { label: 'Hull', value: `${stats.maxHp} HP` },
          { label: 'Shields', value: `${stats.maxShields} (+${stats.shieldRegenRate}/s)`, tone: 'text-cyan-300' },
          { label: 'Armor', value: `${stats.armorValue} (blocks ${Math.round(armorDamageReduction(stats.armorValue) * 100)}%)` },
          { label: 'Evasion', value: `${(stats.evasionRate * 100).toFixed(0)}%` },
          { label: 'Stealth', value: `${stats.stealthValue}` },
        ],
      },
      {
        title: 'Movement',
        rows: [
          { label: 'Top speed', value: `${stats.topSpeed} u/s` },
          { label: 'Acceleration', value: `${this.effectiveAcceleration()} u/s²` },
          {
            label: 'Weight',
            value: `${stats.weight} kg`,
            tone: stats.weight > this.maxWeight ? 'text-rose-300' : 'text-emerald-300',
          },
        ],
      },
      { title: 'Offense', rows: offenseRows },
      {
        title: 'Energy',
        rows: [
          { label: 'Capacity', value: `${stats.maxEnergy} EU`, tone: 'text-cyan-300' },
          { label: 'Regen / drain', value: `+${stats.energyRegen} / -${stats.energyDrain} per s` },
          {
            label: 'Net per second',
            value: `${netEnergy >= 0 ? '+' : ''}${netEnergy} EU`,
            tone: netEnergy >= 0 ? 'text-emerald-300' : 'text-amber-300',
          },
        ],
      },
      {
        title: 'Combat AI',
        rows: [
          { label: 'Gambit slots', value: `${stats.routineCapacity}` },
          { label: 'Reaction time', value: `${stats.effectiveReactionTime.toFixed(2)}s` },
          {
            label: 'Sensor range',
            value: `${stats.sensorRange}u${stats.canBypassObstacleLOS ? ' (sees through walls)' : ''}`,
          },
          {
            label: 'Kills / time flown',
            value: `${this.shuriken().stats.enemiesKilled} / ${this.shuriken().stats.timeOnline}s`,
          },
        ],
      },
    ];
  });
}
