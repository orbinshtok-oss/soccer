import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StoreService } from '../core/store.service';
import { parseNames, splitNames } from '../core/name-parser';
import { BuildOptions, BuildResult, buildTeams, layoutFor, swapPlayers, whatsappText } from '../core/team-builder';
import { ATTRS, HistoryEntry, Player, emptyRatings, overall } from '../core/models';
import { entryPlayerIds } from '../core/attendance';

@Component({
  selector: 'app-lineup',
  imports: [FormsModule],
  template: `
    <div class="page">
      <h1>🎽 הכוחות של השבוע</h1>
      <p class="muted">כתבו שמות (שורה לכל שחקן או מופרדים בפסיק), או לחצו על השחקנים למטה.</p>

      <div class="card">
        <div class="grid c2">
          <div>
            <textarea rows="10" [ngModel]="text()" (ngModelChange)="text.set($event); result.set(null)"
              placeholder="אורי&#10;דני&#10;עידו&#10;..."></textarea>
            <div class="row" style="margin-top:8px">
              <span class="chip" [class.ok]="parsed().matched.length >= 8" [class.warn]="parsed().matched.length < 8">
                {{ parsed().matched.length }} שחקנים
              </span>
              @if (rule(); as r) { <span class="small muted">{{ r.text }}</span> }
              <span class="grow"></span>
              <button class="ghost" (click)="text.set(''); result.set(null)">נקה</button>
            </div>
          </div>
          <div>
            <div class="small muted" style="margin-bottom:6px">לחיצה על שם = מגיע / לא מגיע. 🧤 ליד שחקן שהגיע = שוער השבוע (שוער אינו שחקן שדה מלא, וזה נלקח בחשבון באיזון)</div>
            <div class="chips">
              @for (p of store.players(); track p.id) {
                <span class="pw">
                  <button class="pill" [class.on]="isIn(p.id)" [class.gk]="isIn(p.id) && showGlove(p)" (click)="toggle(p.name)">{{ p.name }}@if (isIn(p.id) && showGlove(p)) { 🧤 }</button>
                  @if (isIn(p.id) && p.gkRole !== 'only') {
                    <button class="gkb" [class.act]="gk(p)" (click)="store.cycleGkThisWeek(p); result.set(null)"
                      [title]="gk(p) ? 'שוער השבוע - לחיצה לביטול' : 'סמן כשוער השבוע'">🧤</button>
                  }
                </span>
              }
            </div>
            <div class="row" style="margin-top:10px">
              <button class="ghost small" (click)="selectAll()">כולם</button>
              <button class="ghost small" (click)="loadLast()" [disabled]="!store.history().length">כמו שבוע שעבר</button>
            </div>
          </div>
        </div>
      </div>

      @for (u of parsed().unknown; track u.raw) {
        <div class="alert err">
          ❌ <b>"{{ u.raw }}"</b> לא נמצא ברשימת השחקנים.
          @if (u.suggestions.length) {
            <span>התכוונת ל:</span>
            @for (s of u.suggestions; track s.id) {
              <button class="small" (click)="replace(u.raw, s.name)">{{ s.name }}</button>
            }
          }
          <button class="small" (click)="quickAdd(u.raw)">➕ הוסף כשחקן חדש</button>
        </div>
      }
      @if (parsed().duplicates.length) {
        <div class="alert warn">⚠️ שם כפול התעלמנו ממנו: {{ parsed().duplicates.join(', ') }}</div>
      }
      @if (count() > 0 && !rule()) {
        <div class="alert warn">⚠️ יש {{ count() }} שחקנים. הכוחות נתמכים מ-8 עד 16 שחקנים.</div>
      }

      @if (rule()) {
        <div class="card">
          <div class="row">
            <label class="row"><input type="checkbox" [(ngModel)]="variety"> גיוון (פחות חזרות מהשבוע שעבר)</label>
            @if (rule()!.solos > 0) {
              <span class="muted small">שחקנים "לבד" (אופציונלי):</span>
              @for (s of pinnedSolos(); track s) { <span class="chip">{{ nameOf(s) }}</span> }
              <button class="small" (click)="pinSolo()" [disabled]="pinnedSolos().length >= rule()!.solos">📌 נעל</button>
              @if (pinnedSolos().length) { <button class="small ghost" (click)="pinnedSolos.set([])">נקה</button> }
            }
            <span class="grow"></span>
            <button class="primary big" [disabled]="parsed().unknown.length > 0" (click)="build()">⚡ חשב כוחות</button>
          </div>
        </div>
      }

      @if (result(); as r) {
        <div class="row" style="margin-bottom:10px">
          <h2 class="grow">התוצאה</h2>
          <span class="chip" [class.ok]="r.spread <= 0.3" [class.warn]="r.spread > 0.3">פער ממוצעים: {{ r.spread }}</span>
          <button (click)="build()">🔀 ערבב שוב</button>
          @if (undoStack().length) { <button (click)="undo()">↩️ בטל החלפה</button> }
          <button class="primary" (click)="copy()">{{ copied() ? '✅ הועתק!' : '📋 העתק לוואטסאפ' }}</button>
        </div>

        <div class="card confirm" [class.done]="isConfirmed()">
          <div class="row">
            <b class="grow">
              @if (isConfirmed()) { ✅ הכוחות אושרו ונרשמו בהיסטוריה }
              @else if (confirmedId()) { ⚠️ הכוחות או התאריך השתנו מאז האישור }
              @else { מוכנים? אשרו את הכוחות כדי שיירשמו }
            </b>
            <label class="row small">תאריך המשחק
              <input type="date" [ngModel]="gameDate()" (ngModelChange)="gameDate.set($event)">
            </label>
            <button class="primary big" [disabled]="isConfirmed() || !gameDate()" (click)="confirmTeams()">
              {{ confirmedId() ? '🔄 עדכן אישור' : '✅ אשר כוחות' }}
            </button>
          </div>
          <div class="small muted">
            משחק מאושר נרשם עם התאריך. ההיסטוריה משמשת לזיהוי מי לא מגיע (כדי לא להכניס אותו לכיול) ולמדדי ציוות בהמשך. אפשר לאשר שוב אחרי שינוי, והרשומה של אותו תאריך תתעדכן.
          </div>
        </div>

        <div class="small muted" style="margin-bottom:8px">
          ✋ להחלפה: גררו שחקן על שחקן אחר (או לחצו על שניים). הממוצעים מתעדכנים אוטומטית. שחקן עם צבע קבוע נשאר בצבעו.
          @if (picked()) { <b> נבחר {{ nameOf(picked()!) }} - לחצו על שחקן להחלפה</b> }
        </div>
        <div class="grid c2">
          @for (t of r.teams; track t.color.key) {
            <div class="team" [style.--c]="t.color.css">
              <div class="th">
                <span class="dot"></span><b>{{ t.color.label }}</b>
                <span class="grow"></span>
                <span class="avg">{{ t.avg.toFixed(1) }}</span>
              </div>
              @for (p of t.players; track p.id) {
                <div class="pl drag" draggable="true" [class.sel]="picked() === p.id" [class.over]="overId() === p.id"
                  (dragstart)="onDragStart($event, p.id)" (dragend)="dragId.set(null); overId.set(null)"
                  (dragover)="onDragOver($event, p.id)" (dragleave)="overId.set(null)" (drop)="onDrop($event, p.id)"
                  (click)="pick(p.id)"><span>{{ p.name }}@if (t.gkMarked && t.gk?.id === p.id && p.gkRole === 'none') { <span title="שוער השבוע"> 🧤</span> }</span><span class="badge">{{ ov(p).toFixed(1) }}</span></div>
              }
              @if (t.borrowsGk) { <div class="small muted pl">🧤 משלימים שוער מהמפסידים</div> }
              <div class="bars">
                @for (a of attrs; track a.key) {
                  <div class="bar" [title]="a.label + ': ' + t.attrAvg[a.key]">
                    <span>{{ a.icon }}</span>
                    <i><b [style.width.%]="t.attrAvg[a.key] * 10"></b></i>
                  </div>
                }
              </div>
            </div>
          }
        </div>

        @if (r.solos.length) {
          <div class="card" style="margin-top:12px">
            <b>🕴️ לבד:</b>
            @for (p of r.solos; track p.id) {
              <span class="chip drag" draggable="true" [class.sel]="picked() === p.id" [class.over]="overId() === p.id"
                (dragstart)="onDragStart($event, p.id)" (dragend)="dragId.set(null); overId.set(null)"
                (dragover)="onDragOver($event, p.id)" (dragleave)="overId.set(null)" (drop)="onDrop($event, p.id)"
                (click)="pick(p.id)">{{ p.name }}</span>
            }
            <div class="small muted">נכנסים במקום שחקנים מהקבוצה המפסידה בכל סיבוב.</div>
          </div>
        }
        @if (r.forcedNegative.length) {
          <div class="alert warn" style="margin-top:12px">
            ⚠️ לא הייתה ברירה - כימיה שלילית באותה קבוצה:
            @for (c of r.forcedNegative; track $index) { <span class="chip err">{{ c.a.name }} + {{ c.b.name }}</span> }
          </div>
        }
        @if (r.positives.length) {
          <div class="alert ok" style="margin-top:12px">
            💚 כימיה חיובית:
            @for (c of r.positives; track $index) { <span class="chip ok">{{ c.a.name }} + {{ c.b.name }}</span> }
          </div>
        }
        <pre class="wa">{{ waText() }}</pre>
      }
    </div>
  `,
  styles: `
    .chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .pill { border-radius: 999px; padding: 6px 13px; }
    .pw { display: inline-flex; align-items: center; gap: 2px; }
    .gkb { padding: 2px 6px; border-radius: 999px; font-size: .8rem; opacity: .4; background: transparent; }
    .gkb.act { opacity: 1; background: #fef3c7; border-color: #f59e0b; }
    .confirm { margin: 10px 0; border-color: var(--warn); }
    .confirm.done { border-color: var(--good); }
    .pill.gk { background: #f59e0b; border-color: #f59e0b; color: #fff; }
    .pill.on { background: var(--accent); color: #fff; border-color: var(--accent); font-weight: 700; }
    .team { background: var(--card); border: 1px solid var(--line); border-top: 5px solid var(--c); border-radius: 14px; padding: 12px; }
    .th { display: flex; align-items: center; gap: 8px; font-size: 1.1rem; margin-bottom: 6px; }
    .dot { width: 16px; height: 16px; border-radius: 50%; background: var(--c); border: 2px solid #0003; }
    .avg { font-size: 1.4rem; font-weight: 800; color: var(--accent); }
    .drag { cursor: grab; user-select: none; }
    .drag.sel { background: #fef3c7; outline: 2px solid #f59e0b; border-radius: 6px; }
    .drag.over { background: #dcfce7; outline: 2px dashed var(--accent); border-radius: 6px; }
    .chip.drag { margin-inline-start: 6px; }
    .pl { display: flex; justify-content: space-between; padding: 5px 2px; border-bottom: 1px dashed var(--line); }
    .bars { display: grid; grid-template-columns: repeat(2, 1fr); gap: 3px 10px; margin-top: 10px; }
    .bar { display: flex; align-items: center; gap: 4px; font-size: .8rem; }
    .bar i { flex: 1; height: 6px; background: var(--bg2); border-radius: 3px; overflow: hidden; }
    .bar b { display: block; height: 100%; background: var(--accent); }
    .wa { background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 12px; white-space: pre-wrap; margin-top: 12px; font-family: inherit; }
  `,
})
export class LineupPage {
  readonly store = inject(StoreService);
  readonly attrs = ATTRS;
  /** הטיוטה נשמרת בקובץ הנתונים (לא בדפדפן) */
  readonly text = Object.assign(
    computed(() => this.store.lineupText()),
    { set: (v: string) => this.store.setLineupText(v) },
  );
  readonly result = signal<BuildResult | null>(null);
  readonly pinnedSolos = signal<string[]>([]);
  readonly copied = signal(false);
  readonly dragId = signal<string | null>(null);
  readonly overId = signal<string | null>(null);
  readonly picked = signal<string | null>(null);
  readonly undoStack = signal<BuildResult[]>([]);
  /** התאריך שבו המשחק נרשם בהיסטוריה (ברירת מחדל: היום) */
  readonly gameDate = signal(dayKey(new Date().toISOString()));
  /** הרשומה שנוצרה באישור של התוצאה הנוכחית, ומה היה מצב הכוחות והתאריך באישור */
  readonly confirmedId = signal<string | null>(null);
  readonly confirmedKey = signal<string | null>(null);
  readonly isConfirmed = computed(() => {
    const r = this.result();
    return !!r && this.confirmedKey() === this.resultKey(r);
  });
  variety = true;

