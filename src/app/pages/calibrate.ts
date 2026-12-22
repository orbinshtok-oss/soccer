import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { StoreService } from '../core/store.service';
import { ATTRS, ATTR_MAP, AttrKey, Player, overall } from '../core/models';
import { Calibration } from '../core/rating';
import { inactiveLabel } from '../core/attendance';
import { FullCalibrationView } from './full-calibration';
import { CompareButtons, Pick } from './compare-buttons';

@Component({
  selector: 'app-calibrate',
  imports: [FullCalibrationView, DatePipe, CompareButtons],
  template: `
    <div class="page">
      <h1>🎚️ כיול</h1>
      <div class="row" style="margin-bottom:12px">
        <button [class.primary]="mode() === 'full'" (click)="mode.set('full')">
          👥 כיול מלא (כולם מול כולם) @if (store.drafts().full) { <span class="dotp">⏸️</span> }
        </button>
        <button [class.primary]="mode() === 'single'" (click)="mode.set('single')">
          🎯 כיול שחקן בודד @if (store.drafts().single) { <span class="dotp">⏸️</span> }
        </button>
      </div>

      @if (mode() === 'full') {
        <app-full-calibration />
      } @else {
        <p class="muted">בוחרים שחקן, ובכל פרמטר המערכת משווה אותו לשחקנים אחרים עד שמוצאים את המקום המדויק שלו בין כולם.</p>

        @if (!cal()) {
          @if (store.drafts().single; as d) {
            <div class="card resume">
              <h2>⏸️ יש כיול שנעצר באמצע</h2>
              <p>
                <b>{{ nameOf(d.targetId) }}</b> · נשמר ב-{{ d.savedAt | date: 'dd/MM HH:mm' }} ·
                {{ doneParams(d) }} מתוך {{ d.tracks.length }} פרמטרים הושלמו
              </p>
              <div class="row">
                <button class="primary big" (click)="resume()">▶️ המשך מאיפה שעצרתי</button>
                <button class="ghost danger" (click)="discard()">🗑️ מחק טיוטה</button>
              </div>
            </div>
          }
          <div class="card">
            <h2>מי לכייל?</h2>
            <div class="row">
              @for (p of store.players(); track p.id) {
                <button class="pill" [class.dim]="isInactive(p.id)" [title]="inactiveText(p.id)" (click)="start(p)">{{ p.name }}@if (isInactive(p.id)) { 💤 }</button>
              }
            </div>
            @if (inactiveCount()) {
              <div class="small muted" style="margin-top:8px">💤 לא הופיעו בכוחות שאושרו לאחרונה, ולכן לא ישמשו כשחקני השוואה (אפשר לכייל אותם בכל זאת).</div>
            }
          </div>
        } @else if (!cal()!.finished) {
          @if (cal()!.current; as c) {
            <div class="card qcard">
              <div class="bar big"><i [style.width.%]="pct()"></i></div>
              <div class="row" style="justify-content:space-between">
                <b>שאלה {{ cal()!.questionsDone + 1 }} מתוך עד {{ cal()!.questionsEstimate }}</b>
                <span class="chip">{{ pct().toFixed(0) }}%</span>
                <span class="muted small">כיול של {{ cal()!.target.name }}</span>
              </div>
              <div class="steps">
                @for (t of cal()!.tracks; track t.attr) {
                  <span class="st" [class.cur]="t.attr === c.attr" [class.ok]="t.result !== null"
                    [title]="info(t.attr).label">
                    {{ info(t.attr).icon }} @if (t.result !== null) { ✓ } @else if (t.attr === c.attr) { {{ c.step }}/{{ c.maxSteps }} }
                  </span>
                }
              </div>
              <h2>{{ info(c.attr).icon }} {{ info(c.attr).label }}</h2>
              <p style="font-size:1.4rem">
                <b>{{ cal()!.target.name }}</b> ב{{ info(c.attr).label }} –<br>
                יותר טוב או פחות טוב מ-<b>{{ c.opponent.name }}</b>?
              </p>
              <p class="muted small">{{ info(c.attr).hint }}</p>
              <app-compare-buttons [a]="cal()!.target.name" [b]="c.opponent.name" (pick)="ans($event)" />
              <div class="row" style="justify-content:center;margin-top:10px">
                <button class="ghost" (click)="skip()">⏭️ דלג על הפרמטר</button>
                <button class="small" (click)="pause()">⏸️ שמור והמשך אחר כך</button>
                <button class="ghost danger" (click)="cancel()">ביטול</button>
              </div>
              <div class="small muted" style="margin-top:8px">💾 מתעדכן בקובץ אוטומטית אחרי כל תשובה</div>
            </div>
          }
        } @else {
          <div class="card">
            <div class="bar big"><i style="width:100%"></i></div>
            <h2>✅ הכיול של {{ cal()!.target.name }} הושלם</h2>
            <div class="grid c2">
              @for (a of attrs; track a.key) {
                <div class="row">
                  <span class="grow">{{ a.icon }} {{ a.label }}</span>
                  <span class="muted">{{ cal()!.target.ratings[a.key].toFixed(1) }}</span>
                  <span>→</span>
                  <b [style.color]="diffColor(a.key)">{{ newVal(a.key).toFixed(1) }}</b>
                </div>
              }
            </div>
            <div class="row" style="margin-top:12px">
              <b>דירוג כללי: {{ overallNow().toFixed(1) }} → {{ overallNew().toFixed(1) }}</b>
              <span class="grow"></span>
              <button class="ghost" (click)="cancel()">בטל</button>
              <button class="primary" (click)="apply()">💾 שמור דירוגים</button>
            </div>
          </div>
        }
      }
    </div>
  `,
  styles: `
    .qcard { text-align: center; border-color: var(--accent); }
    .resume { border-color: var(--warn); }
    .dim { opacity: .6; }
    .dotp { margin-inline-start: 4px; }
    .pill { border-radius: 999px; padding: 8px 16px; }
    .bar { height: 6px; background: var(--bg2); border-radius: 3px; margin-bottom: 10px; overflow: hidden; }
    .bar.big { height: 14px; border-radius: 7px; }
    .bar i { display: block; height: 100%; background: var(--accent); transition: .3s; }
    .steps { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 6px 0 10px; }
    .st { font-size: .8rem; padding: 2px 9px; border-radius: 999px; background: var(--bg2); border: 1px solid var(--line); color: var(--muted); }
    .st.cur { border-color: var(--accent); color: var(--text); font-weight: 700; }
    .st.ok { color: var(--good); }
  `,
})
export class CalibratePage {
  readonly store = inject(StoreService);
  readonly attrs = ATTRS;
  readonly mode = signal<'full' | 'single'>('full');
  readonly cal = signal<Calibration | null>(null);

