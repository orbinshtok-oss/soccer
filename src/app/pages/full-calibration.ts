import { Component, Injectable, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StoreService } from '../core/store.service';
import { ATTRS, ATTR_MAP, AttrKey, FullDraft, overall } from '../core/models';
import { FullCalibration } from '../core/full-calibration';
import { inactiveLabel } from '../core/attendance';
import { Strength } from '../core/rating';
import { CompareButtons, Pick } from './compare-buttons';

/** שניות משוערות לשאלה אחת (קליק אחד) */
const SEC_PER_Q = 3;

/** מחזיק את הסשן בין מעברי עמודים (לא נשמר בקובץ עד האישור) */
@Injectable({ providedIn: 'root' })
export class FullCalSession {
  readonly cal = signal<FullCalibration | null>(null);
  readonly reviewing = signal(false);
}

@Component({
  selector: 'app-full-calibration',
  imports: [FormsModule, DatePipe, CompareButtons],
  template: `
    @if (!s.cal()) {
      @if (store.drafts().full; as d) {
        <div class="card resume">
          <h2>⏸️ יש כיול מלא שנעצר באמצע</h2>
          <p>
            נענו {{ d.manual }} שאלות · הושלם {{ pct(d) }}% ·
            נשמר ב-{{ d.savedAt | date: 'dd/MM HH:mm' }} · {{ d.playerIds.length }} שחקנים
          </p>
          <div class="bar"><i [style.width.%]="pct(d)"></i></div>
          <div class="row">
            <button class="primary big" (click)="resume()">▶️ המשך מאיפה שעצרתי</button>
            <button class="ghost danger" (click)="discardDraft()">🗑️ מחק טיוטה</button>
          </div>
        </div>
      }
      <div class="card">
        <h2>כיול מלא</h2>
        <p class="muted">שאלה אחת בכל פעם, קליק אחד לתשובה (או מקשים 1–5). התוצאה מחושבת מכל התשובות יחד, ורק בסוף שואלים אם לשמור.</p>

        <div class="small muted">שחקנים ({{ chosen().size }}):</div>
        <div class="row" style="margin-bottom:10px">
          @for (p of store.players(); track p.id) {
            <button class="small" [class.primary]="chosen().has(p.id)" [class.dim]="isInactive(p.id)" [title]="inactiveText(p.id)" (click)="togglePlayer(p.id)">{{ p.name }}@if (isInactive(p.id)) { 💤 }</button>
          }
          <button class="small ghost" (click)="allPlayers()">כולם</button>
          @if (inactiveNames().length) { <button class="small ghost" (click)="activeOnly()">רק פעילים</button> }
        </div>
        @if (inactiveNames().length) {
          <div class="small muted" style="margin-bottom:10px">
            💤 לא נבחרו מראש כי לא הופיעו בכוחות שאושרו לאחרונה: {{ inactiveNames().join(', ') }}. אפשר ללחוץ עליהם כדי להוסיף.
          </div>
        }

        <div class="small muted">פרמטרים ({{ attrSel().size }}):</div>
        <div class="row" style="margin-bottom:12px">
          @for (a of attrs; track a.key) {
            <button class="small" [class.primary]="attrSel().has(a.key)" (click)="toggleAttr(a.key)">{{ a.icon }} {{ a.label }}</button>
          }
        </div>

        <div class="small muted">עומק:</div>
        <div class="row" style="margin-bottom:12px">
          @for (m of depths; track m.k) {
            <button [class.primary]="depth() === m.k" (click)="depth.set(m.k)">
              <b>{{ m.label }}</b> <span class="small">{{ m.desc }}</span>
            </button>
          }
        </div>

        <div class="alert" [class.warn]="total() > 250" [class.ok]="total() <= 250">
          עד כ-{{ total() }} שאלות · עד ~{{ minutes() }} דקות
          <span class="small">(ההסקה חוסכת בפועל חלק גדול מזה)</span>
          @if (total() > 250) { · הרבה! עדיף "מהיר" או פחות פרמטרים. }
        </div>
        <button class="primary big" [disabled]="chosen().size < 3 || !attrSel().size" (click)="start()">▶️ התחל כיול מלא</button>
        @if (chosen().size < 3) { <span class="muted small"> נדרשים לפחות 3 שחקנים</span> }
      </div>
    } @else if (!s.reviewing() && !s.cal()!.finished) {
      @if (s.cal()!.current; as q) {
        <div class="card qcard">
          <div class="bar big"><i [style.width.%]="s.cal()!.progress * 100"></i></div>
          <div class="row" style="justify-content:space-between">
            <b>שאלה {{ s.cal()!.manual + 1 }}</b>
            <span class="chip">{{ (s.cal()!.progress * 100).toFixed(0) }}% הושלם</span>
            <span class="muted small">נותרו כ-{{ s.cal()!.remainingEstimate }} · ~{{ left() }} דק'</span>
          </div>
          @if (s.cal()!.auto > 0) {
            <div class="small" style="color:var(--good);margin-top:4px">🧠 חסכנו לך {{ s.cal()!.auto }} שאלות בהסקה</div>
          }
          <div class="steps">
            @for (p of s.cal()!.progressByAttr(); track p.attr) {
              <span class="st" [class.cur]="p.attr === q.attr" [class.ok]="p.done"
                [title]="info(p.attr).label + ': ' + p.pct + '%'">
                {{ info(p.attr).icon }} {{ p.done ? '✓' : p.pct + '%' }}
              </span>
            }
          </div>
          <h2>{{ info(q.attr).icon }} {{ info(q.attr).question }}</h2>
          <p class="muted small">{{ info(q.attr).hint }}</p>
          <app-compare-buttons [a]="q.a.name" [b]="q.b.name" (pick)="ans($event)" />
          <div class="row" style="justify-content:center;margin-top:12px">
            <button class="ghost" (click)="skipQ()">⏭️ דלג (לא יודע)</button>
            <button class="ghost" [disabled]="!s.cal()!.canUndo" (click)="undo()">↩️ בטל</button>
          </div>
          <div class="row" style="justify-content:center;margin-top:14px">
            <button class="small" (click)="pause()">⏸️ שמור והמשך אחר כך</button>
            <button class="small" (click)="review()" [disabled]="s.cal()!.answered === 0">🏁 סיים עכשיו וראה תוצאות</button>
            <button class="small ghost danger" (click)="abort()">ביטול הכיול</button>
          </div>
          <div class="small muted" style="margin-top:8px">💾 מתעדכן בקובץ אוטומטית אחרי כל תשובה{{ savedAt() }}</div>
        </div>
      }
    } @else {
      <div class="card">
        <h2>🏁 תוצאות הכיול המלא ({{ s.cal()!.answered }} תשובות)</h2>
        <div class="row">
          <span class="muted small">פיזור הדירוגים:</span>
          <input type="range" min="0.5" max="3" step="0.1" [ngModel]="spread()" (ngModelChange)="spread.set(+$event)" style="max-width:240px">
          <span class="chip">×{{ spread().toFixed(1) }}</span>
        </div>
        <div class="tbl">
          <div class="r h"><span>שחקן</span>@for (a of usedAttrs(); track a.key) { <span [title]="a.label">{{ a.icon }}</span> }<span>כללי</span></div>
          @for (row of preview(); track row.id) {
            <div class="r">
              <span>{{ row.name }}</span>
              @for (a of usedAttrs(); track a.key) {
                <span [style.color]="color(row.delta[a.key])">{{ row.now[a.key].toFixed(1) }}</span>
              }
              <b>{{ row.ovNow.toFixed(1) }}</b>
            </div>
          }
        </div>
        <p class="small muted">צבע ירוק/אדום = עלייה/ירידה לעומת הדירוג הקיים.</p>
        <div class="row">
          <button class="ghost" (click)="s.reviewing.set(false)" [disabled]="s.cal()!.finished">↩️ חזרה לשאלות</button>
          <span class="grow"></span>
          <button class="ghost danger" (click)="abort()">זרוק</button>
          <button class="primary big" (click)="apply()">💾 שמור דירוגים</button>
        </div>
      </div>
    }
  `,
  styles: `
    .qcard { text-align: center; border-color: var(--accent); }
    .vs { display: flex; gap: 14px; justify-content: center; margin-top: 14px; }
    .opt { flex: 1; max-width: 260px; padding: 26px 10px; font-size: 1.5rem; }
    .opt:hover { background: var(--accent); color: #fff; }
    .v { align-self: center; color: var(--muted); font-weight: 800; }
    .bar { height: 6px; background: var(--bg2); border-radius: 3px; margin-bottom: 10px; overflow: hidden; }
    .bar.big { height: 14px; border-radius: 7px; }
    .bar i { display: block; height: 100%; background: var(--accent); transition: .2s; }
    .resume { border-color: var(--warn); }
    .dim { opacity: .6; }
    .steps { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 6px 0 10px; }
    .st { font-size: .8rem; padding: 2px 9px; border-radius: 999px; background: var(--bg2); border: 1px solid var(--line); color: var(--muted); }
    .st.cur { border-color: var(--accent); color: var(--text); font-weight: 700; }
    .st.ok { color: var(--good); }
    .tbl { overflow-x: auto; margin: 12px 0; }
    .r { display: grid; grid-template-columns: 90px; grid-auto-columns: 1fr; grid-auto-flow: column; gap: 4px; padding: 5px 0; border-bottom: 1px solid var(--line); text-align: center; min-width: 640px; }
    .r span:first-child { text-align: right; }
    .r.h { color: var(--muted); }
  `,
})
export class FullCalibrationView {
  readonly store = inject(StoreService);
  readonly s = inject(FullCalSession);
  readonly attrs = ATTRS;
  /** יעד כיסוי: איזה חלק מהזוגות חייב להיות ידוע (בשאלה או בהסקה) לפני שעוברים לפרמטר הבא */
  readonly depths: { k: 'quick' | 'balanced' | 'full'; label: string; desc: string; cov: number }[] = [
    { k: 'quick', label: '⚡ מהיר', desc: 'מספיק לתמונה כללית', cov: 0.5 },
    { k: 'balanced', label: '⚖️ מאוזן', desc: 'מומלץ', cov: 0.75 },
    { k: 'full', label: '🔬 מלא', desc: 'כל זוג ידוע (בשאלה או בהסקה)', cov: 1 },
  ];
  readonly depth = signal<'quick' | 'balanced' | 'full'>('balanced');
  readonly strength = signal<Strength>('slight');
  readonly spread = signal(1.5);

