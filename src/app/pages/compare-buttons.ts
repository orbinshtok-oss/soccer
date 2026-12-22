import { Component, HostListener, input, output } from '@angular/core';
import { Answer, Strength } from '../core/rating';

export interface Pick {
  ans: Answer;
  strength: Strength;
}

/**
 * חמישה כפתורים, קליק אחד לשאלה:
 * [A בהרבה] [A בקצת] [שווים] [B בקצת] [B בהרבה]
 * קיצורי מקלדת: 1-5 (משמאל לימין לפי הסדר החזותי מימין לשמאל)
 */
@Component({
  selector: 'app-compare-buttons',
  template: `
    <div class="names">
      <span class="n a">{{ a() }}</span>
      <span class="vs">מי יותר טוב?</span>
      <span class="n b">{{ b() }}</span>
    </div>
    <div class="five">
      <button class="x a2" (click)="emit('a', 'huge')"><b>{{ a() }}</b><small>בהרבה</small><kbd>1</kbd></button>
      <button class="x a1" (click)="emit('a', 'slight')"><b>{{ a() }}</b><small>בקצת</small><kbd>2</kbd></button>
      <button class="x eq" (click)="emit('equal', 'slight')"><b>שווים</b><small>בערך אותו דבר</small><kbd>3</kbd></button>
      <button class="x b1" (click)="emit('b', 'slight')"><b>{{ b() }}</b><small>בקצת</small><kbd>4</kbd></button>
      <button class="x b2" (click)="emit('b', 'huge')"><b>{{ b() }}</b><small>בהרבה</small><kbd>5</kbd></button>
    </div>
  `,
  styles: `
    :host { display: block; }
    .names { display: flex; justify-content: space-between; align-items: center; font-size: 1.6rem; font-weight: 800; margin: 10px 0 14px; gap: 8px; }
    .vs { font-size: .9rem; color: var(--muted); font-weight: 400; }
    .n.a { color: #15803d; }
    .n.b { color: #1d4ed8; }
    .five { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; }
    .x { position: relative; display: flex; flex-direction: column; gap: 2px; align-items: center; justify-content: center; padding: 16px 4px; min-height: 92px; border-width: 2px; }
    .x b { font-size: 1.05rem; overflow-wrap: anywhere; }
    .x small { font-size: .8rem; opacity: .8; }
    .x kbd { position: absolute; top: 4px; inset-inline-start: 6px; font-size: .65rem; opacity: .5; }
    .a2 { background: #bbf7d0; border-color: #16a34a; }
    .a1 { background: #e3f8ea; border-color: #86d3a1; }
    .b1 { background: #e4eefc; border-color: #8db4ea; }
    .b2 { background: #bfdbfe; border-color: #2563eb; }
    .eq { background: var(--card2); }
    .x:hover { filter: brightness(.95); transform: translateY(-2px); }
    @media (max-width: 640px) {
      .five { gap: 4px; }
      .x { padding: 10px 2px; min-height: 80px; }
      .x b { font-size: .8rem; }
      .x small { font-size: .7rem; }
      .names { font-size: 1.2rem; }
      .x kbd { display: none; }
    }
  `,
})
export class CompareButtons {
  readonly a = input.required<string>();
  readonly b = input.required<string>();
  readonly pick = output<Pick>();

  emit(ans: Answer, strength: Strength): void {
    this.pick.emit({ ans, strength });
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    const map: Record<string, [Answer, Strength]> = {
      '1': ['a', 'huge'],
      '2': ['a', 'slight'],
      '3': ['equal', 'slight'],
      '4': ['b', 'slight'],
      '5': ['b', 'huge'],
    };
    const m = map[e.key];
    if (m) {
      e.preventDefault();
      this.emit(m[0], m[1]);
    }
  }
}
