import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  viewChild
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { PageHeader } from '../components/page-header';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { SquadBayControls } from '../components/squad-bay-controls';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CyberOption, FormDesign, Shuriken } from '../models/hardware-model';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-hardware-workshop',
  standalone: true,
  imports: [CommonModule, RouterLink, PageHeader, DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls],
  template: `
    <div class="substrata-room-stage sx-accent-cyan text-cyan-100 p-4 sm:p-6">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/workshop.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <app-page-header title="Workshop"
                         eyebrow="Hardware bay"
                         summary="Pick a drone, choose its chassis, and equip parts. Changes save automatically." />

        <app-squad-bay-controls />

        @if (activeShuriken(); as shuriken) {
          <div class="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_22rem] gap-5 items-start">
          <section aria-label="Build" class="substrata-panel border border-cyan-500/35 p-4 sm:p-6 space-y-6">
            <!-- Drone name -->
            <div class="flex items-end gap-2 max-w-md">
              <div class="flex-1 min-w-0">
                <label for="drone-name" class="sx-label block text-cyan-300/90 mb-1.5">Drone name</label>
                <input id="drone-name"
                       type="text"
                       [value]="shuriken.name"
                       #nameInput
                       (keyup.enter)="rename(shuriken.id, nameInput.value)"
                       class="sx-well w-full bg-black/75 border-cyan-600/60 text-white font-semibold px-3 py-2 text-sm outline-none focus:border-cyan-300 min-h-[44px]">
              </div>
              <button (click)="rename(shuriken.id, nameInput.value)"
                      class="sx-btn bg-cyan-950/60 border border-cyan-500/70 text-cyan-100 hover:bg-cyan-900/60 hover:border-cyan-300 px-4 text-sm font-semibold min-h-[44px]">
                Rename
              </button>
            </div>

            <div class="space-y-3 p-2 sm:p-3 bg-[radial-gradient(ellipse_at_50%_35%,rgba(34,211,238,0.10),transparent_70%)]">
              <app-drone-turntable [shuriken]="shuriken" mode="solid" [transparent]="true" />

              <!-- Visual 5-Chassis Selector Strip -->
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="chassis-strip-label" class="sx-title text-sm text-cyan-300">
                    Chassis
                  </h2>
                  <span class="text-sm text-slate-300 min-w-0">
                    {{ shuriken.formDesign?.name }}: {{ shuriken.formDesign?.description }}
                  </span>
                </div>

                <div role="radiogroup"
                     aria-labelledby="chassis-strip-label"
                     data-testid="chassis-selector-strip"
                     class="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  @for (card of chassisCards(); track card.form.id) {
                    <button type="button"
                            role="radio"
                            [attr.data-testid]="'chassis-card-' + card.form.shape"
                            [attr.aria-checked]="card.isEquipped"
                            [disabled]="!card.isUnlocked"
                            (click)="selectFormDesign(shuriken.id, card.form)"
                            class="group sx-well sx-btn relative p-2.5 text-left flex flex-col justify-between gap-1.5 min-h-[96px] min-w-0 disabled:opacity-45 disabled:cursor-not-allowed"
                            [ngClass]="card.isEquipped
                              ? 'border-cyan-300 bg-cyan-950/60 shadow-[inset_0_0_22px_rgba(34,211,238,0.28)] text-white'
                              : card.isUnlocked
                                ? 'border-cyan-800/60 bg-black/55 text-cyan-200 hover:border-cyan-400 hover:bg-cyan-950/30'
                                : 'border-slate-800 bg-black/40 text-slate-500'">
                      <div class="min-w-0">
                        <span class="block text-sm font-semibold truncate">{{ card.form.name }}</span>
                        <span class="block text-xs"
                              [ngClass]="card.isEquipped ? 'text-emerald-300' : 'text-slate-400'">
                          {{ card.isEquipped ? 'Equipped' : card.isUnlocked ? 'Available' : 'Locked' }}
                        </span>
                      </div>

                      <!-- Canonical Silhouette Vector Preview (Zero Quadcopters) -->
                      <div class="flex justify-center py-0.5 transition-transform duration-200 group-hover:scale-105 drop-shadow-[0_0_6px_currentColor]">
                        @switch (card.form.shape) {
                          @case ('shuriken') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-cyan-300" fill="currentColor">
                              <path d="M20 2 L24 15 L38 20 L24 25 L20 38 L16 25 L2 20 L16 15 Z" />
                              <circle cx="20" cy="20" r="3" fill="#04090c" />
                            </svg>
                          }
                          @case ('disc') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-amber-300" fill="none" stroke="currentColor" stroke-width="2.5">
                              <circle cx="20" cy="20" r="14" />
                              <circle cx="20" cy="20" r="8" stroke-dasharray="4 3" />
                              <circle cx="20" cy="20" r="3" fill="currentColor" />
                            </svg>
                          }
                          @case ('dagger') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-rose-400" fill="currentColor">
                              <path d="M20 3 L26 24 L33 32 L20 28 L7 32 L14 24 Z" />
                            </svg>
                          }
                          @case ('sphere') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-amber-400" fill="none" stroke="currentColor" stroke-width="2.2">
                              <circle cx="20" cy="20" r="13" />
                              <ellipse cx="20" cy="20" rx="13" ry="5" />
                              <line x1="20" y1="7" x2="20" y2="33" />
                            </svg>
                          }
                          @case ('ion-edge') {
                            <svg viewBox="0 0 40 40" class="w-8 h-8 text-sky-300" fill="none" stroke="currentColor" stroke-width="2.4">
                              <circle cx="20" cy="20" r="15" />
                              <circle cx="20" cy="20" r="7" fill="currentColor" opacity="0.45" />
                              <line x1="9" y1="9" x2="14" y2="14" />
                              <line x1="31" y1="9" x2="26" y2="14" />
                              <line x1="9" y1="31" x2="14" y2="26" />
                              <line x1="31" y1="31" x2="26" y2="26" />
                            </svg>
                          }
                        }
                      </div>

                      <div class="text-xs text-slate-300 flex justify-between gap-1">
                        <span>Speed <span class="sx-readout">{{ card.form.speedMult }}x</span></span>
                        <span>Dmg <span class="sx-readout">{{ card.form.damageMult }}x</span></span>
                      </div>
                    </button>
                  }
                </div>
              </div>
            </div>

            <!-- Part pickers -->
            <div class="space-y-3">
            <h2 class="sx-title text-sm text-cyan-300">Parts</h2>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
              <div>
                <label for="slot-engine" class="sx-label block text-cyan-300/90 mb-1.5">Engine</label>
                <select id="slot-engine"
                        class="cyber-native-select"
                        [value]="shuriken.engine?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'engine', $event, inventory.engines)">
                  @for (opt of engineOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.engine?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-hull" class="sx-label block text-cyan-300/90 mb-1.5">Hull</label>
                <select id="slot-hull"
                        class="cyber-native-select"
                        [value]="shuriken.hull?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'hull', $event, inventory.hulls)">
                  @for (opt of hullOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.hull?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-blade" class="sx-label block text-cyan-300/90 mb-1.5">Blade</label>
                <select id="slot-blade"
                        class="cyber-native-select"
                        [value]="shuriken.blade?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'blade', $event, inventory.blades)">
                  @for (opt of bladeOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.blade?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-energy-cell" class="sx-label block text-cyan-300/90 mb-1.5">Energy Cell</label>
                <select id="slot-energy-cell"
                        class="cyber-native-select"
                        [value]="shuriken.energyCell?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'energyCell', $event, inventory.energyCells)">
                  @for (opt of energyCellOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.energyCell?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-reactor" class="sx-label block text-cyan-300/90 mb-1.5">Reactor</label>
                <select id="slot-reactor"
                        class="cyber-native-select"
                        [value]="shuriken.reactor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'reactor', $event, inventory.reactors)">
                  @for (opt of reactorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.reactor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-processor" class="sx-label block text-cyan-300/90 mb-1.5">Processor</label>
                <select id="slot-processor"
                        class="cyber-native-select"
                        [value]="shuriken.processor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'processor', $event, inventory.processors)">
                  @for (opt of processorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.processor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-sensor" class="sx-label block text-cyan-300/90 mb-1.5">Sensor</label>
                <select id="slot-sensor"
                        class="cyber-native-select"
                        [value]="shuriken.sensor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'sensor', $event, inventory.sensors)">
                  @for (opt of sensorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.sensor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div>
                <label for="slot-shield" class="sx-label block text-cyan-300/90 mb-1.5">Shield</label>
                <select id="slot-shield"
                        class="cyber-native-select"
                        [value]="shuriken.shield?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'shield', $event, inventory.shields)">
                  @for (opt of shieldOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === (shuriken.shield?.id || '')">{{ opt.label }}</option>
                  }
                </select>
              </div>
            </div>
            </div>

            <p class="pt-4 border-t border-white/10 text-sm text-slate-300">
              @if (isDeployable()) {
                Build looks good. Next,
                <a routerLink="/routine" class="text-emerald-300 underline hover:text-emerald-200">program its gambits</a>
                or
                <a routerLink="/liberation" class="text-rose-300 underline hover:text-rose-200">choose a mission</a>.
              } @else {
                No drone can deploy yet. Fix the problems listed under Stats.
              }
            </p>
          </section>

          <div class="lg:sticky lg:top-20">
            @if (activeShurikenStats(); as stats) {
              <app-drone-diagnostics-panel [stats]="stats" [shuriken]="shuriken" />
            }
          </div>
          </div>
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HardwareWorkshop {
  readonly workshopStore = inject(WorkshopStore);
  private readonly statsService = inject(ShurikenStatsService);

  readonly inventory = HARDWARE_INVENTORY;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  constructor() {
    // Sync DOM input directly so switching between identically named bays clears unsaved text.
    effect(() => {
      const shuriken = this.activeShuriken();
      const inputEl = this.nameInput()?.nativeElement;
      if (shuriken && inputEl) {
        inputEl.value = shuriken.name;
      }
    });
  }

  readonly activeShurikenStats = computed(() => {
    const shuriken = this.activeShuriken();
    return shuriken
      ? this.statsService.calculateStats(shuriken, {
          fleet: this.workshopStore.availableShurikens()
        })
      : null;
  });

  /** Fleet-level deployability invariant to which bay tab is currently inspected. */
  readonly isDeployable = computed(() => {
    const fleet = this.workshopStore.availableShurikens();
    return fleet.some(
      (shuriken) => this.statsService.calculateStats(shuriken, { fleet }).isDeployable
    );
  });

  readonly chassisCards = computed(() => {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    const equippedId = this.activeShuriken()?.formDesign?.id;
    return this.inventory.formDesigns.map((form) => ({
      form,
      isUnlocked: unlockedIds.includes(form.id) || form.id === equippedId,
      isEquipped: form.id === equippedId
    }));
  });

  readonly engineOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.engines, this.activeShuriken()?.engine?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly hullOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.hulls, this.activeShuriken()?.hull?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly energyCellOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.energyCells, this.activeShuriken()?.energyCell?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly reactorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.reactors, this.activeShuriken()?.reactor?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly processorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.processors, this.activeShuriken()?.processor?.id).map((c) => ({
      value: c.id,
      label: `${c.name} (${c.routineCapacity} gambit slots)`
    }))
  );

  readonly bladeOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.blades, this.activeShuriken()?.blade?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly sensorOptions = computed<CyberOption[]>(() =>
    this.getUnlocked(this.inventory.sensors, this.activeShuriken()?.sensor?.id).map((c) => ({
      value: c.id,
      label: c.name
    }))
  );

  readonly shieldOptions = computed<CyberOption[]>(() => {
    const unlocked = this.getUnlocked(this.inventory.shields, this.activeShuriken()?.shield?.id).map(
      (c) => ({ value: c.id, label: `${c.name} (+${c.shieldCapacity} shield)` })
    );
    return [{ value: '', label: 'None' }, ...unlocked];
  });

  /** Equips a canonical Chassis Form Design from the visual 5-chassis card strip. */
  selectFormDesign(shurikenId: string, form: FormDesign): void {
    this.workshopStore.equipComponent(shurikenId, 'formDesign', form);
  }

  rename(id: string, newName: string): void {
    const trimmed = newName.trim();
    if (trimmed) {
      this.workshopStore.renameShuriken(id, trimmed);
    }
    const inputEl = this.nameInput()?.nativeElement;
    if (inputEl) {
      inputEl.value = trimmed || this.activeShuriken()?.name || '';
    }
  }

  onNativeSwap<K extends keyof Shuriken>(
    shurikenId: string,
    slot: K,
    event: Event,
    category: { id: string }[]
  ): void {
    const componentId = (event.target as HTMLSelectElement).value;
    if (componentId === '') {
      this.workshopStore.equipComponent(shurikenId, slot, null as Shuriken[K]);
      return;
    }
    const component = category.find((item) => item.id === componentId);
    if (component) {
      this.workshopStore.equipComponent(shurikenId, slot, component as Shuriken[K]);
    }
  }

  private getUnlocked<T extends { id: string }>(items: T[], currentId?: string): T[] {
    const unlockedIds = this.workshopStore.unlockedComponentIds();
    return items.filter(
      (item) => unlockedIds.includes(item.id) || (currentId && item.id === currentId)
    );
  }
}
