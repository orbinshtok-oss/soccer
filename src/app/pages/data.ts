import { Component, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { StoreService } from '../core/store.service';
import { TEAM_COLORS } from '../core/models';

@Component({
  selector: 'app-data',
  imports: [DatePipe],
  template: `
    <div class="page">
      <h1>💾 נתונים והיסטוריה</h1>

      <div class="card">
        <h2>קובץ נתונים</h2>
        <p class="muted">
          כל הנתונים נשמרים אך ורק בקובץ שמחובר (לא בדפדפן). כל שינוי נכתב אליו אוטומטית.
        </p>
        <div class="alert ok">מחובר לקובץ: <b>{{ store.fileName() }}</b></div>
        @if (store.saveError()) { <div class="alert err">{{ store.saveError() }}</div> }
        <div class="row">
          <button (click)="store.openFile()">📂 עבור לקובץ אחר</button>
          <button (click)="store.createFile()">🆕 צור קובץ חדש</button>
          <button (click)="store.downloadJson()">⬇️ הורד גיבוי</button>
          <label class="btn">⬆️ שחזר מגיבוי<input type="file" accept=".json" hidden (change)="import($event)"></label>
        </div>
        @if (msg()) { <div class="alert" [class.ok]="!msgErr()" [class.err]="msgErr()" style="margin-top:10px">{{ msg() }}</div> }
      </div>

      <div class="card">
        <div class="row"><h2 class="grow">היסטוריית משחקים</h2>
          <button class="small danger" (click)="clear()" [disabled]="!store.history().length">נקה</button></div>
        @for (h of store.history(); track h.id) {
          <div class="h">
            <div class="row"><b class="grow">{{ h.date | date: 'dd/MM/yyyy' }}</b>
              <button class="small ghost danger" (click)="remove(h.id)">מחק</button></div>
            @for (t of h.teams; track t.color) {
              <div class="small">{{ emoji(t.color) }} {{ names(t.players) }}@if (h.avg?.[t.color]; as a) { <span class="muted"> · {{ a }}</span> }</div>
            }
            @if (h.extras.length) { <div class="small muted">🕴️ {{ names(h.extras) }}</div> }
          </div>
        } @empty { <p class="muted">אין היסטוריה עדיין. אשרו כוחות מעמוד "כוחות" ("✅ אשר כוחות").</p> }
      </div>
    </div>
  `,
  styles: `
    .h { padding: 8px 0; border-bottom: 1px dashed var(--line); }
    .btn { display: inline-block; }
  `,
})
export class DataPage {
  readonly store = inject(StoreService);
  readonly msg = signal('');
  readonly msgErr = signal(false);

  emoji(c: string): string {
    return TEAM_COLORS.find((t) => t.key === c)?.emoji ?? '';
  }
  names(ids: string[]): string {
    return ids.map((id) => this.store.getPlayer(id)?.name ?? '?').join(', ');
  }
  clear(): void {
    if (confirm('למחוק את כל ההיסטוריה?')) this.store.clearHistory();
  }
  remove(id: string): void {
    if (confirm('למחוק את המשחק הזה מההיסטוריה?')) this.store.removeHistory(id);
  }

  async import(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.store.importJson(await file.text());
      this.msg.set(`יובאו ${this.store.players().length} שחקנים`);
      this.msgErr.set(false);
    } catch {
      this.msg.set('הקובץ אינו תקין');
      this.msgErr.set(true);
    }
    input.value = '';
  }
}
