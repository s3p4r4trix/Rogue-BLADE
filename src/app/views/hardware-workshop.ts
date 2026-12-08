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
import { Router, RouterLink } from '@angular/router';
import { DroneDiagnosticsPanel } from '../components/drone-diagnostics-panel';
import { DroneTurntableComponent } from '../components/drone-turntable';
import { SquadBayControls } from '../components/squad-bay-controls';
import { HARDWARE_INVENTORY } from '../data/hardware-inventory.data';
import { CyberOption, FormDesign, Shuriken } from '../models/hardware-model';
import { ShurikenStatsService } from '../services/shuriken-stats.service';
import { WorkshopStore } from '../services/workshop.store';

@Component({
  selector: 'app-hardware-workshop',
  standalone: true,
  imports: [CommonModule, RouterLink, DroneDiagnosticsPanel, DroneTurntableComponent, SquadBayControls],
  template: `
    <div class="substrata-room-stage text-cyan-100 p-4 sm:p-6 font-mono">
      <div class="substrata-room-backdrop"
           style="background-image: url('/assets/rooms/workshop.webp')"></div>
      <div class="substrata-room-scrim"></div>

      <div class="max-w-7xl mx-auto space-y-5">
        <!-- Header -->
        <header class="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-500/40 pb-3">
          <div class="flex flex-wrap items-center gap-3">
            <a routerLink="/hub"
               class="text-cyan-300 border border-cyan-700/70 hover:bg-cyan-950/60 px-3 py-2 text-xs uppercase min-h-[40px] inline-flex items-center">
              &lt; BACK_TO_HUB
            </a>
            <div>
              <h1 class="text-xl sm:text-2xl font-bold tracking-widest text-cyan-300">
                HARDWARE // WORKSHOP
              </h1>
              <p class="text-xs text-emerald-400/80">Squad Drone Assembly &amp; Tuning</p>
            </div>
          </div>

          <div class="flex flex-wrap gap-2">
            <button (click)="programInRogueOS()"
                    class="bg-emerald-950/50 border border-emerald-500/70 text-emerald-300 hover:bg-emerald-900/50 px-4 py-2 text-xs uppercase font-bold min-h-[40px]">
              ROGUE OS
            </button>
            <button (click)="deploy()"
                    [disabled]="!isDeployable()"
                    class="bg-rose-950/50 border border-rose-500/70 text-rose-300 hover:bg-rose-900/50 px-4 py-2 text-xs uppercase font-bold disabled:opacity-40 disabled:cursor-not-allowed min-h-[40px]">
              {{ isDeployable() ? 'LIBERATION STRIKE' : 'BUILD INVALID' }}
            </button>
          </div>
        </header>

        <app-squad-bay-controls />

        @if (activeShuriken(); as shuriken) {
          <section class="substrata-panel border border-cyan-500/35 p-4 sm:p-6 space-y-6">
            <!-- Drone Name & Unlock Counter -->
            <div class="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 border-b border-cyan-500/25 pb-4">
              <div class="flex items-center gap-2 flex-1 max-w-md">
                <input type="text"
                       [value]="shuriken.name"
                       #nameInput
                       (keyup.enter)="rename(shuriken.id, nameInput.value)"
                       class="bg-black/75 border border-cyan-600/60 text-cyan-100 px-3 py-2 flex-1 text-sm outline-none focus:border-cyan-300 min-h-[40px]">
                <button (click)="rename(shuriken.id, nameInput.value)"
                        class="bg-cyan-950/60 border border-cyan-500/70 text-cyan-200 hover:bg-cyan-900/60 px-3 py-2 uppercase text-xs font-bold min-h-[40px]">
                  Rename
                </button>
              </div>
              <div class="text-xs text-cyan-300">
                Unlocked Components: <span class="font-bold text-white">{{ unlockedCount() }}</span>
              </div>
            </div>

            <!-- Overhead Schematic Diagnostics HUD + Transparent Workbench Turntable Stage -->
            @if (activeShurikenStats(); as stats) {
              <app-drone-diagnostics-panel [stats]="stats" [shuriken]="shuriken" />
            }

            <div class="space-y-3">
              <app-drone-turntable [shuriken]="shuriken" mode="solid" [transparent]="true" />

              <!-- Visual 5-Chassis Selector Strip -->
              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span id="chassis-strip-label" class="text-xs text-cyan-300 uppercase font-bold tracking-wider">
                    Chassis Form Design
                  </span>
                  <span class="text-xs text-emerald-300/80">
                    {{ shuriken.formDesign?.name }} — {{ shuriken.formDesign?.description }}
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
                            class="relative p-2.5 border text-left transition-all flex flex-col justify-between gap-1.5 min-h-[96px] disabled:opacity-45 disabled:cursor-not-allowed"
                            [ngClass]="card.isEquipped
                              ? 'border-cyan-300 bg-cyan-950/55 shadow-[0_0_12px_rgba(34,211,238,0.22)] text-white'
                              : card.isUnlocked
                                ? 'border-cyan-800/60 bg-black/55 text-cyan-200 hover:border-cyan-400'
                                : 'border-gray-800 bg-black/40 text-gray-500'">
                      <div class="flex items-center justify-between gap-1">
                        <span class="text-xs font-bold uppercase truncate">{{ card.form.name }}</span>
                        <span class="text-[9px] font-bold px-1 py-0.5 border uppercase shrink-0"
                              [ngClass]="card.isEquipped
                                ? 'border-emerald-400 text-emerald-300'
                                : card.isUnlocked
                                  ? 'border-cyan-700 text-cyan-400'
                                  : 'border-gray-700 text-gray-500'">
                          {{ card.isEquipped ? 'ACTIVE' : card.isUnlocked ? 'READY' : 'LOCKED' }}
                        </span>
                      </div>

                      <!-- Canonical Silhouette Vector Preview (Zero Quadcopters) -->
                      <div class="flex justify-center py-0.5">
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

                      <div class="text-[10px] opacity-85 flex justify-between font-mono">
                        <span>SPD {{ card.form.speedMult }}x</span>
                        <span>DMG {{ card.form.damageMult }}x</span>
                      </div>
                    </button>
                  }
                </div>
              </div>
            </div>

            <!-- Compact 8 Hardware Slot Pickers -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-engine" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Engine</label>
                <select id="slot-engine"
                        class="cyber-native-select"
                        [value]="shuriken.engine?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'engine', $event, inventory.engines)">
                  @for (opt of engineOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.engine?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-hull" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Hull Plate</label>
                <select id="slot-hull"
                        class="cyber-native-select"
                        [value]="shuriken.hull?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'hull', $event, inventory.hulls)">
                  @for (opt of hullOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.hull?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-blade" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Blade Edge</label>
                <select id="slot-blade"
                        class="cyber-native-select"
                        [value]="shuriken.blade?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'blade', $event, inventory.blades)">
                  @for (opt of bladeOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.blade?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-energy-cell" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Energy Cell</label>
                <select id="slot-energy-cell"
                        class="cyber-native-select"
                        [value]="shuriken.energyCell?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'energyCell', $event, inventory.energyCells)">
                  @for (opt of energyCellOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.energyCell?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-reactor" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Reactor</label>
                <select id="slot-reactor"
                        class="cyber-native-select"
                        [value]="shuriken.reactor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'reactor', $event, inventory.reactors)">
                  @for (opt of reactorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.reactor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-processor" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Processor</label>
                <select id="slot-processor"
                        class="cyber-native-select"
                        [value]="shuriken.processor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'processor', $event, inventory.processors)">
                  @for (opt of processorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.processor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-sensor" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Sensor Array</label>
                <select id="slot-sensor"
                        class="cyber-native-select"
                        [value]="shuriken.sensor?.id || ''"
                        (change)="onNativeSwap(shuriken.id, 'sensor', $event, inventory.sensors)">
                  @for (opt of sensorOptions(); track opt.value) {
                    <option [value]="opt.value" [selected]="opt.value === shuriken.sensor?.id">{{ opt.label }}</option>
                  }
                </select>
              </div>

              <div class="bg-black/50 border border-cyan-800/45 p-3">
                <label for="slot-shield" class="block text-xs text-cyan-300 uppercase font-bold mb-1">Shield Generator</label>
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
          </section>
        }
      </div>
    </div>
  `,
  styles: [`
    .cyber-native-select {
      @apply w-full bg-black/80 border border-cyan-900/70 text-cyan-100 px-3 py-2 text-sm font-bold outline-none min-h-[42px];
    }
    .cyber-native-select:focus {
      @apply border-cyan-400;
    }
    .cyber-native-select option {
      @apply bg-[#04090c] text-cyan-100;
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HardwareWorkshop {
  readonly workshopStore = inject(WorkshopStore);
  private readonly statsService = inject(ShurikenStatsService);
  private readonly router = inject(Router);

  readonly inventory = HARDWARE_INVENTORY;
  readonly activeShuriken = this.workshopStore.activeShuriken;
  readonly unlockedCount = computed(() => this.workshopStore.unlockedComponentIds().length);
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
      label: `${c.name} (Slots: ${c.routineCapacity})`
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
      (c) => ({ value: c.id, label: `${c.name} (+${c.shieldCapacity})` })
    );
    return [{ value: '', label: 'NONE [OFFLINE]' }, ...unlocked];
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

  programInRogueOS(): void {
    this.router.navigate(['/routine']);
  }

  deploy(): void {
    this.router.navigate(['/liberation']);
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
