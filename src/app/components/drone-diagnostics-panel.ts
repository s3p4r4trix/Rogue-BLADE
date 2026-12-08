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
         class="relative substrata-panel border border-cyan-500/45 p-4 sm:p-5 space-y-4 overflow-hidden">
      <!-- Schematic Corner Reticles -->
      <span class="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-cyan-400"></span>
      <span class="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-cyan-400"></span>
      <span class="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-cyan-400"></span>
      <span class="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-cyan-400"></span>

      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-cyan-500/30 pb-2">
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full"
                [ngClass]="stats().isDeployable ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'"></span>
          <h3 class="text-cyan-300 font-bold uppercase tracking-widest text-xs sm:text-sm">
            OVERHEAD SCHEMATIC // SYSTEM DIAGNOSTICS
          </h3>
        </div>
        <span class="text-xs font-bold uppercase px-2 py-0.5 border"
              [ngClass]="stats().isDeployable
                ? 'border-emerald-500/60 bg-emerald-950/50 text-emerald-300'
                : 'border-rose-500/60 bg-rose-950/50 text-rose-300'">
          {{ stats().isDeployable ? 'FLIGHT READY' : 'INVALID BUILD' }}
        </span>
      </div>

      @if (!stats().isDeployable) {
        <div class="p-3 border border-rose-600/70 bg-rose-950/35 text-xs text-rose-200 space-y-1">
          @for (err of stats().validationErrors; track err) {
            <div>! {{ err }}</div>
          }
        </div>
      }

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        <!-- Survival & Defense -->
        <div class="p-3 bg-black/50 border border-cyan-500/25 space-y-2">
          <div class="text-cyan-300 font-bold uppercase border-b border-cyan-500/20 pb-1 tracking-wider">
            01 // Survival
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Hull HP</span>
            <span class="font-bold text-white">{{ stats().maxHp }} HP</span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Shields</span>
            <span class="font-bold text-cyan-300">
              {{ stats().maxShields }} SH (+{{ stats().shieldRegenRate }} SH/s)
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Armor</span>
            <span class="font-bold text-white">-{{ stats().armorValue }} DMG</span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Evasion / Stealth</span>
            <span class="font-bold text-white">
              {{ (stats().evasionRate * 100).toFixed(0) }}% / {{ stats().stealthValue }} STL
            </span>
          </div>
        </div>

        <!-- Mobility & Mass -->
        <div class="p-3 bg-black/50 border border-cyan-500/25 space-y-2">
          <div class="text-cyan-300 font-bold uppercase border-b border-cyan-500/20 pb-1 tracking-wider">
            02 // Mobility
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Top Speed</span>
            <span class="font-bold text-white">{{ stats().topSpeed }} u/s</span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Effective Accel</span>
            <span class="font-bold text-white">{{ effectiveAcceleration() }} u/s²</span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Total Mass</span>
            <span class="font-bold"
                  [ngClass]="stats().weight > maxWeight ? 'text-rose-400' : 'text-emerald-300'">
              {{ stats().weight }} kg
            </span>
          </div>
          <div class="flex justify-between text-[11px]">
            <span class="text-emerald-100/55">Thrust Efficiency</span>
            <span class="font-mono"
                  [ngClass]="thrustEfficiencyPercent() <= 0 ? 'text-rose-400' : 'text-cyan-300'">
              {{ thrustEfficiencyPercent() }}%
            </span>
          </div>
          <div class="w-full h-1.5 bg-gray-900 overflow-hidden">
            <div class="h-full transition-all duration-200"
                 [ngClass]="stats().weight > maxWeight ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-400 to-cyan-400'"
                 [style.width.%]="thrustEfficiencyPercent()"></div>
          </div>
        </div>

        <!-- Offense & Energy -->
        <div class="p-3 bg-black/50 border border-amber-500/25 space-y-2">
          <div class="text-amber-300 font-bold uppercase border-b border-amber-500/20 pb-1 tracking-wider">
            03 // Offense &amp; Energy
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Strike DMG</span>
            <span class="font-bold text-amber-300">
              {{ stats().baseDamage }} DMG ({{ stats().damageType }})
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Crit Chance / Mult</span>
            <span class="font-bold text-white">
              {{ (stats().critChance * 100).toFixed(0) }}% ({{ stats().critMultiplier }}x)
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Energy Pool</span>
            <span class="font-bold text-cyan-300">{{ stats().maxEnergy }} EU</span>
          </div>
          <div class="flex justify-between">
            <span class="text-emerald-100/65">Net Energy</span>
            <span class="font-bold"
                  [ngClass]="netEnergyPerSec() >= 0 ? 'text-emerald-300' : 'text-amber-300'">
              +{{ stats().energyRegen }} / -{{ stats().energyDrain }} EU/s ({{ netEnergyPerSec() >= 0 ? '+' : '' }}{{ netEnergyPerSec() }} EU/s)
            </span>
          </div>
          @if (stats().bladeEnergyCost > 0) {
            <div class="flex justify-between">
              <span class="text-emerald-100/65">Blade Hit Cost</span>
              <span class="font-bold text-cyan-300">-{{ stats().bladeEnergyCost }} EU/hit</span>
            </div>
          }
        </div>

        <!-- Compute & Sensors -->
        <div class="p-3 bg-black/50 border border-emerald-500/25 space-y-2 sm:col-span-2 lg:col-span-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 justify-between">
            <div>
              <span class="text-emerald-100/65">Gambit Slots:</span>
              <span class="font-bold text-emerald-300 ml-1">{{ stats().routineCapacity }}</span>
            </div>
            <div>
              <span class="text-emerald-100/65">Reaction Time:</span>
              <span class="font-bold text-amber-300 ml-1">
                {{ stats().effectiveReactionTime.toFixed(2) }}s
              </span>
            </div>
            <div>
              <span class="text-emerald-100/65">Sensor Range:</span>
              <span class="font-bold text-cyan-300 ml-1">
                {{ stats().sensorRange }}u{{ stats().canBypassObstacleLOS ? ' (Terahertz Wall-Lock)' : '' }}
              </span>
            </div>
            <div>
              <span class="text-emerald-100/65">Kills / Flight Time:</span>
              <span class="font-bold text-white ml-1">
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