  readonly chosen = signal(
    new Set<string>(this.store.players().filter((p) => !this.store.activity().get(p.id)?.inactive).map((p) => p.id)),
  );
  readonly attrSel = signal(new Set<AttrKey>(ATTRS.map((a) => a.key)));

  private cov(): number {
    return this.depths.find((d) => d.k === this.depth())!.cov;
  }
  /** תקרה משוערת - ההסקה בפועל חוסכת לרוב עוד */
  readonly total = computed(() =>
    FullCalibration.estimate(this.chosen().size, this.attrSel().size, this.cov()),
  );
  readonly minutes = computed(() => Math.max(1, Math.round((this.total() * SEC_PER_Q) / 60)));

  readonly usedAttrs = () => ATTRS.filter((a) => this.s.cal()?.attrs.includes(a.key));

  /** מתודה (לא computed) כי הכיול הוא אובייקט משתנה */
  preview() {
    const c = this.s.cal();
    if (!c) return [];
    const res = c.results(this.spread());
    const used = this.usedAttrs();
    return c.players
      .map((p) => {
        const r = res.get(p.id) ?? {};
        const now = { ...p.ratings, ...r } as Record<AttrKey, number>;
        const delta = Object.fromEntries(used.map((a) => [a.key, now[a.key] - p.ratings[a.key]])) as Record<AttrKey, number>;
        return { id: p.id, name: p.name, now, delta, ovNow: overall(now) };
      })
      .sort((x, y) => y.ovNow - x.ovNow);
  }