  readonly parsed = computed(() => parseNames(this.text(), this.store.players()));
  readonly count = computed(() => this.parsed().matched.length);
  readonly rule = computed(() => layoutFor(this.count()));
  readonly waText = computed(() => (this.result() ? whatsappText(this.result()!) : ''));

  gk(p: Player): boolean {
    return this.store.isGkThisWeek(p);
  }
  /** כפפה רק לשוער שסומן ידנית השבוע; "לרוב שוער" ושוער קבוע בלי כפפה ליד השם */
  showGlove(p: Player): boolean {
    return p.gkRole === 'none' && this.store.isGkThisWeek(p);
  }
  ov(p: { ratings: any }): number {
    return overall(p.ratings);
  }
  nameOf(id: string): string {
    return this.store.getPlayer(id)?.name ?? '';
  }
  soloNames(r: BuildResult): string {
    return r.solos.map((s) => s.name).join(', ');
  }

  isIn(id: string): boolean {
    return this.parsed().matched.some((p) => p.id === id);
  }

  toggle(name: string): void {
    const names = splitNames(this.text());
    const i = names.findIndex((n) => n === name);
    if (i >= 0) names.splice(i, 1);
    else {
      const p = this.store.players().find((x) => x.name === name);
      if (p && this.isIn(p.id)) return;
      names.push(name);
    }
    this.text.set(names.join('\n'));
    this.result.set(null);
  }

