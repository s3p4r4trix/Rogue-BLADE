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
    <div class="substrata-panel flex flex-col gap-3 border border-rose-500/35 p-3 sm:p-4 min-w-0">
      <h3 class="sx-title sx-divider text-xs text-rose-300">
        Tactical telemetry
      </h3>

      <!-- Hostile Vitals -->
      <div data-testid="telemetry-hostiles"
           class="sx-well p-2.5 sm:p-3 border-rose-800/60 bg-rose-950/15 space-y-2 min-w-0">
        <div class="flex justify-between items-center text-xs font-semibold text-rose-300">
          <span>Hostile targets</span>
          <span>Wave <span class="sx-readout">{{ combatStore.currentWave() }}/{{ combatStore.totalWaves() }}</span></span>
        </div>
        @for (enemy of combatStore.enemyEntities(); track enemy.id; let idx = $index) {
          <div data-testid="hostile-row"
               class="space-y-1 pt-1.5 border-t border-rose-900/35 first:border-t-0 first:pt-0 min-w-0">
            <div class="flex items-center gap-1.5 text-xs min-w-0">
              <span class="sx-readout px-1 py-0.5 text-xs bg-rose-950/80 border border-rose-700/60 text-rose-300 shrink-0">
                H{{ idx + 1 }}
              </span>
              <span class="font-semibold text-rose-200 truncate min-w-0">{{ enemy.name }}</span>
            </div>
            <div class="grid grid-cols-2 gap-2 min-w-0">
              <div class="space-y-0.5 min-w-0">
                <div class="text-xs text-rose-300 truncate">
                  HP <span class="sx-readout">{{ ceilVal(enemy.stats.hp) }}/{{ enemy.stats.maxHp }}</span>
                </div>
                <div class="sx-meter w-full h-1.5">
                  <div class="h-full bg-rose-500"
                       [style.width.%]="percent(enemy.stats.hp, enemy.stats.maxHp)"></div>
                </div>
              </div>
              @if (enemy.stats.maxShields > 0) {
                <div class="space-y-0.5 min-w-0">
                  <div class="text-xs text-sky-300 truncate">
                    SH <span class="sx-readout">{{ ceilVal(enemy.stats.shields) }}/{{ enemy.stats.maxShields }}</span>
                  </div>
                  <div class="sx-meter w-full h-1.5">
                    <div class="h-full bg-sky-400"
                         [style.width.%]="percent(enemy.stats.shields, enemy.stats.maxShields)"></div>
                  </div>
                </div>
              }
            </div>
          </div>
        } @empty {
          <p class="text-xs text-rose-400/75 italic">Acquiring hostile signature...</p>
        }
      </div>

      <!-- Squad Vitals -->
      <div data-testid="telemetry-squad"
           class="sx-well p-2.5 sm:p-3 border-cyan-800/50 bg-cyan-950/15 space-y-2 min-w-0">
        <div class="flex justify-between items-center text-xs font-semibold text-cyan-300">
          <span>Squad vitals</span>
          <span><span class="sx-readout">{{ activeDroneCount() }}/{{ combatStore.squadStatuses().length }}</span> active</span>
        </div>

        @for (drone of combatStore.squadStatuses(); track drone.id; let idx = $index) {
          @let vitalStatus = getVitalStatus(drone.hp, drone.state);
          @let statusLabel = getStatusLabel(drone);
          <div data-testid="drone-row"
               class="space-y-1.5 pt-1.5 border-t border-cyan-900/35 first:border-t-0 first:pt-0 min-w-0"
               [class.opacity-50]="vitalStatus !== 'ACTIVE'">
            <div class="flex items-center justify-between gap-1.5 min-w-0">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="sx-readout px-1 py-0.5 text-xs bg-black/70 border border-cyan-800 text-cyan-300 shrink-0">
                  B{{ getBayNum(drone.id, idx) }}
                </span>
                <span class="text-xs font-semibold text-cyan-200 truncate min-w-0">{{ drone.name }}</span>
                <span class="px-1 py-0.5 text-xs font-semibold border shrink-0"
                      [ngClass]="getRoleBadgeClass(drone.squadRole)">
                  {{ roleShortLabel[drone.squadRole] }}
                </span>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                @if (vitalStatus === 'ACTIVE' && drone.damageImmunityTimer > 0) {
                  <span class="px-1 py-0.5 text-xs bg-cyan-500/20 border border-cyan-400 text-cyan-200 font-semibold">
                    Flare
                  </span>
                }
                <span class="px-1.5 py-0.5 text-xs border font-semibold"
                      [ngClass]="getStatusBadgeClass(statusLabel, vitalStatus)">
                  {{ statusLabel }}
                </span>
              </div>
            </div>

            <div class="grid grid-cols-3 gap-2 min-w-0">
              <div class="space-y-0.5 min-w-0">
                <div class="text-xs text-slate-300 truncate">
                  HP <span class="sx-readout">{{ ceilVal(drone.hp) }}/{{ drone.maxHp }}</span>
                </div>
                <div class="sx-meter w-full h-1.5">
                  <div class="h-full bg-emerald-400"
                       [style.width.%]="percent(drone.hp, drone.maxHp)"></div>
                </div>
              </div>

              <div class="space-y-0.5 min-w-0">
                <div class="text-xs text-sky-300 truncate">
                  SH <span class="sx-readout">{{ drone.maxShields > 0 ? ceilVal(drone.shields) + '/' + drone.maxShields : '--' }}</span>
                </div>
                <div class="sx-meter w-full h-1.5">
                  <div class="h-full bg-sky-400"
                       [style.width.%]="drone.maxShields > 0 ? percent(drone.shields, drone.maxShields) : 0"></div>
                </div>
              </div>

              <div class="space-y-0.5 min-w-0">
                <div class="text-xs text-cyan-300 truncate">
                  EN <span class="sx-readout">{{ ceilVal(drone.energy) }}/{{ drone.maxEnergy }}</span>
                </div>
                <div class="sx-meter w-full h-1.5">
                  <div class="h-full bg-cyan-400"
                       [style.width.%]="percent(drone.energy, drone.maxEnergy)"></div>
                </div>
              </div>
            </div>
          </div>
        }
      </div>

      <!-- Combat Event Feed -->
      <div class="sx-well p-3 border-white/10 bg-black/70">
        <div class="sx-label text-emerald-300 mb-2">Combat log</div>
        <div class="h-44 overflow-y-auto space-y-1 pr-1 text-xs">
          @for (entry of recentLogs(); track $index) {
            <div [ngClass]="getLogClass(entry)">{{ entry }}</div>
          } @empty {
            <div class="text-slate-500 italic">Awaiting combat events...</div>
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
    if (role === 'SLAVE') return 'border-teal-500/60 text-teal-200 bg-teal-950/45';
    return 'border-cyan-800 text-cyan-300 bg-black/40';
  }

  getStatusBadgeClass(statusLabel: string, vitalStatus: string): string {
    if (vitalStatus !== 'ACTIVE') return 'border-slate-700 text-slate-400 bg-black/50';
    if (statusLabel === 'Chaos') return 'border-fuchsia-500 text-fuchsia-300 bg-fuchsia-950/40';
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
    if (logContent.includes('[CRITICAL]')) return 'text-rose-400 font-bold';
    if (logContent.includes('[GAMBIT]')) return 'text-cyan-300 font-bold';
    if (logContent.includes('[HOSTILE]')) return 'text-orange-400';
    if (logContent.includes('[SYSTEM]')) return 'text-teal-300';
    if (logContent.includes('[EVADED]')) return 'text-slate-400 italic';
    return 'text-emerald-400';
  }
}
