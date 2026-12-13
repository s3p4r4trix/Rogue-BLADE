import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DroneFabricationService } from '../services/drone-fabrication.service';
import { PlayerStore } from '../services/player.store';
import { RESOURCE_KEYS, RESOURCE_LABELS } from '../utils/economy.utils';

/**
 * Genesis Chamber list of unlocked, empty Drone Bays with their run-bound fabrication price
 * (core_mechanics.md Section 6.7.4). Hidden when every unlocked bay already holds a drone.
 */
@Component({
  selector: 'app-drone-fabrication-panel',
  standalone: true,
  template: `
    @if (offers().length > 0) {
      <section data-testid="drone-fabrication-panel"
               class="substrata-panel border border-amber-500/45 p-5 space-y-3">
        <div class="sx-divider">
          <h2 class="sx-title text-sm sm:text-base text-amber-300">Fabricate drones</h2>
          <p class="mt-1 text-sm text-slate-400">
            Each empty bay takes a fresh Starter Kit drone. Paid in Credits and Scrap (a squad wipe erases them) plus permanent Polymer.
          </p>
        </div>
        @for (offer of offers(); track offer.bayNumber) {
          <div [attr.data-testid]="'fabricate-bay-' + offer.bayNumber"
               class="py-2.5 grid grid-cols-[1fr_auto] items-center gap-3 border-b border-white/10 last:border-b-0">
            <div class="min-w-0">
              <h3 class="font-semibold text-white">Bay {{ offer.bayNumber }} drone</h3>
              <dl class="mt-1 flex gap-4 text-xs">
                @for (line of offer.lines; track line.name) {
                  <div>
                    <dt class="text-slate-400">{{ line.name }}</dt>
                    <dd class="sx-readout" [class]="line.have >= line.need ? 'text-slate-100' : 'text-rose-300'">
                      {{ line.have }}<span class="text-slate-500">/{{ line.need }}</span>
                    </dd>
                  </div>
                }
              </dl>
            </div>
            <button type="button"
                    (click)="fabrication.fabricate(offer.bayNumber)"
                    [disabled]="!offer.affordable"
                    class="sx-btn min-h-[44px] px-4 text-sm font-semibold border
                           enabled:bg-amber-400 enabled:text-black enabled:border-amber-300 enabled:hover:bg-amber-300
                           disabled:text-slate-400 disabled:border-slate-700 disabled:cursor-not-allowed">
              {{ offer.affordable ? 'Fabricate' : 'Not enough' }}
            </button>
          </div>
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DroneFabricationPanel {
  protected readonly fabrication = inject(DroneFabricationService);
  private readonly playerStore = inject(PlayerStore);

  /**
   * Offers with "have / need" lines so the player sees the shortfall, not just the price.
   * `getOffers` reads the hangar and balance signals, so this recomputes when either changes.
   */
  readonly offers = computed(() => {
    const resources = this.playerStore.resources();
    return this.fabrication.getOffers().map((offer) => ({
      ...offer,
      lines: RESOURCE_KEYS.filter((key) => (offer.cost[key] ?? 0) > 0).map((key) => ({
        name: RESOURCE_LABELS[key],
        have: resources[key],
        need: offer.cost[key] ?? 0,
      })),
    }));
  });
}