  selectAll(): void {
    this.text.set(this.store.players().map((p) => p.name).join('\n'));
    this.result.set(null);
  }

  loadLast(): void {
    const h = this.store.history()[0];
    if (!h) return;
    const ids = [...h.teams.flatMap((t) => t.players), ...h.extras];
    this.text.set(ids.map((id) => this.nameOf(id)).filter(Boolean).join('\n'));
    this.result.set(null);
  }

  replace(raw: string, name: string): void {
    this.text.set(splitNames(this.text()).map((n) => (n === raw ? name : n)).join('\n'));
    this.result.set(null);
  }

  quickAdd(raw: string): void {
    this.store.addPlayer({ name: raw, ratings: emptyRatings(5) });
  }

  pinSolo(): void {
    const options = this.parsed().matched.filter((p) => !this.pinnedSolos().includes(p.id));
    const answer = prompt('מי נכנס לבד?\n' + options.map((p) => p.name).join(', '));
    const hit = options.find((p) => p.name === answer?.trim());
    if (hit) this.pinnedSolos.update((x) => [...x, hit.id]);
  }

  private buildOpts(): BuildOptions {
    // "המשחק הקודם" לגיוון: לא המשחק של התאריך הנוכחי (אם כבר אושר, לא נתחרה בעצמנו)
    const last = this.store.history().find((h) => dayKey(h.date) !== this.gameDate());
    return {
      chem: this.store.chemMap(),
      variety: this.variety,
      lastTeams: last?.teams.map((t) => t.players),
      lastSolos: last?.extras,
      pinnedSolos: this.pinnedSolos(),
      gkIds: new Set(this.parsed().matched.filter((p) => this.store.isGkThisWeek(p)).map((p) => p.id)),
    };
  }