  info(k: AttrKey) {
    return ATTR_MAP[k];
  }

  togglePlayer(id: string): void {
    const s = new Set(this.chosen());
    s.has(id) ? s.delete(id) : s.add(id);
    this.chosen.set(s);
  }
  allPlayers(): void {
    this.chosen.set(new Set(this.store.players().map((p) => p.id)));
  }
  activeOnly(): void {
    this.chosen.set(new Set(this.store.players().filter((p) => !this.isInactive(p.id)).map((p) => p.id)));
  }
  isInactive(id: string): boolean {
    return !!this.store.activity().get(id)?.inactive;
  }
  inactiveText(id: string): string {
    return inactiveLabel(this.store.activity().get(id));
  }
  readonly inactiveNames = computed(() =>
    this.store.players().filter((p) => this.store.activity().get(p.id)?.inactive).map((p) => p.name),
  );
  toggleAttr(k: AttrKey): void {
    const s = new Set(this.attrSel());
    s.has(k) ? s.delete(k) : s.add(k);
    this.attrSel.set(s);
  }

  start(): void {
    const players = this.store.players().filter((p) => this.chosen().has(p.id));
    if (this.store.drafts().full && !confirm('קיימת טיוטה שנעצרה באמצע. להחליף אותה בכיול חדש?')) return;
    this.s.reviewing.set(false);
    this.s.cal.set(
      new FullCalibration(
        players,
        ATTRS.map((a) => a.key).filter((k) => this.attrSel().has(k)),
        this.cov(),
      ),
    );
    this.persist();
  }

