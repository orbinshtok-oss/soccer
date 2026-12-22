import { Component, computed, inject, signal } from '@angular/core';
import { StoreService } from '../core/store.service';
import { Player } from '../core/models';

@Component({
  selector: 'app-chemistry',
  template: `
    <div class="page">
      <h1>🧪 כימיה</h1>
      <p class="muted">
        שחקנים עם כימיה שלילית יופרדו בין קבוצות (אלא אם אין ברירה). כימיה חיובית תעדיף, אבל לא תכריח, לשים ביחד.
      </p>

      <div class="grid c2">
        <div class="card">
          <h2>בחרו שחקן</h2>
          <div class="row">
            @for (p of store.players(); track p.id) {
              <button class="pill" [class.primary]="sel() === p.id" (click)="sel.set(p.id)">{{ p.name }}</button>
            }
          </div>
        </div>

        <div class="card">
          @if (selected(); as s) {
            <h2>{{ s.name }} מול...</h2>
            @for (o of others(); track o.id) {
              <div class="rel">
                <span class="grow">{{ o.name }}</span>
                @for (v of values; track v.v) {
                  <button class="small" [class]="cls(v.v, store.getChem(s.id, o.id))"
                    [title]="v.label" (click)="store.setChem(s.id, o.id, v.v)">{{ v.icon }}</button>
                }
              </div>
            }
          } @else {
            <p class="muted">בחרו שחקן כדי לערוך את היחסים שלו.</p>
          }
        </div>
      </div>

      <div class="card">
        <h2>סיכום יחסים ({{ store.chemistry().length }})</h2>
        @for (c of sortedRel(); track $index) {
          <div class="row sum">
            <span class="chip" [class.err]="c.value < 0" [class.ok]="c.value > 0">{{ icon(c.value) }}</span>
            <span>{{ name(c.a) }} + {{ name(c.b) }}</span>
            <span class="grow muted small">{{ label(c.value) }}</span>
            <button class="small ghost" (click)="store.setChem(c.a, c.b, 0)">✖</button>
          </div>
        } @empty { <p class="muted">עוד לא הוגדרו יחסים.</p> }
      </div>
    </div>
  `,
  styles: `
    .pill { border-radius: 999px; }
    .rel { display: flex; align-items: center; gap: 4px; padding: 5px 0; border-bottom: 1px dashed var(--line); }
    .sum { padding: 4px 0; }
    .bad2 { background: var(--bad); color: #fff; }
    .bad1 { background: #7f2a2a; }
    .zero { background: var(--accent); color: #fff; }
    .good1 { background: #1f6a3a; }
    .good2 { background: var(--good); color: #fff; }
    .off { opacity: .45; }
  `,
})
export class ChemistryPage {
  readonly store = inject(StoreService);
  readonly sel = signal<string | null>(null);
  readonly values = [
    { v: -2, icon: '💥', label: 'פיצוץ - לא ביחד' },
    { v: -1, icon: '😒', label: 'לא מסתדרים' },
    { v: 0, icon: '➖', label: 'ניטרלי' },
    { v: 1, icon: '🙂', label: 'מסתדרים' },
    { v: 2, icon: '🤝', label: 'חברים טובים' },
  ];

  readonly selected = computed<Player | undefined>(() => {
    const id = this.sel();
    return id ? this.store.getPlayer(id) : undefined;
  });
  readonly others = computed(() => this.store.players().filter((p) => p.id !== this.sel()));
  readonly sortedRel = computed(() => [...this.store.chemistry()].sort((a, b) => a.value - b.value));

  cls(v: number, cur: number): string {
    if (v !== cur) return 'off';
    return { '-2': 'bad2', '-1': 'bad1', '0': 'zero', '1': 'good1', '2': 'good2' }[String(v)]!;
  }
  name(id: string): string {
    return this.store.getPlayer(id)?.name ?? '?';
  }
  icon(v: number): string {
    return this.values.find((x) => x.v === v)?.icon ?? '';
  }
  label(v: number): string {
    return this.values.find((x) => x.v === v)?.label ?? '';
  }
}