  // ---------- החלפה ידנית ----------
  onDragStart(e: DragEvent, id: string): void {
    this.dragId.set(id);
    this.picked.set(null);
    e.dataTransfer?.setData('text/plain', id);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  onDragOver(e: DragEvent, id: string): void {
    if (!this.dragId() || this.dragId() === id) return;
    e.preventDefault();
    this.overId.set(id);
  }
  onDrop(e: DragEvent, id: string): void {
    e.preventDefault();
    const from = this.dragId() ?? e.dataTransfer?.getData('text/plain');
    this.dragId.set(null);
    this.overId.set(null);
    if (from) this.swap(from, id);
  }
  /** גיבוי למגע/מקלדת: בחירה של שחקן ואז של השני */
  pick(id: string): void {
    const cur = this.picked();
    if (!cur) return this.picked.set(id);
    this.picked.set(null);
    if (cur !== id) this.swap(cur, id);
  }
  private swap(a: string, b: string): void {
    const r = this.result();
    if (!r) return;
    const next = swapPlayers(r, a, b, this.buildOpts());
    if (next === r) return;
    this.undoStack.update((s) => [...s, r]);
    this.result.set(next);
    this.copied.set(false);
  }
  undo(): void {
    const s = this.undoStack();
    if (!s.length) return;
    this.result.set(s[s.length - 1]);
    this.undoStack.set(s.slice(0, -1));
    this.copied.set(false);
  }

  build(): void {
    if (this.parsed().unknown.length) return;
    const r = buildTeams(this.parsed().matched, this.buildOpts());
    this.undoStack.set([]);
    this.picked.set(null);
    this.result.set(r);
    this.copied.set(false);
  }

  async copy(): Promise<void> {
    await navigator.clipboard.writeText(this.waText());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 2500);
  }

