import { Component, computed, inject, signal } from '@angular/core';
import { StoreService } from '../core/store.service';
import { ATTRS, ATTR_MAP, AttrKey, Player } from '../core/models';
import { applyComparison, pairId, pickNextPair } from '../core/rating';
import { CompareButtons, Pick } from './compare-buttons';

interface Q {
  a: Player;
  b: Player;
  attr: AttrKey;
}

@Component({
  selector: 'app-rankings',
  imports: [CompareButtons],
  template: `
    <div class="page">
      <h1>📊 בניית דירוגים</h1>
      <p class="muted">
        המערכת שואלת "מי יותר טוב ב...?" בין שני שחקנים, ומתקנת את הדירוגים לפי התשובות.
        שואלת קודם על שחקנים קרובים ועל פרמטרים שעוד לא נבדקו.
      </p>

      <div class="card">
        <div class="small muted" style="margin-bottom:6px">פרמטרים לשאול עליהם:</div>
        <div class="row">
          @for (a of attrs; track a.key) {
            <button class="small" [class.primary]="sel().has(a.key)" (click)="toggleAttr(a.key)">{{ a.icon }} {{ a.label }}</button>
          }
        </div>
        <div class="row" style="margin-top:10px">
          <span class="muted small">שחקנים שמשתתפים: </span>
          <button class="small" (click)="onlyThisWeek()">רק מי שהקליד בעמוד הכוחות</button>
          <button class="small ghost" (click)="allPlayers()">כולם</button>
          <span class="chip">{{ pool().length }} שחקנים</span>
        </div>
      </div>

      @if (q(); as cur) {
        <div class="card qcard">
          <div class="small muted">{{ answered() }} שאלות נענו</div>
          <h2>{{ info(cur.attr).icon }} {{ info(cur.attr).question }}</h2>
          <p class="muted small">{{ info(cur.attr).hint }}</p>
          <app-compare-buttons [a]="cur.a.name" [b]="cur.b.name" (pick)="answer($event)" />
          <div class="row" style="justify-content:center;margin-top:12px">
            <button class="ghost" (click)="skip()">⏭️ לא יודע / דלג</button>
            <button class="ghost" (click)="undo()" [disabled]="!undoStack().length">↩️ בטל</button>
          </div>
        </div>
      } @else {
        <div class="card">
          @if (pool().length < 2) { <p>צריך לפחות 2 שחקנים.</p> }
          @else { <p>🎉 עברנו על כל הצירופים האפשריים. אפשר לאפס ולשאול שוב.</p>
            <button (click)="asked.set(emptySet())">אפס שאלות</button> }
        </div>
      }

      <div class="card">
        <h2>דירוג נוכחי</h2>
        <div class="tbl">
          <div class="r h"><span>שחקן</span>@for (a of attrs; track a.key) { <span [title]="a.label">{{ a.icon }}</span> }</div>
          @for (p of pool(); track p.id) {
            <div class="r"><span>{{ p.name }}</span>@for (a of attrs; track a.key) { <span [style.opacity]="0.5 + (p.samples[a.key] ?? 0) / 8">{{ p.ratings[a.key].toFixed(1) }}</span> }</div>
          }
        </div>
        <p class="small muted">מספרים בהירים = יותר בטוחים (נשאלו עליהם יותר).</p>
      </div>
    </div>
  `,
  styles: `
    .qcard { text-align: center; border-color: var(--accent); }
    .vs { display: flex; align-items: stretch; gap: 14px; justify-content: center; margin-top: 14px; }
    .opt { flex: 1; max-width: 260px; padding: 22px 10px; font-size: 1.4rem; display: flex; flex-direction: column; gap: 6px; }
    .opt:hover { background: var(--accent); color: #fff; }
    .opt small { font-size: .8rem; opacity: .7; }
    .v { align-self: center; color: var(--muted); font-weight: 800; }
    .tbl { overflow-x: auto; }
    .r { display: grid; grid-template-columns: 90px; grid-auto-columns: 1fr; grid-auto-flow: column; gap: 4px; padding: 4px 0; border-bottom: 1px solid var(--line); text-align: center; min-width: 600px; }
    .r span:first-child { text-align: right; }
    .r.h { color: var(--muted); }
  `,
})
export class RankingsPage {
  readonly store = inject(StoreService);
  readonly attrs = ATTRS;
  readonly sel = signal(new Set<AttrKey>(ATTRS.map((a) => a.key)));
  readonly asked = signal(new Set<string>());
  readonly answered = signal(0);
  readonly poolIds = signal<string[] | null>(null);
  readonly undoStack = signal<{ players: Player[]; key: string }[]>([]);
  private readonly tick = signal(0);

  readonly pool = computed(() => {
    const ids = this.poolIds();
    const all = this.store.players();
    return ids ? all.filter((p) => ids.includes(p.id)) : all;
  });

  readonly q = computed<Q | null>(() => {
    this.tick();
    return pickNextPair(this.pool(), this.asked(), [...this.sel()]);
  });

  info(k: AttrKey) {
    return ATTR_MAP[k];
  }
  emptySet() {
    return new Set<string>();
  }

  toggleAttr(k: AttrKey): void {
    const s = new Set(this.sel());
    if (s.has(k)) { if (s.size > 1) s.delete(k); } else s.add(k);
    this.sel.set(s);
  }

  onlyThisWeek(): void {
    const names = this.store.lineupText().split(/[\n,]+/).map((s) => s.trim());
    const ids = this.store.players().filter((p) => names.includes(p.name)).map((p) => p.id);
    this.poolIds.set(ids.length >= 2 ? ids : null);
  }
  allPlayers(): void {
    this.poolIds.set(null);
  }

  answer(p: Pick): void {
    const cur = this.q();
    if (!cur) return;
    const { a, b } = applyComparison(cur.a, cur.b, cur.attr, p.ans, p.strength);
    this.undoStack.update((s) => [...s, { players: [cur.a, cur.b], key: pairId(cur.attr, cur.a.id, cur.b.id) }]);
    this.store.updatePlayers(new Map([[a.id, a], [b.id, b]]));
    this.markAsked(cur);
    this.answered.update((n) => n + 1);
  }

  skip(): void {
    const cur = this.q();
    if (!cur) return;
    this.markAsked(cur);
  }

  undo(): void {
    const st = this.undoStack();
    const last = st[st.length - 1];
    if (!last) return;
    this.store.updatePlayers(new Map(last.players.map((p) => [p.id, p])));
    const s = new Set(this.asked());
    s.delete(last.key);
    this.asked.set(s);
    this.undoStack.set(st.slice(0, -1));
    this.answered.update((n) => Math.max(0, n - 1));
  }

  private markAsked(cur: Q): void {
    const s = new Set(this.asked());
    s.add(pairId(cur.attr, cur.a.id, cur.b.id));
    this.asked.set(s);
    this.tick.update((n) => n + 1);
  }
}
