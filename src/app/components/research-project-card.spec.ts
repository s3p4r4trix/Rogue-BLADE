import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { PlayerResources } from '../models/player-model';
import { ResearchProject } from '../models/research-model';
import { ResearchProjectCard } from './research-project-card';

/** Baseline project that is neither started nor finished; tests override single fields. */
const BASE_PROJECT: ResearchProject = {
  id: 'test-project',
  name: 'Test Alloy',
  description: 'A blueprint used only by this spec.',
  category: 'ALLOY',
  cost: { polymer: 10, zenithData: 30 },
  timeToCompleteSeconds: 12,
  prerequisites: [],
  isCompleted: false,
  isStarted: false,
  progressPercent: 0,
};

const RICH_RESOURCES: PlayerResources = { credits: 999, polymer: 999, scrap: 999, zenithData: 999 };

interface CardInputs {
  project?: Partial<ResearchProject>;
  prereqsMet?: boolean;
  canAfford?: boolean;
  decoderBusy?: boolean;
  resources?: PlayerResources;
}

describe('ResearchProjectCard', () => {
  let fixture: ComponentFixture<ResearchProjectCard>;

  beforeEach(async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({ imports: [ResearchProjectCard] }).compileComponents();
  });

  /** Renders the card through real signal inputs (setInput), which only works with the Angular compiler. */
  function render(inputs: CardInputs = {}): HTMLElement {
    fixture = TestBed.createComponent(ResearchProjectCard);
    fixture.componentRef.setInput('project', { ...BASE_PROJECT, ...inputs.project });
    fixture.componentRef.setInput('prereqsMet', inputs.prereqsMet ?? true);
    fixture.componentRef.setInput('canAfford', inputs.canAfford ?? true);
    fixture.componentRef.setInput('decoderBusy', inputs.decoderBusy ?? false);
    fixture.componentRef.setInput('prereqLabels', 'Kinetic Primer');
    fixture.componentRef.setInput('resources', inputs.resources ?? RICH_RESOURCES);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('article') as HTMLElement;
  }

  /**
   * WHY: The research room teaches one color vocabulary. An affordable project with its
   * prerequisites met must read "Available" and offer the Start button, otherwise players can't
   * tell what they can research right now.
   */
  it('renders the available state with an enabled Start button', () => {
    const card = render();
    expect(card.dataset['state']).toBe('available');
    expect(card.textContent).toContain('Available');
    const button = card.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Start · 12s');
  });

  /**
   * WHY: Locked must be grey and explain the missing prerequisite, never red. Red is reserved
   * for shortages, so a locked row that looked red would teach the wrong meaning.
   */
  it('renders the locked state grey with its prerequisite and no Start button', () => {
    const card = render({ prereqsMet: false, canAfford: false });
    expect(card.dataset['state']).toBe('locked');
    expect(card.textContent).toContain('Requires Kinetic Primer');
    expect(card.querySelector('button')).toBeNull();
    const badge = card.querySelector('.sx-chip') as HTMLElement;
    expect(badge.className).toContain('text-slate-400');
    expect(badge.className).not.toContain('rose');
  });

  /**
   * WHY: When the player is short, the have/need cost must flag exactly the missing resource
   * in red so they know what to earn, while resources they already have stay neutral.
   */
  it('renders the unaffordable state and marks only the short resource red', () => {
    const card = render({ canAfford: false, resources: { credits: 999, polymer: 0, scrap: 999, zenithData: 999 } });
    expect(card.dataset['state']).toBe('unaffordable');
    expect(card.textContent).toContain('Need resources');
    const amounts = Array.from(card.querySelectorAll('dd')) as HTMLElement[];
    expect(amounts.map((amount) => amount.textContent?.replace(/\s+/g, ''))).toEqual(['0/10', '999/30']);
    expect(amounts[0].className).toContain('text-rose-300');
    expect(amounts[1].className).not.toContain('rose');
    expect(card.querySelector('button')).toBeNull();
  });

  /**
   * WHY: Only one project can research at a time. A second available project must show the
   * slot as busy instead of letting the player press a button that does nothing.
   */
  it('disables Start while another project occupies the decoder', () => {
    const card = render({ decoderBusy: true });
    const button = card.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain('Slot busy');
  });

  /**
   * WHY: A running project replaces its cost block with progress. Fractional progress must be
   * rounded for display so the label never shows raw floating-point noise.
   */
  it('renders in-progress with a rounded percentage', () => {
    const card = render({ project: { isStarted: true, progressPercent: 33.3333333 } });
    expect(card.dataset['state']).toBe('in-progress');
    expect(card.textContent).toContain('Researching');
    expect(card.textContent).toContain('33%');
    expect(card.querySelector('dl')).toBeNull();
  });

  /**
   * WHY: A finished project must win over every other flag (even if prerequisites were later
   * reset) and point the player to where the unlock lives, a bay or a Workshop part.
   */
  it('renders done for a finished bay unlock even with prerequisites unmet', () => {
    const card = render({ project: { isCompleted: true, isStarted: true, unlockedBayNumber: 2 }, prereqsMet: false });
    expect(card.dataset['state']).toBe('done');
    expect(card.textContent).toContain('Unlocked');
    expect(card.textContent).toContain('Bay unlocked for good');
  });

  /**
   * WHY: The decode output is the only way the card starts research. It must emit the
   * project's own ID so the chamber starts the right blueprint.
   */
  it('emits the project id when Start is pressed', () => {
    const card = render();
    const emitted: string[] = [];
    fixture.componentInstance.decode.subscribe((projectId) => emitted.push(projectId));
    (card.querySelector('button') as HTMLButtonElement).click();
    expect(emitted).toEqual(['test-project']);
  });
});
