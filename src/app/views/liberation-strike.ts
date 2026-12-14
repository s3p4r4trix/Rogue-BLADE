import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { COMBAT_CONFIG } from '../constants/combat-config';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { ENEMY_TEMPLATES } from '../constants/enemy-templates';
import { MissionContract } from '../models/mission-model';
import { STATUS_TONE_BADGE_CLASSES } from '../models/availability.model';
import { CombatAudioService } from '../services/combat-audio.service';
import { MissionStore } from '../services/mission.store';
import { PlayerStore } from '../services/player.store';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';
import { resolveHullHp } from '../utils/drone-hull.utils';
import { currentTierForThreat, strikesToNextTier } from '../utils/contract-generation.utils';
import { getWinLootRange } from '../utils/economy.utils';
import { SQUAD_ROLE_SHORT_LABEL } from '../utils/squad-display.utils';
import { PageHeader } from '../components/page-header';

@Component({
  selector: 'app-liberation-strike',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeader],
  template: `
    <div class="substrata-room-stage sx-accent-rose text-rose-100 p-4 sm:p-6"
         [class.max-lg:pb-40]="!!selectedContract()">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/liberation.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-6">
        <app-page-header title="Missions"
                         eyebrow="Liberation Strike"
                         summary="Pick a contract, check your squad, then deploy. The fight plays out on its own using your gambits." />

        <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-6 items-start">
          <!-- Step 1: contracts -->
          <section aria-labelledby="contracts-heading" class="space-y-4">
            <!-- Threat Bar: run-bound, decides which tiers the board offers (core_mechanics.md Section 6.0) -->
            <div data-testid="threat-meter" class="substrata-panel border border-rose-900 p-3 space-y-2">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span class="sx-title text-xs text-rose-300">Threat level <span class="sx-readout text-white" data-testid="threat-level">{{ threatLevel() }}</span></span>
                <span class="text-xs text-slate-300" data-testid="threat-caption">{{ threatCaption() }}</span>
              </div>
              <div class="h-2 bg-black/60 border border-rose-900" role="progressbar" aria-label="Threat progress to next tier"
                   [attr.aria-valuemin]="0" [attr.aria-valuemax]="strikesPerTier" [attr.aria-valuenow]="threatProgress()">
                <div class="h-full bg-rose-500 transition-[width] duration-300" [style.width.%]="threatProgress() / strikesPerTier * 100"></div>
              </div>
              <p class="text-xs text-slate-400">Every strike you settle raises threat. A squad wipe resets it to zero and brings Tier I back.</p>
            </div>
            <div class="flex flex-wrap justify-between items-center gap-2">
              <h2 id="contracts-heading" class="sx-title text-sm sm:text-base text-rose-300">1 · Choose a contract</h2>
              <button type="button" (click)="refreshContracts()"
                      class="sx-btn bg-black/55 text-rose-200 border border-rose-800 hover:bg-rose-900/40 hover:border-rose-500 px-4 text-sm min-h-[44px]">
                New contracts
              </button>
            </div>

            <div role="radiogroup" aria-labelledby="contracts-heading" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              @for (contract of availableContracts(); track contract.id) {
                @let preview = getScaledEnemyPreview(contract);
                @let waves = contract.totalWaves ?? 1;
                @let rewards = winLootFor(contract);
                @let isSelected = selectedContract()?.id === contract.id;
                <button type="button"
                        role="radio"
                        [attr.aria-checked]="isSelected"
                        [attr.tabindex]="isSelected || (!selectedContract() && $index === 0) ? 0 : -1"
                        [attr.data-selected]="isSelected"
                        (click)="selectContract(contract)"
                        (keydown)="onContractKeydown($event, $index)"
                        class="substrata-panel text-left border-2 p-4 flex flex-col gap-3 transition-[border-color,background-color] duration-200"
                        [ngClass]="isSelected
                          ? 'border-rose-300 bg-rose-950/50'
                          : 'border-rose-900/60 hover:border-rose-500/80'">
                  <div class="flex items-start justify-between gap-2">
                    <h3 class="font-semibold text-white text-base leading-snug">{{ contract.targetName }}</h3>
                    <span aria-hidden="true"
                          class="shrink-0 w-5 h-5 mt-0.5 border-2 grid place-items-center"
                          [ngClass]="isSelected ? 'border-rose-300 bg-rose-400' : 'border-rose-800'">
                      @if (isSelected) { <span class="w-2 h-2 bg-black"></span> }
                    </span>
                  </div>

                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="sx-chip border-rose-500/60 bg-black/50 text-rose-200">{{ contract.difficulty }}</span>
                    <span data-testid="contract-wave-count" class="sx-chip border-amber-500/60 bg-black/50 text-amber-200">
                      {{ waves }} {{ waves === 1 ? 'wave' : 'waves' }}
                    </span>
                    @if (isSelected) {
                      <span data-testid="contract-selected-badge" class="sx-chip bg-rose-400 border-rose-200 text-black">Selected</span>
                    }
                  </div>

                  <p class="text-sm text-slate-300 leading-relaxed">{{ contract.description }}</p>

                  <div class="text-sm space-y-1">
                    <p class="sx-label text-cyan-300">Enemy · {{ preview.name }}</p>
                    <p class="text-slate-200">
                      Hull <span class="sx-readout">{{ preview.maxHp }}</span> ·
                      Shields <span class="sx-readout">{{ preview.maxShields }}</span> ·
                      Armor <span class="sx-readout">{{ preview.armorValue }}</span> ·
                      Evasion <span class="sx-readout">{{ preview.evasionPct }}%</span>
                    </p>
                    <p class="text-slate-400">{{ contract.expectedResistance }}</p>
                  </div>

                  <div class="mt-auto pt-3 border-t border-white/10 space-y-1">
                    <p class="sx-label text-slate-400">Rewards</p>
                    <dl class="grid grid-cols-3 gap-2 text-sm">
                      <div><dt class="text-xs text-slate-400">Polymer</dt><dd class="sx-readout text-cyan-300">{{ rewards.min.polymer }}–{{ rewards.max.polymer }}</dd></div>
                      <div><dt class="text-xs text-slate-400">Scrap</dt><dd class="sx-readout text-orange-300">{{ rewards.min.scrap }}–{{ rewards.max.scrap }}</dd></div>
                      <div><dt class="text-xs text-slate-400">Credits</dt><dd class="sx-readout text-amber-300">{{ rewards.min.credits }}–{{ rewards.max.credits }}</dd></div>
                    </dl>
                    <p class="text-xs text-slate-400" title="After this time, sudden-death Overdrive raises damage on both sides to end the fight.">
                      Overdrive starts at {{ contract.durationSeconds }}s
                    </p>
                  </div>
                </button>
              }
            </div>
          </section>

          <!-- Step 2 + 3: squad check and deploy -->
          <section aria-labelledby="squad-heading" class="substrata-panel border border-rose-500/40 p-4 sm:p-5 space-y-4 lg:sticky lg:top-20">
            <h2 id="squad-heading" class="sx-title sx-divider text-sm sm:text-base text-rose-300">2 · Check your squad</h2>

            <ul class="space-y-3">
              @for (status of swarmStatus(); track status.shuriken.id) {
                <li class="space-y-1.5 pb-3 border-b border-white/10 last:border-b-0 last:pb-0">
                  <div class="flex justify-between items-center gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="font-semibold text-white truncate">{{ status.shuriken.name }}</span>
                      <span data-testid="preflight-role" class="text-xs text-slate-400 shrink-0">{{ roleShortLabel[status.shuriken.coordinationMode] }}</span>
                    </div>
                    <span data-testid="preflight-readiness" class="sx-chip shrink-0"
                          [ngClass]="status.isFit ? readyBadgeClasses : notReadyBadgeClasses">
                      {{ status.isFit ? 'Ready' : 'Not ready' }}
                    </span>
                  </div>
                  <p data-testid="preflight-hull" class="text-sm"
                     [ngClass]="status.hullHp < status.maxHullHp ? 'text-orange-300' : 'text-slate-400'">
                    Hull {{ ceil(status.hullHp) }}/{{ status.maxHullHp }}@if (status.hullHp < status.maxHullHp) { · damaged, repair in the Workshop }
                  </p>
                  @if (status.problem; as problem) {
                    <p class="text-sm text-rose-200">{{ problem }}</p>
                  } @else if (status.validRoutines === 0) {
                    <p data-testid="preflight-default-behavior" class="text-sm text-slate-400">
                      Default behavior only. Add a gambit to control how it fights.
                    </p>
                  }
                  <div class="flex gap-3 text-sm">
                    <button type="button" (click)="configureShuriken(status.shuriken.id)" class="inline-flex items-center min-h-[44px] px-1 text-emerald-300 underline hover:text-emerald-200">Edit gambits</button>
                    <a routerLink="/hardware" (click)="configureHardware(status.shuriken.id)" class="inline-flex items-center min-h-[44px] px-1 text-cyan-300 underline hover:text-cyan-200">Edit parts</a>
                  </div>
                </li>
              }
            </ul>

            <div class="pt-3 border-t border-white/10 space-y-2" [class.max-lg:hidden]="!!selectedContract()">
              <h2 class="sx-title text-sm sm:text-base text-rose-300">3 · Deploy</h2>
              <ng-container *ngTemplateOutlet="deployButton" />
            </div>
          </section>
        </div>
      </div>

      <!-- Phones: once a contract is picked, keep the deploy button in reach above the tab bar -->
      @if (selectedContract()) {
        <div class="lg:hidden fixed inset-x-0 z-40 bottom-[calc(var(--sx-tab-bar-height)+env(safe-area-inset-bottom))] md:bottom-0 bg-[#05090c]/95 border-t border-rose-800/60 px-4 py-3">
          <ng-container *ngTemplateOutlet="deployButton" />
        </div>
      }
    </div>

    <ng-template #deployButton>
      <button type="button"
              data-testid="deploy-strike"
              data-ui-cue="confirm"
              (click)="deploySwarm()"
              [disabled]="!isLaunchReady() || !selectedContract()"
              class="sx-btn w-full min-h-[48px] px-4 text-sm font-bold border
                     enabled:bg-rose-500 enabled:text-black enabled:border-rose-300 enabled:hover:bg-rose-400
                     disabled:bg-transparent disabled:text-slate-500 disabled:border-slate-700 disabled:cursor-not-allowed">
        {{ selectedContract() ? 'Deploy to ' + selectedContract()!.targetName : 'Deploy' }}
      </button>
      <p role="status" aria-live="polite" class="mt-1.5 text-sm text-center" [ngClass]="deployHint().isProblem ? 'text-rose-200' : 'text-slate-400'">{{ deployHint().text }}</p>
    </ng-template>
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
  /** Readiness chips reuse the shared status tones: success for ready, danger for a build problem. */
  protected readonly readyBadgeClasses = STATUS_TONE_BADGE_CLASSES.success;
  protected readonly notReadyBadgeClasses = STATUS_TONE_BADGE_CLASSES.danger;

  readonly availableContracts = this.missionStore.availableContracts;

  protected readonly strikesPerTier = ECONOMY_CONFIG.STRIKES_PER_TIER;
  protected readonly threatLevel = this.playerStore.threatLevel;
  /** Ticks into the current tier step, for the bar fill (a full Tier IV bar stays full). */
  protected readonly threatProgress = computed(() =>
    strikesToNextTier(this.threatLevel()) === null
      ? this.strikesPerTier
      : this.threatLevel() % this.strikesPerTier
  );
  /** Plain-language line naming the current tier and the ticks left until the board moves up. */
  protected readonly threatCaption = computed(() => {
    const remaining = strikesToNextTier(this.threatLevel());
    const tierName = currentTierForThreat(this.threatLevel()).split(' (')[0];
    return remaining === null
      ? `${tierName} board: the highest tier is open.`
      : `${tierName} board: ${remaining} more ${remaining === 1 ? 'strike' : 'strikes'} until the next tier.`;
  });
  readonly selectedContract = signal<MissionContract | null>(null);

  readonly swarmStatus = computed(() => {
    const shurikens = this.workshopStore.availableShurikens();
    const routinesMap = this.workshopStore.routinesMap();

    return shurikens.map((shuriken) => {
      const routines = routinesMap[shuriken.id] || [];
      const validRoutines = this.statsService.filterValidRoutines(shuriken, routines).length;
      const stats = this.statsService.calculateStats(shuriken, { fleet: shurikens });
      // Ready mirrors who CombatArena deploys (core_mechanics §3): a valid build is enough. A drone
      // without gambits still fights on the documented Base AI, so it gets a soft note, not a block.
      const isFit = stats.isDeployable;
      // The blocking reason, in plain words, so "Not ready" always says what to fix.
      const problem = stats.isDeployable ? null : (stats.validationErrors[0] ?? 'Build is not flight ready.');

      const hullHp = resolveHullHp(shuriken, stats.maxHp);

      return { shuriken, validRoutines, weight: stats.weight, isFit, isDeployable: stats.isDeployable, problem, hullHp, maxHullHp: stats.maxHp };
    });
  });

  readonly isLaunchReady = computed(() => this.swarmStatus().some((status) => status.isFit));

  /**
   * One line under the deploy button explaining what happens or what is missing. WHY: the old
   * screen put "Select a bounty contract" below a greyed-out button the player had to decode.
   */
  readonly deployHint = computed(() => {
    if (!this.isLaunchReady()) {
      return { text: 'No drone is ready. Fix the squad above first.', isProblem: true };
    }
    if (!this.selectedContract()) {
      return { text: 'Choose a contract to deploy.', isProblem: false };
    }
    const deployCount = this.swarmStatus().filter((status) => status.isFit).length;
    return {
      text: `${deployCount} drone${deployCount === 1 ? '' : 's'} will deploy. Drones with a build problem stay home.`,
      isProblem: false,
    };
  });

  /** Payout range shown on a contract card: the table value varies ±20% per currency (Section 6.8.2). */
  winLootFor(contract: MissionContract) {
    return getWinLootRange(contract.difficulty);
  }

  protected readonly ceil = Math.ceil;

  getScaledEnemyPreview(contract: MissionContract) {
    const template = ENEMY_TEMPLATES[contract.enemyTypeId] || ENEMY_TEMPLATES['GUARDIAN_UNIT'];
    const tier =
      COMBAT_CONFIG.TIER_SCALING[contract.difficulty] || COMBAT_CONFIG.TIER_SCALING['Tier I (Low)'];
    return {
      name: template.name,
      maxHp: Math.floor(template.stats.maxHp * tier.hpMult),
      maxShields: Math.floor((template.stats.maxShields || 0) * tier.shieldMult),
      armorValue: template.stats.armorValue,
      evasionPct: (template.stats.evasionRate * 100).toFixed(0)
    };
  }

  selectContract(contract: MissionContract): void {
    this.selectedContract.set(contract);
  }

  /** Supports WAI-ARIA arrow/Home/End keyboard navigation across contract radio cards. */
  onContractKeydown(event: KeyboardEvent, currentIndex: number): void {
    const contracts = this.availableContracts();
    if (contracts.length === 0) return;

    let targetIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (currentIndex + 1) % contracts.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (currentIndex - 1 + contracts.length) % contracts.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = contracts.length - 1;
    }
    if (targetIndex === null) return;

    event.preventDefault();
    this.selectContract(contracts[targetIndex]);
    const radios = (event.currentTarget as HTMLElement | null)?.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[targetIndex]?.focus();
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
