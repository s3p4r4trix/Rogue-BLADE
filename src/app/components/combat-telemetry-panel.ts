import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CombatStore } from '../services/combat-store';

@Component({
  selector: 'app-combat-telemetry-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col gap-4 bg-[#050110]/90 border border-green-900/40 p-4 rounded-lg">
      <h3 class="text-xs font-bold uppercase tracking-widest text-green-400 border-b border-green-900/40 pb-2">
        Tactical Telemetry
      </h3>

      <!-- Hostile Vitals -->
      <div class="p-3 border border-red-900/40 bg-red-950/10 rounded space-y-2">
        <div class="flex justify-between items-center text-xs font-bold uppercase text-red-400">
          <span>Hostile Targets</span>
          <span>WAVE {{ combatStore.currentWave() }}/{{ combatStore.totalWaves() }}</span>
        </div>
        @for (enemy of combatStore.enemyEntities(); track enemy.id) {
          <div class="space-y-1 pt-1 border-t border-red-900/30 first:border-t-0 first:pt-0">
            <div class="flex justify-between items-center text-xs">
              <span class="font-bold text-red-200">{{ enemy.name }}</span>
              <span class="text-red-300 font-mono">
                {{ ceilVal(enemy.stats.hp) }} / {{ enemy.stats.maxHp }} HP
              </span>
            </div>
            <div class="w-full h-2 bg-red-950/50 rounded overflow-hidden">
              <div class="h-full bg-red-500 transition-all duration-200"
                   [style.width.%]="percent(enemy.stats.hp, enemy.stats.maxHp)"></div>
            </div>

            @if (enemy.stats.maxShields > 0) {
              <div class="flex justify-between items-center text-xs text-blue-300 pt-1">
                <span>Shields</span>
                <span>{{ ceilVal(enemy.stats.shields) }} / {{ enemy.stats.maxShields }}</span>
              </div>
              <div class="w-full h-1.5 bg-blue-950/50 rounded overflow-hidden">
                <div class="h-full bg-blue-400 transition-all duration-200"
                     [style.width.%]="percent(enemy.stats.shields, enemy.stats.maxShields)"></div>
              </div>
            }
          </div>
        } @empty {
          <p class="text-xs text-red-700 italic">Acquiring hostile signature...</p>
        }
      </div>

      <!-- Drone Vitals -->
      @for (drone of combatStore.squadStatuses(); track drone.id) {
        <div class="p-3 border border-cyan-900/40 bg-cyan-950/10 rounded space-y-2">
          <div class="flex flex-wrap justify-between items-center gap-2">
            <span class="text-xs font-bold text-cyan-300">{{ drone.name }}</span>
            <div class="flex items-center gap-1.5">
              @if (drone.damageImmunityTimer > 0) {
                <span class="px-1.5 py-0.5 text-xs bg-cyan-500/20 border border-cyan-400 text-cyan-200 font-bold">
                  FLARE
                </span>
              }
              <span class="px-1.5 py-0.5 text-xs border border-cyan-800 bg-black/50 text-cyan-400 font-bold">
                {{ drone.activeGambit ? drone.activeGambit.actionId.replace('act_', '').toUpperCase() : drone.state }}
              </span>
            </div>
          </div>

          <div class="space-y-1">
            <div class="flex justify-between text-xs text-gray-300">
              <span>Hull</span>
              <span>{{ ceilVal(drone.hp) }} / {{ drone.maxHp }}</span>
            </div>
            <div class="w-full h-2 bg-gray-900 rounded overflow-hidden">
              <div class="h-full bg-green-500 transition-all duration-200"
                   [style.width.%]="percent(drone.hp, drone.maxHp)"></div>
            </div>
          </div>

          @if (drone.maxShields > 0) {
            <div class="space-y-1">
              <div class="flex justify-between text-xs text-blue-300">
                <span>Shields</span>
                <span>{{ ceilVal(drone.shields) }} / {{ drone.maxShields }}</span>
              </div>
              <div class="w-full h-1.5 bg-gray-900 rounded overflow-hidden">
                <div class="h-full bg-blue-400 transition-all duration-200"
                     [style.width.%]="percent(drone.shields, drone.maxShields)"></div>
              </div>
            </div>
          }

          <div class="space-y-1">
            <div class="flex justify-between text-xs text-cyan-300">
              <span>Energy</span>
              <span>{{ ceilVal(drone.energy) }} / {{ drone.maxEnergy }}</span>
            </div>
            <div class="w-full h-1.5 bg-gray-900 rounded overflow-hidden">
              <div class="h-full bg-cyan-400 transition-all duration-200"
                   [style.width.%]="percent(drone.energy, drone.maxEnergy)"></div>
            </div>
          </div>
        </div>
      }

      <!-- Combat Event Feed -->
      <div class="border border-green-900/30 bg-black/70 p-3 rounded">
        <div class="text-xs font-bold uppercase text-green-500 mb-2">Combat Log</div>
        <div class="h-44 overflow-y-auto space-y-1 pr-1 text-xs font-mono">
          @for (entry of recentLogs(); track $index) {
            <div [ngClass]="getLogClass(entry)">{{ entry }}</div>
          } @empty {
            <div class="text-gray-500 italic">Awaiting combat events...</div>
          }
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CombatTelemetryPanel {
  readonly combatStore = inject(CombatStore);

  readonly recentLogs = computed(() => [...this.combatStore.logs()].reverse());

  ceilVal(value: number): number {
    return Math.ceil(value);
  }

  percent(value: number, max: number): number {
    if (max <= 0) return 0;
    return Math.max(0, Math.min(100, (value / max) * 100));
  }

  getLogClass(logContent: string): string {
    if (logContent.includes('[CRITICAL]')) return 'text-red-400 font-bold';
    if (logContent.includes('[GAMBIT]')) return 'text-cyan-300 font-bold';
    if (logContent.includes('[HOSTILE]')) return 'text-orange-400';
    if (logContent.includes('[SYSTEM]')) return 'text-purple-300';
    if (logContent.includes('[EVADED]')) return 'text-gray-400 italic';
    return 'text-green-400';
  }
}
