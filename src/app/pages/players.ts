import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StoreService } from '../core/store.service';
import { ATTRS, GkRole, Player, Ratings, TEAM_COLORS, emptyRatings, overall } from '../core/models';

@Component({
  selector: 'app-players',
  imports: [FormsModule],
  template: `
    <div class="page">
      <div class="row">
        <h1 class="grow">👥 שחקנים ({{ store.players().length }})</h1>
        <button class="primary" (click)="startNew()">➕ שחקן חדש</button>
      </div>
      <input type="text" placeholder="🔎 חיפוש..." [ngModel]="q()" (ngModelChange)="q.set($event)" style="margin-bottom:12px">

      @if (editing(); as e) {
        <div class="card edit">
          <h2>{{ e.id ? 'עריכת ' + e.name : 'שחקן חדש' }}</h2>
          <div class="grid c2">
            <div><label class="small muted">שם</label><input type="text" [(ngModel)]="e.name"></div>
            <div><label class="small muted">כינוי (אופציונלי, גם מזהה בהזנת שמות)</label><input type="text" [(ngModel)]="e.nickname"></div>
          </div>
          <div class="row" style="margin-top:10px; gap:18px">
            <label class="row" title="משחק בשער תמיד, ויהי מה"><input type="checkbox" [ngModel]="e.gkRole === 'only'" (ngModelChange)="e.gkRole = $event ? 'only' : 'none'"> 🧤 שוער קבוע</label>
            @if (e.gkRole !== 'only') {
              <label class="row" title="ברירת מחדל לשוער, אפשר לשנות כל שבוע בדף הכוחות"><input type="checkbox" [ngModel]="e.gkRole === 'usually'" (ngModelChange)="e.gkRole = $event ? 'usually' : 'none'"> לרוב שוער</label>
            }
            <label class="row" title="אם יצא בקבוצה בצבע אחר, הצבעים של הקבוצות יוחלפו">
              צבע קבוע:
              <select style="width:auto" [ngModel]="e.fixedColor ?? ''" (ngModelChange)="e.fixedColor = $event || undefined">
                <option value="">ללא</option>
                @for (c of colors; track c.key) { <option [value]="c.key">{{ c.emoji }} {{ c.label }}</option> }
              </select>
            </label>
          </div>
          @if (error()) { <div class="alert err" style="margin-top:8px">{{ error() }}</div> }
          <div class="grid c2" style="margin-top:12px">
            @for (a of attrs; track a.key) {
              <div>
                <div class="row">
                  <span>{{ a.icon }} {{ a.label }}</span><span class="grow"></span>
                  <input type="number" min="0" max="10" step="0.1" class="num"
                    [ngModel]="e.ratings[a.key]" (ngModelChange)="setRating(a.key, $event)">
                </div>
                <input type="range" min="0" max="10" step="0.1" [ngModel]="e.ratings[a.key]" (ngModelChange)="setRating(a.key, $event)">
              </div>
            }
          </div>
          <div style="margin-top:10px"><label class="small muted">הערות</label><textarea rows="2" [(ngModel)]="e.notes"></textarea></div>
          <div class="row" style="margin-top:12px">
            <b>דירוג כללי: {{ overallOf(e.ratings).toFixed(1) }}</b>
            <span class="grow"></span>
            <button class="ghost" (click)="editing.set(null)">ביטול</button>
            <button class="primary" (click)="save()">שמור</button>
          </div>
        </div>
      }

      <div class="grid c3">
        @for (p of filtered(); track p.id) {
          <div class="card pc">
            <div class="row">
              <b class="grow">{{ p.name }} @if (p.nickname) { <span class="muted small">({{ p.nickname }})</span> } @if (p.gkRole === 'only') { <span class="muted small" title="שוער קבוע">· שוער קבוע</span> } @else if (p.gkRole === 'usually') { <span class="muted small" title="לרוב שוער">· לרוב שוער</span> } @if (p.fixedColor) { <span class="muted small">· תמיד {{ colorLabel(p.fixedColor) }}</span> }</b>
              <span class="badge ov">{{ overallOf(p.ratings).toFixed(1) }}</span>
            </div>
            <div class="mini">
              @for (a of attrs; track a.key) {
                <span [title]="a.label">{{ a.icon }} {{ p.ratings[a.key].toFixed(1) }}</span>
              }
            </div>
            <div class="row" style="margin-top:8px">
              <button class="small" (click)="edit(p)">✏️ ערוך</button>
              <button class="small danger" (click)="remove(p)">🗑️ מחק</button>
            </div>
          </div>
        } @empty {
          <p class="muted">אין שחקנים. הוסיפו שחקן חדש.</p>
        }
      </div>
    </div>
  `,
  styles: `
    .edit { border-color: var(--accent); }
    .num { width: 70px; padding: 4px 8px; }
    .mini { display: grid; grid-template-columns: repeat(2, 1fr); gap: 2px 8px; font-size: .85rem; color: var(--muted); margin-top: 6px; }
    .ov { background: var(--accent); color: #fff; }
    label { display: block; margin-bottom: 3px; }
  `,
})
export class PlayersPage {
  readonly store = inject(StoreService);
  readonly attrs = ATTRS;
  readonly q = signal('');
  readonly colors = TEAM_COLORS;
  colorLabel(k: string): string {
    return TEAM_COLORS.find((c) => c.key === k)?.label ?? '';
  }
  readonly editing = signal<Player | null>(null);
  readonly error = signal('');

  readonly filtered = computed(() => {
    const q = this.q().trim();
    return [...this.store.players()]
      .filter((p) => !q || p.name.includes(q) || (p.nickname ?? '').includes(q))
      .sort((a, b) => overall(b.ratings) - overall(a.ratings));
  });

  overallOf(r: Ratings): number {
    return overall(r);
  }

  startNew(): void {
    this.error.set('');
    this.editing.set({ id: '', name: '', ratings: emptyRatings(5), samples: {}, gkRole: 'none' });
  }

  edit(p: Player): void {
    this.error.set('');
    this.editing.set({ ...p, ratings: { ...p.ratings } });
  }

  setRating(k: keyof Ratings, v: number | string): void {
    const e = this.editing();
    if (!e) return;
    const n = Math.min(10, Math.max(0, Math.round(Number(v) * 10) / 10 || 0));
    this.editing.set({ ...e, ratings: { ...e.ratings, [k]: n } });
  }

  save(): void {
    const e = this.editing();
    if (!e) return;
    const name = e.name.trim();
    if (!name) return this.error.set('חובה להזין שם');
    if (this.store.nameExists(name, e.id || undefined)) return this.error.set('כבר קיים שחקן בשם הזה');
    const data = { name, nickname: e.nickname?.trim() || undefined, ratings: e.ratings, notes: e.notes, gkRole: (e.gkRole ?? 'none') as GkRole, fixedColor: e.fixedColor };
    if (e.id) this.store.updatePlayer(e.id, data);
    else this.store.addPlayer(data);
    this.editing.set(null);
  }

  remove(p: Player): void {
    if (confirm(`למחוק את ${p.name}? גם הכימיות שלו יימחקו.`)) this.store.removePlayer(p.id);
  }
}
