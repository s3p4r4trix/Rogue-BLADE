import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ECONOMY_CONFIG } from '../constants/economy-config';
import { WorkshopStore } from '../services/workshop.store';

/**
 * Wipe salvage chooser (core_mechanics.md Section 6.7.3 step 7). After a squad wipe every drone
 * offers the parts it carried; the player keeps at most one per drone and a few in total, then
 * confirms or skips. Shown only while offers are unclaimed, in the strike report and the Workshop,
 * so the choice survives leaving the report.
 */
@Component({
  selector: 'app-salvage-picker',
  standalone: true,
  template: `
    @if (offers().length > 0) {
      <section data-testid="salvage-picker"
               aria-label="Salvage parts from the wreckage"
               class="sx-well border-amber-500/60 bg-amber-950/20 p-3 sm:p-4 space-y-3 min-w-0">
        <div>
          <h2 class="sx-title text-sm text-amber-300">Salvage parts</h2>
          <p class="mt-1 text-xs sm:text-sm text-slate-300">
            Keep at most one part per drone, up to {{ maxParts }} in total. Everything else is lost.
          </p>
        </div>
        @for (offer of offers(); track offer.droneId) {
          <fieldset class="space-y-1.5 min-w-0">
            <legend class="text-sm font-semibold text-white">{{ offer.droneName }}</legend>
            <div class="flex flex-wrap gap-1.5">
              @for (part of offer.parts; track part.id) {
                <button type="button"
                        role="checkbox"
                        [attr.aria-checked]="picks()[offer.droneId] === part.id"
                        [attr.data-testid]="'salvage-' + offer.droneId + '-' + part.id"
                        [disabled]="picks()[offer.droneId] !== part.id && picks()[offer.droneId] === undefined && atLimit()"
                        (click)="toggle(offer.droneId, part.id)"
                        class="sx-btn min-h-[44px] px-3 text-sm border disabled:opacity-40 disabled:cursor-not-allowed"
                        [class]="picks()[offer.droneId] === part.id
                          ? 'bg-amber-400 text-black border-amber-300'
                          : 'bg-black/60 text-amber-100 border-amber-800/70 hover:border-amber-400'">
                  {{ part.name }}
                </button>
              }
            </div>
          </fieldset>
        }
        <div class="flex flex-wrap items-center gap-2">
          <button type="button"
                  data-testid="salvage-confirm"
                  (click)="confirm()"
                  class="sx-btn min-h-[44px] px-4 text-sm font-semibold border bg-amber-400 text-black border-amber-300 hover:bg-amber-300">
            Keep {{ pickedCount() }} {{ pickedCount() === 1 ? 'part' : 'parts' }}
          </button>
          <button type="button"
                  data-testid="salvage-skip"
                  (click)="skip()"
                  class="sx-btn min-h-[44px] px-3 text-sm border border-white/20 text-slate-300 hover:border-white/50">
            Keep nothing
          </button>
          <span class="text-xs text-slate-400">{{ pickedCount() }}/{{ maxParts }} picked</span>
        </div>
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SalvagePicker {
  private readonly workshopStore = inject(WorkshopStore);

  protected readonly maxParts = ECONOMY_CONFIG.WIPE_SALVAGE_MAX_PARTS;
  protected readonly offers = this.workshopStore.pendingSalvage;
  /** Chosen part id per drone id. */
  protected readonly picks = signal<Record<string, string>>({});
  protected readonly pickedCount = computed(() => Object.keys(this.picks()).length);
  protected readonly atLimit = computed(() => this.pickedCount() >= this.maxParts);

  /** Picks a part for a drone, or clears it when tapped again. Respects the total cap. */
  protected toggle(droneId: string, partId: string): void {
    const current = { ...this.picks() };
    if (current[droneId] === partId) {
      delete current[droneId];
    } else if (current[droneId] !== undefined || !this.atLimit()) {
      current[droneId] = partId;
    }
    this.picks.set(current);
  }

  protected confirm(): void {
    const picked = Object.entries(this.picks()).map(([droneId, partId]) => ({ droneId, partId }));
    if (this.workshopStore.claimSalvage(picked)) this.picks.set({});
  }

  protected skip(): void {
    this.workshopStore.skipSalvage();
    this.picks.set({});
  }
}
