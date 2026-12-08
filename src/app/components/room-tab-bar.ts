import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ROOM_NAVIGATION } from '../constants/room-navigation';

/**
 * Phone-only bottom tab bar (hidden from the md breakpoint up, where the top bar shows the same
 * rooms). WHY: thumb-reachable room switching replaces the per-page "BACK_TO_HUB" buttons and
 * ad-hoc cross-links, so every room is always exactly one tap away from every other room.
 */
@Component({
  selector: 'app-room-tab-bar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Rooms"
         data-testid="room-tab-bar"
         class="md:hidden fixed inset-x-0 bottom-0 z-50 bg-[#040a0e]/96 backdrop-blur-sm border-t border-emerald-800/60 pb-[env(safe-area-inset-bottom)]">
      <ul class="grid grid-cols-5 h-[var(--sx-tab-bar-height)]">
        @for (room of rooms; track room.path) {
          <li>
            <a [routerLink]="'/' + room.path"
               routerLinkActive="text-emerald-200 bg-emerald-400/10 shadow-[inset_0_2px_0_rgb(52,211,153)]"
               #linkState="routerLinkActive"
               [attr.aria-current]="linkState.isActive ? 'page' : null"
               [attr.data-testid]="'room-tab-' + room.path"
               [title]="room.purpose"
               class="h-full flex flex-col items-center justify-center gap-1 text-xs font-medium text-emerald-100/60 hover:text-emerald-100 transition-colors">
              <svg viewBox="0 0 24 24" aria-hidden="true" class="w-5 h-5 fill-none stroke-current" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                <path [attr.d]="room.iconPath" />
              </svg>
              {{ room.shortLabel }}
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomTabBar {
  readonly rooms = ROOM_NAVIGATION;
}
