import { Component, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PlayerStore } from '../services/player.store';

@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <header class="sticky top-0 z-50 w-full bg-[#030014]/95 border-b border-gray-800/90 backdrop-blur-sm px-3 sm:px-6 py-2.5">
      <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
        <a routerLink="/hub" class="font-black tracking-widest text-green-400 hover:text-green-300 uppercase whitespace-nowrap">
          ROGUE:BLADE
        </a>

        <div class="flex items-center gap-3 sm:gap-5 flex-wrap">
          <div class="flex items-center gap-1" title="Credits">
            <span class="text-gray-400 uppercase">CR:</span>
            <span class="font-bold text-yellow-400">{{ playerStore.resources().credits | number }}</span>
          </div>
          <div class="flex items-center gap-1" title="Polymer">
            <span class="text-gray-400 uppercase">PLY:</span>
            <span class="font-bold text-blue-400">{{ playerStore.resources().polymer | number }}</span>
          </div>
          <div class="flex items-center gap-1" title="Scrap">
            <span class="text-gray-400 uppercase">SCR:</span>
            <span class="font-bold text-orange-400">{{ playerStore.resources().scrap | number }}</span>
          </div>

          <a routerLink="/settings"
             class="bg-gray-900 border border-gray-700 hover:border-gray-400 text-gray-200 px-2.5 py-1.5 transition-colors tracking-wider inline-flex items-center gap-1.5 min-h-[36px]">
            <span class="text-blue-400">⚙</span>
            <span class="hidden sm:inline">SETTINGS</span>
          </a>
        </div>
      </div>
    </header>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TopBar {
  readonly playerStore = inject(PlayerStore);
}