  info(k: AttrKey) {
    return ATTR_MAP[k];
  }
  nameOf(id: string): string {
    return this.store.getPlayer(id)?.name ?? '?';
  }
  doneParams(d: { tracks: { result: number | null }[] }): number {
    return d.tracks.filter((t) => t.result !== null).length;
  }

  /** אחוז התקדמות לפי שאלות שנענו מתוך ההערכה */
  pct(): number {
    const c = this.cal();
    if (!c) return 0;
    return Math.min(100, (c.questionsDone / Math.max(1, c.questionsEstimate)) * 100);
  }

  private persist(): void {
    const c = this.cal();
    if (c) this.store.setDraft('single', c.toDraft());
  }

  start(p: Player): void {
    if (this.store.drafts().single && !confirm('קיימת טיוטה שנעצרה באמצע. להחליף אותה בכיול חדש?')) return;
    this.cal.set(new Calibration(p, this.comparators(p.id)));
    this.persist();
  }

  isInactive(id: string): boolean {
    return !!this.store.activity().get(id)?.inactive;
  }
  inactiveText(id: string): string {
    return inactiveLabel(this.store.activity().get(id));
  }
  inactiveCount(): number {
    return this.store.players().filter((p) => this.isInactive(p.id)).length;
  }

  /** שחקני ההשוואה: רק מי שמגיע בפועל (אלא אם נשארו מעט מדי) */
  private comparators(targetId: string): Player[] {
    const others = this.store.players().filter((x) => x.id !== targetId);
    const active = others.filter((x) => !this.isInactive(x.id));
    return active.length >= 4 ? active : others;
  }

  resume(): void {
    const d = this.store.drafts().single;
    const target = d && this.store.getPlayer(d.targetId);
    if (!d || !target) {
      alert('השחקן של הטיוטה נמחק.');
      this.store.setDraft('single', null);
      return;
    }
    const others = this.comparators(target.id);
    this.cal.set(new Calibration(target, others, undefined, d));
  }

  discard(): void {
    if (confirm('למחוק את הטיוטה?')) this.store.setDraft('single', null);
  }

  // האובייקט משתנה במקום; זיהוי השינויים הרגיל בודק מחדש את התבנית אחרי כל אירוע
  ans(p: Pick): void {
    this.cal()?.answer(p.ans === 'a' ? 'better' : p.ans === 'b' ? 'worse' : 'equal', p.strength === 'huge');
    this.persist();
  }
  skip(): void {
    this.cal()?.skip();
    this.persist();
  }
  pause(): void {
    this.persist();
    this.cal.set(null);
  }
  cancel(): void {
    if (!confirm('לבטל את הכיול? התשובות עד כה יאבדו.')) return;
    this.cal.set(null);
    this.store.setDraft('single', null);
  }

  newVal(k: AttrKey): number {
    return this.cal()?.results()[k] ?? this.cal()!.target.ratings[k];
  }
  diffColor(k: AttrKey): string {
    const d = this.newVal(k) - this.cal()!.target.ratings[k];
    return d > 0.05 ? 'var(--good)' : d < -0.05 ? 'var(--bad)' : 'inherit';
  }
  overallNow(): number {
    return overall(this.cal()!.target.ratings);
  }
  overallNew(): number {
    const t = this.cal()!.target;
    return overall({ ...t.ratings, ...this.cal()!.results() } as any);
  }

  apply(): void {
    const c = this.cal();
    if (!c) return;
    const t = c.target;
    const res = c.results();
    const samples = { ...t.samples };
    for (const k of Object.keys(res) as AttrKey[]) samples[k] = (samples[k] ?? 0) + 2;
    this.store.updatePlayer(t.id, { ratings: { ...t.ratings, ...res } as any, samples });
    this.store.setDraft('single', null);
    this.cal.set(null);
  }
}
