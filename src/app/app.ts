import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TopBar } from './components/top-bar';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet, TopBar],
  template: `
    <div class="min-h-screen flex flex-col">
      <app-top-bar />
      <main class="flex-1 relative z-10">
        <router-outlet />
      </main>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class App {}