  // ----- טיוטה -----
  pct(d: FullDraft): number {
    return Math.round(d.progress * 100);
  }
  savedAt(): string {
    const d = this.store.drafts().full?.savedAt;
    return d ? ' · ' + new Date(d).toLocaleTimeString('he-IL') : '';
  }
  left(): number {
    const c = this.s.cal();
    return c ? Math.max(1, Math.round((c.remainingEstimate * SEC_PER_Q) / 60)) : 0;
  }

  private persist(): void {
    const c = this.s.cal();
    if (c) this.store.setDraft('full', c.toDraft(this.strength(), this.spread()));
  }

  resume(): void {
    const d = this.store.drafts().full;
    if (!d) return;
    const cal = FullCalibration.fromDraft(d, this.store.players());
    if (!cal) {
      alert('לא ניתן לשחזר את הטיוטה (שחקנים נמחקו).');
      return;
    }
    this.strength.set(d.strength);
    this.spread.set(d.spread);
    this.s.reviewing.set(cal.finished);
    this.s.cal.set(cal);
  }

  /** משאיר את הטיוטה בקובץ וחוזר למסך ההתחלה */
  pause(): void {
    this.persist();
    this.s.cal.set(null);
    this.s.reviewing.set(false);
  }

  discardDraft(): void {
    if (confirm('למחוק את הטיוטה? כל התשובות עד כה יאבדו.')) this.store.setDraft('full', null);
  }

  review(): void {
    this.persist();
    this.s.reviewing.set(true);
  }

  ans(p: Pick): void {
    this.s.cal()?.answer(p.ans, p.strength);
    this.persist();
  }
  skipQ(): void {
    this.s.cal()?.skip();
    this.persist();
  }
  undo(): void {
    this.s.cal()?.undo();
    this.persist();
  }

  abort(): void {
    if (confirm('לזרוק את כל התשובות של הכיול?')) {
      this.s.cal.set(null);
      this.s.reviewing.set(false);
      this.store.setDraft('full', null);
    }
  }

  color(d: number): string {
    return d > 0.05 ? 'var(--good)' : d < -0.05 ? 'var(--bad)' : 'inherit';
  }

  apply(): void {
    const c = this.s.cal();
    if (!c) return;
    const patches = new Map<string, any>();
    for (const [id, r] of c.results(this.spread())) {
      const p = this.store.getPlayer(id)!;
      const samples = { ...p.samples };
      for (const k of Object.keys(r) as AttrKey[]) samples[k] = (samples[k] ?? 0) + 3;
      patches.set(id, { ratings: { ...p.ratings, ...r }, samples });
    }
    this.store.updatePlayers(patches);
    this.store.setDraft('full', null);
    this.s.cal.set(null);
    this.s.reviewing.set(false);
  }
}
