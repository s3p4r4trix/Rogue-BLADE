import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { Shuriken } from '../models/hardware-model';
import { ComputedShurikenStats } from '../services/shuriken-stats.service';

@Component({
  selector: 'app-drone-diagnostics-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div data-testid="drone-diagnostics-hud"
         class="relative substrata-panel sx-accent-cyan border border-cyan-500/45 p-4 sm:p-5 space-y-4 overflow-hidden">
      <!-- Schematic Corner Reticles -->
      <span class="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-cyan-400"></span>
      <span class="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-cyan-400"></span>

      <div class="sx-divider flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full"
                [ngClass]="stats().isDeployable ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'"></span>
          <h3 class="text-cyan-300 font-bold uppercase tracking-[0.18em] text-xs sm:text-sm">
            OVERHEAD SCHEMATIC // SYSTEM DIAGNOSTICS
          </h3>
        </div>
        <span class="sx-chip text-[11px]"
              [ngClass]="stats().isDeployable
                ? 'border-emerald-500/60 bg-emerald-950/50 text-emerald-300'
                : 'border-rose-500/60 bg-rose-950/50 text-rose-300'">
          {{ stats().isDeployable ? 'FLIGHT READY' : 'INVALID BUILD' }}
        </span>
      </div>

      @if (!stats().isDeployable) {
        <div class="sx-well sx-accent-rose p-3 border-rose-600/70 bg-rose-950/40 text-xs text-rose-200 space-y-1">
          @for (err of stats().validationErrors; track err) {
            <div>! {{ err }}</div>
          }
        </div>
      }

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        <!-- Survival & Defense -->
        <div class="sx-well p-3 space-y-2">
          <div class="text-cyan-300 sx-label sx-divider pb-1.5 font-bold">
            01 // Survival
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Hull HP</span>
            <span class="sx-readout text-right text-white">{{ stats().maxHp }} HP</span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Shields</span>
            <span class="sx-readout text-right text-cyan-300">
              {{ stats().maxShields }} SH (+{{ stats().shieldRegenRate }} SH/s)
            </span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Armor</span>
            <span class="sx-readout text-right text-white">-{{ stats().armorValue }} DMG</span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Evasion / Stealth</span>
            <span class="sx-readout text-right text-white">
              {{ (stats().evasionRate * 100).toFixed(0) }}% / {{ stats().stealthValue }} STL
            </span>
          </div>
        </div>

        <!-- Mobility & Mass -->
        <div class="sx-well p-3 space-y-2">
          <div class="text-cyan-300 sx-label sx-divider pb-1.5 font-bold">
            02 // Mobility
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Top Speed</span>
            <span class="sx-readout text-right text-white">{{ stats().topSpeed }} u/s</span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Effective Accel</span>
            <span class="sx-readout text-right text-white">{{ effectiveAcceleration() }} u/s²</span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Total Mass</span>
            <span class="sx-readout text-right"
                  [ngClass]="stats().weight > maxWeight ? 'text-rose-400' : 'text-emerald-300'">
              {{ stats().weight }} kg
            </span>
          </div>
          <div class="flex justify-between items-baseline gap-3 text-[11px]">
            <span class="text-emerald-100/45 shrink-0">Thrust Efficiency</span>
            <span class="sx-readout font-mono"
                  [ngClass]="thrustEfficiencyPercent() <= 0 ? 'text-rose-400' : 'text-cyan-300'">
              {{ thrustEfficiencyPercent() }}%
            </span>
          </div>
          <div class="sx-meter w-full h-2">
            <div class="h-full transition-all duration-200"
                 [ngClass]="stats().weight > maxWeight ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-400 to-cyan-400'"
                 [style.width.%]="thrustEfficiencyPercent()"></div>
          </div>
        </div>

        <!-- Offense & Energy -->
        <div class="sx-well sx-accent-amber p-3 space-y-2">
          <div class="text-amber-300 sx-label sx-divider pb-1.5 font-bold">
            03 // Offense &amp; Energy
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Strike DMG</span>
            <span class="sx-readout text-right text-amber-300">
              {{ stats().baseDamage }} DMG ({{ stats().damageType }})
            </span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Crit Chance / Mult</span>
            <span class="sx-readout text-right text-white">
              {{ (stats().critChance * 100).toFixed(0) }}% ({{ stats().critMultiplier }}x)
            </span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Energy Pool</span>
            <span class="sx-readout text-right text-cyan-300">{{ stats().maxEnergy }} EU</span>
          </div>
          <div class="flex justify-between items-baseline gap-3">
            <span class="text-emerald-100/55 shrink-0">Net Energy</span>
            <span class="sx-readout text-right"
                  [ngClass]="netEnergyPerSec() >= 0 ? 'text-emerald-300' : 'text-amber-300'">
              +{{ stats().energyRegen }} / -{{ stats().energyDrain }} EU/s ({{ netEnergyPerSec() >= 0 ? '+' : '' }}{{ netEnergyPerSec() }} EU/s)
            </span>
          </div>
          @if (stats().bladeEnergyCost > 0) {
            <div class="flex justify-between items-baseline gap-3">
              <span class="text-emerald-100/55 shrink-0">Blade Hit Cost</span>
              <span class="sx-readout text-right text-cyan-300">-{{ stats().bladeEnergyCost }} EU/hit</span>
            </div>
          }
        </div>

        <!-- Compute & Sensors -->
        <div class="sx-well sx-accent-emerald p-3 space-y-2 sm:col-span-2 lg:col-span-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 justify-between">
            <div>
              <span class="text-emerald-100/55 shrink-0">Gambit Slots:</span>
              <span class="sx-readout text-right text-emerald-300 ml-1">{{ stats().routineCapacity }}</span>
            </div>
            <div>
              <span class="text-emerald-100/55 shrink-0">Reaction Time:</span>
              <span class="sx-readout text-right text-amber-300 ml-1">
                {{ stats().effectiveReactionTime.toFixed(2) }}s
              </span>
            </div>
            <div>
              <span class="text-emerald-100/55 shrink-0">Sensor Range:</span>
              <span class="sx-readout text-right text-cyan-300 ml-1">
                {{ stats().sensorRange }}u{{ stats().canBypassObstacleLOS ? ' (Terahertz Wall-Lock)' : '' }}
              </span>
            </div>
            <div>
              <span class="text-emerald-100/55 shrink-0">Kills / Flight Time:</span>
              <span class="sx-readout text-right text-white ml-1">
                {{ shuriken().stats.enemiesKilled }} / {{ shuriken().stats.timeOnline }}s
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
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
}