  /** מפתח שמזהה את מצב הכוחות והתאריך (לדעת אם האישור עדיין תקף) */
  private resultKey(r: BuildResult): string {
    return `${this.gameDate()}|` + r.teams.map((t) => `${t.color.key}:${t.players.map((p) => p.id).sort().join(',')}`).join('|') + '|' + r.solos.map((p) => p.id).sort().join(',');
  }

  /** אישור הכוחות: רושם (או מעדכן) משחק בהיסטוריה עם התאריך */
  confirmTeams(): void {
    const r = this.result();
    const day = this.gameDate();
    if (!r || !day) return;
    const [y, m, d] = day.split('-').map(Number);
    const entry: Omit<HistoryEntry, 'id'> = {
      date: new Date(y, m - 1, d, 12).toISOString(),
      teams: r.teams.map((t) => ({ color: t.color.key, players: t.players.map((p) => p.id) })),
      extras: r.solos.map((p) => p.id),
      gk: Object.fromEntries(r.teams.filter((t) => t.gk && t.gkMarked).map((t) => [t.color.key, t.gk!.id])),
      avg: Object.fromEntries(r.teams.map((t) => [t.color.key, t.avg])),
    };
    const ids = new Set(entryPlayerIds(entry as HistoryEntry));
    const same = (h: HistoryEntry) => {
      const e = entryPlayerIds(h);
      return e.length === ids.size && e.every((id) => ids.has(id));
    };
    const hist = this.store.history();
    // אישור קודם של אותה הרכב שחקנים: מעדכנים אותו (שינוי החלפות או תאריך)
    let target = hist.find((h) => h.id === this.confirmedId() && same(h));
    if (!target) {
      const sameDay = hist.find((h) => dayKey(h.date) === day);
      if (sameDay) {
        if (!confirm('כבר רשום משחק בתאריך הזה. להחליף אותו בכוחות האלה?')) return;
        target = sameDay;
      }
    }
    const id = target ? target.id : undefined;
    if (id) this.store.updateHistory(id, entry);
    this.confirmedId.set(id ?? this.store.addHistory(entry));
    this.confirmedKey.set(this.resultKey(r));
  }
}

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
