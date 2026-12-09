import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ROOM_NAVIGATION } from '../constants/room-navigation';
import { PlayerStore } from '../services/player.store';

/**
 * Below 1280px readouts use compact notation (`123.5K`) in a 2x2 grid. WHY: four currencies at
 * full width (`123,456`) pushed Zenith Data under the Settings button at 375px and overflowed
 * the room navigation at 768px and 1024px. The full amount stays in each readout's tooltip.
 */
const COMPACT_NUMBER = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/**
 * Sticky header: brand, room navigation (desktop only; phones use RoomTabBar), resource
 * readouts, and Settings. Resources are spelled out on wide screens and abbreviated on phones,
 * with the full name always available as the accessible label.
 */
@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [DecimalPipe, RouterLink, RouterLinkActive],
  template: `
    <header class="sticky top-0 z-50 w-full bg-[#040a0e]/92 backdrop-blur-sm px-2.5 sm:px-6 shadow-[0_8px_24px_rgba(0,0,0,0.55)] border-b border-emerald-800/60">
      <div class="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3 h-14 min-w-0">
        <a routerLink="/hub" class="font-mono font-black text-xs sm:text-base tracking-normal sm:tracking-wide text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0">
          ROGUE:BLADE
        </a>

        <nav aria-label="Rooms" class="hidden md:flex items-center gap-1 h-full">
          @for (room of rooms; track room.path) {
            <a [routerLink]="'/' + room.path"
               routerLinkActive="text-emerald-100 shadow-[inset_0_-2px_0_rgb(52,211,153)]"
               #linkState="routerLinkActive"
               [attr.aria-current]="linkState.isActive ? 'page' : null"
               [title]="room.purpose"
               class="h-full inline-flex items-center px-3 text-sm font-medium text-emerald-100/60 hover:text-emerald-100 transition-colors">
              {{ room.label }}
            </a>
          }
        </nav>

        <div class="flex items-center gap-2 sm:gap-4 shrink-0">
          <dl class="grid grid-cols-[auto_auto] gap-x-3 gap-y-0 text-xs shrink-0 xl:flex xl:items-center xl:gap-4 xl:text-sm">
            @for (resource of resourceReadouts(); track resource.name) {
              <div class="flex items-baseline gap-0.5 sm:gap-1 whitespace-nowrap" [title]="resource.name + ': ' + (resource.amount | number)">
                <dt class="text-emerald-100/60">
                  <span class="lg:hidden" aria-hidden="true">{{ resource.shortName }}</span>
                  <span class="hidden lg:inline">{{ resource.name }}</span>
                  <span class="sr-only lg:hidden">{{ resource.name }}</span>
                </dt>
                <dd class="sx-readout" [class]="resource.colorClass">
                  <span class="xl:hidden">{{ resource.compactAmount }}</span>
                  <span class="hidden xl:inline">{{ resource.amount | number }}</span>
                </dd>
              </div>
            }
          </dl>

          <a routerLink="/settings"
             routerLinkActive="text-cyan-200 border-cyan-400"
             #settingsLink="routerLinkActive"
             [attr.aria-current]="settingsLink.isActive ? 'page' : null"
             aria-label="Settings"
             title="Settings"
             class="sx-btn shrink-0 inline-flex items-center justify-center w-11 h-11 border border-emerald-800/70 text-emerald-100/70 hover:text-cyan-100 hover:border-cyan-400 transition-colors">
            <svg viewBox="0 0 24 24" aria-hidden="true" class="w-5 h-5 fill-none stroke-current" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          </a>
        </div>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopBar {
  readonly playerStore = inject(PlayerStore);
  readonly rooms = ROOM_NAVIGATION;

  /**
   * Resource readouts in display order. WHY a list: one loop keeps the readouts styled
   * identically, and the long/short names live next to each other instead of in three
   * hand-copied template blocks.
   */
  readonly resourceReadouts = computed(() => {
    const resources = this.playerStore.resources();
    return ([
      { name: 'Credits', shortName: 'CR', amount: resources.credits, colorClass: 'text-amber-300' },
      { name: 'Polymer', shortName: 'PLY', amount: resources.polymer, colorClass: 'text-cyan-300' },
      { name: 'Scrap', shortName: 'SCR', amount: resources.scrap, colorClass: 'text-orange-300' },
      { name: 'Zenith Data', shortName: 'ZD', amount: resources.zenithData, colorClass: 'text-violet-300' },
    ]).map((readout) => ({ ...readout, compactAmount: COMPACT_NUMBER.format(readout.amount) }));
  });
}
