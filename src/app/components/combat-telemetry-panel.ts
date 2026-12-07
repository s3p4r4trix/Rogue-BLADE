import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { SquadRole } from '../models/hardware-model';
import { CombatStore } from '../services/combat-store';
import {
  SQUAD_ROLE_SHORT_LABEL,
  getDroneStatusLabel,
  getDroneVitalStatus
} from '../utils/squad-display.utils';
import { getBayNumber } from '../utils/squad-link.utils';

@Component({
  selector: 'app-combat-telemetry-panel',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="flex flex-col gap-3 bg-[#050110]/90 border border-green-900/40 p-3 sm:p-4 rounded-lg min-w-0">
      <h3 class="text-xs font-bold uppercase tracking-widest text-green-400 border-b border-green-900/40 pb-2">
        Tactical Telemetry
      </h3>

      <!-- Hostile Vitals -->
      <div data-testid="telemetry-hostiles"
           class="p-2.5 sm:p-3 border border-red-900/40 bg-red-950/10 rounded space-y-2 min-w-0">
        <div class="flex justify-between items-center text-xs font-bold uppercase text-red-400">
          <span>Hostile Targets</span>
          <span>WAVE {{ combatStore.currentWave() }}/{{ combatStore.totalWaves() }}</span>
        </div>
        @for (enemy of combatStore.enemyEntities(); track enemy.id; let idx = $index) {
          <div data-testid="hostile-row"
               class="space-y-1 pt-1.5 border-t border-red-900/30 first:border-t-0 first:pt-0 min-w-0">
            <div class="flex items-center gap-1.5 text-xs min-w-0">
              <span class="px-1 py-0.5 text-[10px] font-bold bg-red-950/80 border border-red-700/60 text-red-300 shrink-0">
                H{{ idx + 1 }}
              </span>
              <span class="font-bold text-red-200 truncate min-w-0">{{ enemy.name }}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 min-w-0">
              <div class="space-y-0.5 min-w-0">
                <div class="text-[10px] text-red-300 font-mono truncate">
                  HP {{ ceilVal(enemy.stats.hp) }}/{{ enemy.stats.maxHp }}
                </div>
                <div class="w-full h-1.5 bg-red-950/50 rounded overflow-hidden">
                  <div class="h-full bg-red-500 transition-all duration-200"
                       [style.width.%]="percent(enemy.stats.hp, enemy.stats.maxHp)"></div>
                </div>
              </div>
              @if (enemy.stats.maxShields > 0) {
                <div class="space-y-0.5 min-w-0">
                  <div class="text-[10px] text-blue-300 font-mono truncate">
                    SH {{ ceilVal(enemy.stats.shields) }}/{{ enemy.stats.maxShields }}
                  </div>
                  <div class="w-full h-1.5 bg-blue-950/50 rounded overflow-hidden">
                    <div class="h-full bg-blue-400 transition-all duration-200"
                         [style.width.%]="percent(enemy.stats.shields, enemy.stats.maxShields)"></div>
                  </div>
                </div>
              }
            </div>
          </div>
        } @empty {
          <p class="text-xs text-red-700 italic">Acquiring hostile signature...</p>
        }
      </div>

      <!-- Squad Vitals -->
      <div data-testid="telemetry-squad"
           class="p-2.5 sm:p-3 border border-cyan-900/40 bg-cyan-950/10 rounded space-y-2 min-w-0">
        <div class="flex justify-between items-center text-xs font-bold uppercase text-cyan-400">
          <span>Squad Vitals</span>
          <span>{{ activeDroneCount() }}/{{ combatStore.squadStatuses().length }} ACTIVE</span>
        </div>

        @for (drone of combatStore.squadStatuses(); track drone.id; let idx = $index) {
          @let vitalStatus = getVitalStatus(drone.hp, drone.state);
          @let statusLabel = getStatusLabel(drone);
          <div data-testid="drone-row"
               class="space-y-1.5 pt-1.5 border-t border-cyan-900/30 first:border-t-0 first:pt-0 min-w-0"
               [class.opacity-50]="vitalStatus !== 'ACTIVE'">
            <div class="flex items-center justify-between gap-1.5 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="px-1 py-0.5 text-[10px] font-bold bg-black/70 border border-cyan-800 text-cyan-300 shrink-0">
                  B{{ getBayNum(drone.id, idx) }}
                </span>
                <span class="text-xs font-bold text-cyan-200 truncate min-w-0">{{ drone.name }}</span>
                <span class="px-1 py-0.5 text-[10px] font-bold border shrink-0"
                      [ngClass]="getRoleBadgeClass(drone.squadRole)">
                  {{ roleShortLabel[drone.squadRole] }}
                </span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                @if (vitalStatus === 'ACTIVE' && drone.damageImmunityTimer > 0) {
                  <span class="px-1 py-0.5 text-[10px] bg-cyan-500/20 border border-cyan-400 text-cyan-200 font-bold">
                    FLARE
                  </span>
                }
                <span class="px-1.5 py-0.5 text-[10px] border font-bold"
                      [ngClass]="getStatusBadgeClass(statusLabel, vitalStatus)">
                  {{ statusLabel }}
                </span>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2 min-w-0">
              <div class="space-y-0.5 min-w-0">
                <div class="text-[10px] text-gray-300 font-mono truncate">
                  HP {{ ceilVal(drone.hp) }}/{{ drone.maxHp }}
                </div>
                <div class="w-full h-1.5 bg-gray-900 rounded overflow-hidden">
                  <div class="h-full bg-green-500 transition-all duration-200"
                       [style.width.%]="percent(drone.hp, drone.maxHp)"></div>
                </div>
              </div>

              <div class="space-y-0.5 min-w-0">
                <div class="text-[10px] text-blue-300 font-mono truncate">
                  {{ drone.maxShields > 0 ? 'SH ' + ceilVal(drone.shields) + '/' + drone.maxShields : 'SH --' }}
                </div>
                <div class="w-full h-1.5 bg-gray-900 rounded overflow-hidden">
                  <div class="h-full bg-blue-400 transition-all duration-200"
                       [style.width.%]="drone.maxShields > 0 ? percent(drone.shields, drone.maxShields) : 0"></div>
                </div>
              </div>

              <div class="space-y-0.5 min-w-0">
                <div class="text-[10px] text-cyan-300 font-mono truncate">
                  EN {{ ceilVal(drone.energy) }}/{{ drone.maxEnergy }}
                </div>
                <div class="w-full h-1.5 bg-gray-900 rounded overflow-hidden">
                  <div class="h-full bg-cyan-400 transition-all duration-200"
                       [style.width.%]="percent(drone.energy, drone.maxEnergy)"></div>
                </div>
              </div>
            </div>
          </div>
        }
      </div>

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
  protected readonly roleShortLabel = SQUAD_ROLE_SHORT_LABEL;

  readonly activeDroneCount = computed(() => this.combatStore.activePlayerEntities().length);
  readonly recentLogs = computed(() => [...this.combatStore.logs()].reverse());

  getBayNum(id: string, fallbackIndex: number): number {
    return getBayNumber(id, fallbackIndex);
  }

  getVitalStatus = getDroneVitalStatus;
  getStatusLabel = getDroneStatusLabel;

  getRoleBadgeClass(role: SquadRole): string {
    if (role === 'MASTER') return 'border-amber-600 text-amber-300 bg-amber-950/30';
    if (role === 'SLAVE') return 'border-purple-600 text-purple-300 bg-purple-950/30';
    return 'border-cyan-800 text-cyan-300 bg-black/40';
  }

  getStatusBadgeClass(statusLabel: string, vitalStatus: string): string {
    if (vitalStatus !== 'ACTIVE') return 'border-gray-700 text-gray-400 bg-black/50';
    if (statusLabel === 'CHAOS') return 'border-fuchsia-500 text-fuchsia-300 bg-fuchsia-950/40';
    return 'border-cyan-800 bg-black/50 text-cyan-400';
  }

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
