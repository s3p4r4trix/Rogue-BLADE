import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { MissionContract } from '../models/mission-model';
import { CombatAudioService } from '../services/combat-audio.service';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';

@Component({
  selector: 'app-liberation-strike',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="substrata-room-stage sx-accent-rose text-rose-100 p-4 sm:p-6 font-mono">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/liberation.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-6">
        <header class="sx-page-header flex flex-wrap items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="sx-btn bg-black/55 text-rose-300 border border-rose-700/70 hover:border-rose-400 hover:bg-rose-950/60 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-black tracking-[0.2em] text-rose-300 drop-shadow-[0_0_12px_rgba(251,113,133,0.35)]">
                LIBERATION STRIKE
              </h1>
              <p class="sx-label text-amber-300/75 mt-0.5">Select Contract &amp; Deploy Squad</p>
            </div>
          </div>
        </header>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Pre-Flight Checklist -->
          <section class="lg:col-span-4 substrata-panel border border-rose-500/40 p-4 sm:p-5 space-y-4">
            <h2 class="sx-title sx-divider text-sm sm:text-base text-rose-300">
              Pre-Flight Check
            </h2>

            <div class="space-y-3">
              @for (status of swarmStatus(); track status.shuriken.id) {
                <div class="sx-well p-3 space-y-2"
                     [ngClass]="status.isFit ? 'sx-accent-emerald border-emerald-700/80 bg-emerald-950/25' : 'border-rose-800/80 bg-black/60'">
                  <div class="flex justify-between items-center gap-2">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="font-bold text-sm truncate"
                            [ngClass]="status.isFit ? 'text-green-300' : 'text-red-300'">
                        {{ status.shuriken.name }}
                      </span>
                      <span data-testid="preflight-role"
                            class="sx-chip px-1.5 shrink-0"
                            [ngClass]="status.shuriken.coordinationMode === 'MASTER'
                              ? 'border-amber-600 text-amber-300'
                              : status.shuriken.coordinationMode === 'SLAVE'
                                ? 'border-purple-600 text-purple-300'
                                : 'border-cyan-700 text-cyan-300'">
                        {{ roleShortLabel[status.shuriken.coordinationMode] }}
                      </span>
                    </div>
                    <span class="sx-chip text-[10px] shrink-0"
                          [ngClass]="status.isFit ? 'text-emerald-300 border-emerald-600 bg-emerald-950/50' : 'text-rose-300 border-rose-700 bg-rose-950/40'">
                      {{ status.isFit ? 'READY' : 'UNFIT' }}
                    </span>
                  </div>
                  <div class="sx-readout font-normal text-[11px] text-gray-300/85 tracking-wide">
                    Valid Gambits: {{ status.validRoutines }} | Mass: {{ status.weight }} kg
                  </div>
                  <div class="flex gap-2">
                    <button (click)="configureShuriken(status.shuriken.id)"
                            class="sx-btn flex-1 py-2 text-xs border border-emerald-700 bg-black/40 text-emerald-300 hover:bg-emerald-900/30 hover:border-emerald-400 uppercase min-h-[38px]">
                      Gambits
                    </button>
                    <a routerLink="/hardware"
                       (click)="configureHardware(status.shuriken.id)"
                       class="sx-btn flex-1 py-2 text-xs border border-cyan-700 bg-black/40 text-cyan-300 hover:bg-cyan-900/30 hover:border-cyan-400 uppercase text-center min-h-[38px] inline-flex items-center justify-center">
                      Hardware
                    </a>
                  </div>
                </div>
              }
            </div>

            <div class="pt-3 space-y-3 bg-[linear-gradient(90deg,rgba(251,113,133,0.45),transparent)] bg-[length:100%_1px] bg-top bg-no-repeat">
              <p class="text-xs text-center"
                 [ngClass]="isLaunchReady() ? 'text-green-400' : 'text-red-400 font-bold'">
                {{
                  isLaunchReady()
                    ? 'Squad verified for autonomous deployment.'
                    : 'Assign >= 1 valid Gambit and valid hardware build.'
                }}
              </p>
              <button (click)="deploySwarm()"
                      [disabled]="!isLaunchReady() || !selectedContract()"
                      class="sx-btn w-full py-3 uppercase font-black text-xs tracking-[0.3em] border min-h-[48px]"
                      [ngClass]="isLaunchReady() && selectedContract()
                        ? 'bg-rose-900/45 border-rose-400 text-rose-100 hover:bg-rose-800/60 cursor-pointer shadow-[inset_0_0_20px_rgba(244,63,94,0.3)]'
                        : 'bg-black border-red-900/40 text-red-800 opacity-50 cursor-not-allowed'">
                [ DEPLOY STRIKE ]
              </button>
              @if (isLaunchReady() && !selectedContract()) {
                <p class="text-xs text-red-400 text-center">Select a bounty contract to deploy.</p>
              }
            </div>
          </section>

          <!-- Bounty Board -->
          <section class="lg:col-span-8 space-y-4">
            <div class="flex flex-wrap justify-between items-center gap-2">
              <h2 class="sx-title text-sm sm:text-base text-rose-300">Active Contracts</h2>
              <button (click)="refreshContracts()"
                      class="sx-btn bg-black/55 text-rose-300 border border-rose-800 hover:bg-rose-900/40 hover:border-rose-500 px-4 py-2 text-xs uppercase min-h-[38px]">
                Refresh Intel
              </button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              @for (contract of availableContracts(); track contract.id) {
                @let preview = getScaledEnemyPreview(contract);
                @let waves = contract.totalWaves ?? 1;
                <div (click)="selectContract(contract)"
                     [attr.data-selected]="selectedContract()?.id === contract.id"
                     class="substrata-panel border-2 p-4 flex flex-col gap-3 cursor-pointer transition-[border-color,background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5"
                     [ngClass]="selectedContract()?.id === contract.id
                       ? 'border-rose-400 bg-rose-950/45 ring-1 ring-inset ring-rose-400/70 shadow-[inset_0_0_28px_rgba(244,63,94,0.3)]'
                       : 'border-rose-900/60 hover:border-rose-500/80'">
                  <div class="flex justify-between items-center gap-2">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <span class="sx-chip border-rose-500/60 bg-black/50 text-rose-300">
                        {{ contract.difficulty }}
                      </span>
                      <span data-testid="contract-wave-count"
                            class="sx-chip border-amber-500/60 bg-black/50 text-amber-300">
                        {{ waves }} {{ waves === 1 ? 'WAVE' : 'WAVES' }}
                      </span>
                      @if (selectedContract()?.id === contract.id) {
                        <span data-testid="contract-selected-badge"
                              class="sx-chip bg-rose-500 border-rose-300 text-black">
                          SELECTED
                        </span>
                      }
                    </div>
                    <span class="sx-readout font-normal text-[11px] text-gray-400 shrink-0">OD {{ contract.durationSeconds }}s</span>
                  </div>

                  <div>
                    <h3 class="text-base font-black text-white uppercase tracking-wider">{{ contract.targetName }}</h3>
                    <p class="text-xs text-gray-300/85 leading-relaxed mt-1">{{ contract.description }}</p>
                  </div>

                  <div class="sx-well sx-accent-cyan p-3 text-xs space-y-1.5 border-white/10">
                    <div class="sx-label font-bold text-cyan-400">{{ preview.name }}</div>
                    <div class="grid grid-cols-2 gap-2">
                      <div>Hull: <span class="text-white font-bold">{{ preview.maxHp }}</span></div>
                      <div>Shields: <span class="text-blue-300 font-bold">{{ preview.maxShields }}</span></div>
                      <div>Armor: <span class="text-white font-bold">{{ preview.armorValue }}</span></div>
                      <div>Evasion: <span class="text-red-300 font-bold">{{ preview.evasionPct }}%</span></div>
                    </div>
                    <div class="text-gray-400">{{ contract.expectedResistance }}</div>
                  </div>

                  <div class="mt-auto pt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-xs text-center sx-readout">
                    <div class="sx-well bg-white/5 border-white/10 p-2">
                      <div class="sx-label font-normal text-gray-400">PLY</div>
                      <div class="font-bold text-blue-300">
                        {{ contract.potentialLoot.polymerMin }}-{{ contract.potentialLoot.polymerMax }}
                      </div>
                    </div>
                    <div class="sx-well bg-white/5 border-white/10 p-2">
                      <div class="sx-label font-normal text-gray-400">SCR</div>
                      <div class="font-bold text-orange-300">
                        {{ contract.potentialLoot.scrapMin }}-{{ contract.potentialLoot.scrapMax }}
                      </div>
                    </div>
                    <div class="sx-well bg-white/5 border-white/10 p-2">
                      <div class="sx-label font-normal text-gray-400">CR</div>
                      <div class="font-bold text-yellow-300">+{{ contract.potentialLoot.creditsBonus }}</div>
                    </div>
                  </div>
                </div>
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LiberationStrike {
  readonly missionStore = inject(MissionStore);
  readonly workshopStore = inject(WorkshopStore);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly playerStore = inject(PlayerStore);
  private readonly combatAudio = inject(CombatAudioService);
  private readonly router = inject(Router);

  protected readonly maxWeight = COMBAT_CONFIG.PHYSICS.MAX_DEPLOYABLE_WEIGHT;
  protected readonly roleShortLabel = SQUAD_ROLE_SHORT_LABEL;

  readonly availableContracts = this.missionStore.availableContracts;
  readonly selectedContract = signal<MissionContract | null>(null);

  readonly swarmStatus = computed(() => {
    const shurikens = this.workshopStore.availableShurikens();
    const routinesMap = this.workshopStore.routinesMap();

    return shurikens.map((shuriken) => {
      const routines = routinesMap[shuriken.id] || [];
      const validRoutines = this.statsService.filterValidRoutines(shuriken, routines).length;
      const stats = this.statsService.calculateStats(shuriken, { fleet: shurikens });
      const isFit = validRoutines > 0 && stats.isDeployable;

      return { shuriken, validRoutines, weight: stats.weight, isFit };
    });
  });

  readonly isLaunchReady = computed(() => this.swarmStatus().some((status) => status.isFit));

  getScaledEnemyPreview(contract: MissionContract) {
    const template = ENEMY_TEMPLATES[contract.enemyTypeId] || ENEMY_TEMPLATES['GUARDIAN_UNIT'];
    const tier =
      COMBAT_CONFIG.TIER_SCALING[contract.difficulty] || COMBAT_CONFIG.TIER_SCALING['Tier I (Low)'];
    const runScale = Math.min(
      COMBAT_CONFIG.RUN_SCALE_MAX,
      1.0 + this.playerStore.stats().successfulRuns * COMBAT_CONFIG.RUN_SCALE_STEP
    );

    return {
      name: template.name,
      maxHp: Math.floor(template.stats.maxHp * tier.hpMult * runScale),
      maxShields: Math.floor((template.stats.maxShields || 0) * tier.shieldMult * runScale),
      armorValue: template.stats.armorValue,
      evasionPct: (template.stats.evasionRate * 100).toFixed(0)
    };
  }

  selectContract(contract: MissionContract): void {
    this.selectedContract.set(contract);
  }

  refreshContracts(): void {
    this.selectedContract.set(null);
    this.missionStore.refreshContracts();
  }

  configureShuriken(shurikenId: string): void {
    this.workshopStore.setActiveShuriken(shurikenId);
    this.router.navigate(['/routine']);
  }

  /** Selects the clicked drone bay before navigating to Hardware Workshop. */
  configureHardware(shurikenId: string): void {
    this.workshopStore.setActiveShuriken(shurikenId);
  }

  deploySwarm(): void {
    const chosenContract = this.selectedContract();
    if (this.isLaunchReady() && chosenContract) {
      this.combatAudio.unlock();
      this.missionStore.startStrike(chosenContract);
      this.router.navigate(['/strike-report']);
    }
  }
}
