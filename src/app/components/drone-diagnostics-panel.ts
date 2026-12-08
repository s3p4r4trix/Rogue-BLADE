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
    <div class="bg-black/60 border border-blue-900/40 p-4 sm:p-5 neuro-panel space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-blue-900/40 pb-2">
        <h3 class="text-blue-400 font-bold uppercase tracking-wider text-sm">
          System Diagnostics
        </h3>
        <span class="text-xs font-bold uppercase"
              [ngClass]="stats().isDeployable ? 'text-green-400' : 'text-red-400'">
          {{ stats().isDeployable ? 'FLIGHT READY' : 'INVALID BUILD' }}
        </span>
      </div>

      @if (!stats().isDeployable) {
        <div class="p-3 border border-red-700 bg-red-950/30 text-xs text-red-300 space-y-1">
          @for (err of stats().validationErrors; track err) {
            <div>! {{ err }}</div>
          }
        </div>
      }

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <!-- Survival & Defense -->
        <div class="p-3 bg-blue-950/20 border border-blue-900/30 space-y-2">
          <div class="text-blue-400 font-bold uppercase border-b border-blue-900/30 pb-1">
            Survival
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Hull HP</span>
            <span class="font-bold text-white">{{ stats().maxHp }} HP</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Shields</span>
            <span class="font-bold text-cyan-300">
              {{ stats().maxShields }} SH (+{{ stats().shieldRegenRate }} SH/s)
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Armor</span>
            <span class="font-bold text-white">-{{ stats().armorValue }} DMG</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Evasion / Stealth</span>
            <span class="font-bold text-white">
              {{ (stats().evasionRate * 100).toFixed(0) }}% / {{ stats().stealthValue }} STL
            </span>
          </div>
        </div>

        <!-- Mobility & Mass -->
        <div class="p-3 bg-blue-950/20 border border-blue-900/30 space-y-2">
          <div class="text-blue-400 font-bold uppercase border-b border-blue-900/30 pb-1">
            Mobility
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Top Speed</span>
            <span class="font-bold text-white">{{ stats().topSpeed }} u/s</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Effective Accel</span>
            <span class="font-bold text-white">{{ effectiveAcceleration() }} u/s²</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Total Mass</span>
            <span class="font-bold"
                  [ngClass]="stats().weight > maxWeight ? 'text-red-400' : 'text-green-400'">
              {{ stats().weight }} kg
            </span>
          </div>
          <div class="flex justify-between text-[11px]">
            <span class="text-gray-500">Thrust Efficiency</span>
            <span class="font-mono"
                  [ngClass]="thrustEfficiencyPercent() <= 0 ? 'text-red-400' : 'text-blue-300'">
              {{ thrustEfficiencyPercent() }}%
            </span>
          </div>
          <div class="w-full h-1.5 bg-gray-900 overflow-hidden">
            <div class="h-full transition-all duration-200"
                 [ngClass]="stats().weight > maxWeight ? 'bg-red-500' : 'bg-blue-500'"
                 [style.width.%]="thrustEfficiencyPercent()"></div>
          </div>
        </div>

        <!-- Offense & Energy -->
        <div class="p-3 bg-blue-950/20 border border-blue-900/30 space-y-2">
          <div class="text-blue-400 font-bold uppercase border-b border-blue-900/30 pb-1">
            Offense &amp; Energy
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Strike DMG</span>
            <span class="font-bold text-orange-300">
              {{ stats().baseDamage }} DMG ({{ stats().damageType }})
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Crit Chance / Mult</span>
            <span class="font-bold text-white">
              {{ (stats().critChance * 100).toFixed(0) }}% ({{ stats().critMultiplier }}x)
            </span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Energy Pool</span>
            <span class="font-bold text-cyan-300">{{ stats().maxEnergy }} EU</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400">Net Energy</span>
            <span class="font-bold"
                  [ngClass]="netEnergyPerSec() >= 0 ? 'text-green-400' : 'text-yellow-400'">
              +{{ stats().energyRegen }} / -{{ stats().energyDrain }} EU/s ({{ netEnergyPerSec() >= 0 ? '+' : '' }}{{ netEnergyPerSec() }} EU/s)
            </span>
          </div>
          @if (stats().bladeEnergyCost > 0) {
            <div class="flex justify-between">
              <span class="text-gray-400">Blade Hit Cost</span>
              <span class="font-bold text-cyan-300">-{{ stats().bladeEnergyCost }} EU/hit</span>
            </div>
          }
        </div>

        <!-- Compute & Sensors -->
        <div class="p-3 bg-blue-950/20 border border-blue-900/30 space-y-2 sm:col-span-2 lg:col-span-3">
          <div class="flex flex-wrap gap-x-6 gap-y-2 justify-between">
            <div>
              <span class="text-gray-400">Gambit Slots:</span>
              <span class="font-bold text-green-400 ml-1">{{ stats().routineCapacity }}</span>
            </div>
            <div>
              <span class="text-gray-400">Reaction Time:</span>
              <span class="font-bold text-purple-300 ml-1">
                {{ stats().effectiveReactionTime.toFixed(2) }}s
              </span>
            </div>
            <div>
              <span class="text-gray-400">Sensor Range:</span>
              <span class="font-bold text-cyan-300 ml-1">
                {{ stats().sensorRange }}u{{ stats().canBypassObstacleLOS ? ' (Terahertz Wall-Lock)' : '' }}
              </span>
            </div>
            <div>
              <span class="text-gray-400">Kills / Flight Time:</span>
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
