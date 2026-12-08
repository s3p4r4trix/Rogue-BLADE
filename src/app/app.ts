import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { RoomTabBar } from './components/room-tab-bar';
import { TopBar } from './components/top-bar';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, TopBar, RoomTabBar],
  template: `
    <div class="min-h-screen flex flex-col">
      <app-top-bar />
      <main class="flex-1 relative z-10"
            [class.sx-tab-bar-offset]="showRoomTabs()">
        <router-outlet />
      </main>
      @if (showRoomTabs()) {
        <app-room-tab-bar />
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class App {
  private readonly router = inject(Router);

  /**
   * WHY: The strike report route hosts the live combat arena. Room tabs there would invite
   * leaving mid-fight and would cover the arena's own controls on phones, so they are hidden
   * until the player returns to a Substrata room.
   */
  readonly showRoomTabs = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(event => !event.urlAfterRedirects.startsWith('/strike-report')),
    ),
    { initialValue: true },
  );
}
