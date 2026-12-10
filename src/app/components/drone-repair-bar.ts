import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DroneRepairService } from '../services/drone-repair.service';
import { PlayerStore } from '../services/player.store';
import { WorkshopStore } from '../services/workshop.store';
import { computeRepairScrapCost } from '../utils/economy.utils';

/** HP restored by the partial repair button (core_mechanics.md Section 6.8.3 allows partial repairs). */
const PARTIAL_REPAIR_HP = 10;

/**
 * Scrap Repair Deck for the selected drone (core_mechanics.md Section 6.8.3): hull readout plus
 * repair-all and a 10 HP partial, with a squad-wide repair. Scrap is run-bound, so the price is
 * shown before the player commits.
 */
@Component({
  selector: 'app-drone-repair-bar',
  standalone: true,
  template: `
    @if (status(); as hull) {
      <section data-testid="repair-deck"
               aria-label="Repair deck"
               class="substrata-panel border border-orange-500/40 p-3 sm:p-4 space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="sx-title text-sm text-orange-300">Repair deck</h2>
          <span data-testid="repair-hull-readout" class="sx-readout text-sm text-white">
            Hull {{ hull.hpDisplay }}/{{ hull.maxHp }}
          </span>
        </div>
        <div class="sx-meter h-1.5">
          <div class="h-full transition-[width] duration-300"
               [class]="hull.deficit > 0 ? 'bg-orange-400' : 'bg-emerald-400'"
               [style.width.%]="hull.percent"></div>
        </div>
        @if (hull.deficit > 0) {
          <div class="flex flex-wrap gap-2">
            <button type="button"
                    data-testid="repair-full"
                    (click)="repair.repair(hull.droneId)"
                    [disabled]="!hull.canAffordFull"
                    class="sx-btn min-h-[44px] px-3 text-sm font-semibold border enabled:bg-orange-400 enabled:text-black enabled:border-orange-300 enabled:hover:bg-orange-300 disabled:text-slate-400 disabled:border-slate-700 disabled:cursor-not-allowed">
              Repair fully · {{ hull.fullRepairScrap }} Scrap
            </button>
            @if (hull.deficit > partialHp) {
              <button type="button"
                      data-testid="repair-partial"
                      (click)="repair.repair(hull.droneId, partialHp)"
                      [disabled]="!hull.canAffordPartial"
                      class="sx-btn min-h-[44px] px-3 text-sm border border-orange-500/60 text-orange-200 hover:border-orange-300 disabled:text-slate-500 disabled:border-slate-700 disabled:cursor-not-allowed">
                +{{ partialHp }} HP · {{ partialScrap }} Scrap
              </button>
            }
          </div>
          @if (!hull.canAffordFull) {
            <p class="text-xs text-rose-300">Not enough Scrap: you have {{ scrapBalance() }}.</p>
          }
        } @else {
          <p class="text-xs text-slate-400">Hull is at full strength.</p>
        }
        @if (squadRepairScrap() > hullScrapIfAny()) {
          <button type="button"
                  data-testid="repair-squad"
                  (click)="repair.repairAll()"
                  [disabled]="scrapBalance() < 1"
                  class="sx-btn min-h-[44px] px-3 text-sm border border-white/20 text-slate-200 hover:border-white/50 disabled:text-slate-500 disabled:cursor-not-allowed">
            Repair whole squad · {{ squadRepairScrap() }} Scrap
          </button>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DroneRepairBar {
  protected readonly repair = inject(DroneRepairService);
  private readonly workshopStore = inject(WorkshopStore);
  private readonly playerStore = inject(PlayerStore);

  protected readonly partialHp = PARTIAL_REPAIR_HP;
  protected readonly partialScrap = computeRepairScrapCost(PARTIAL_REPAIR_HP);
  protected readonly scrapBalance = computed(() => this.playerStore.resources().scrap);

  /** Hull readout of the selected drone, with affordability. Recomputes when the hangar or balance changes. */
  protected readonly status = computed(() => {
    const drone = this.workshopStore.activeShuriken();
    if (!drone) return null;
    const hull = this.repair.getHullStatus(drone);
    const scrap = this.scrapBalance();
    return {
      droneId: drone.id,
      ...hull,
      hpDisplay: Math.ceil(hull.hp),
      percent: hull.maxHp > 0 ? Math.max(0, Math.min(100, (hull.hp / hull.maxHp) * 100)) : 0,
      canAffordFull: scrap >= hull.fullRepairScrap,
      canAffordPartial: scrap >= this.partialScrap,
    };
  });

  /** Whole-squad price, recomputed on any hangar change. */
  protected readonly squadRepairScrap = computed(() => {
    this.workshopStore.availableShurikens();
    return this.repair.getSquadRepairScrap();
  });

  /** Active drone's own price, so the squad button only shows when other drones also need repair. */
  protected readonly hullScrapIfAny = computed(() => this.status()?.fullRepairScrap ?? 0);
}
