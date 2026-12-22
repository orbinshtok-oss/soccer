import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DatePipe } from '@angular/common';
import { StoreService } from './core/store.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe],
  template: `
    <header class="top">
      <div class="brand">⚽ <b>כוחות</b> <span class="muted">שכונתי</span></div>
      @if (store.status() === 'ready') {
        <nav>
          @for (l of links; track l.path) {
            <a [routerLink]="l.path" routerLinkActive="on">
              <span class="ic">{{ l.icon }}</span><span class="tx">{{ l.label }}</span>
            </a>
          }
        </nav>
        <div class="save small" [class.err]="store.saveError()">
          💾 {{ store.fileName() }}
          @if (store.saveError()) { · ⚠️ לא נשמר }
          @else if (store.lastSaved(); as d) { <span class="muted">· נשמר {{ d | date: 'HH:mm:ss' }}</span> }
        </div>
      }
    </header>

    @switch (store.status()) {
      @case ('ready') { <router-outlet /> }
      @case ('loading') { <div class="page"><p class="muted">טוען...</p></div> }
      @case ('unsupported') {
        <div class="page">
          <div class="card gate">
            <h1>😕 הדפדפן לא תומך בשמירה לקובץ</h1>
            <p>האפליקציה שומרת את הנתונים בקובץ JSON בדיסק, וזה דורש <b>Chrome</b> או <b>Edge</b>.</p>
          </div>
        </div>
      }
      @case ('needsPermission') {
        <div class="page">
          <div class="card gate">
            <h1>🔐 אישור גישה לקובץ</h1>
            <p>הנתונים שלך נמצאים בקובץ <b>{{ store.fileName() }}</b>. הדפדפן דורש אישור בכל פתיחה מחדש.</p>
            <div class="row" style="justify-content:center">
              <button class="primary big" (click)="store.grantPermission()">✅ אשר וטען</button>
              <button (click)="store.openFile()">📂 בחר קובץ אחר</button>
            </div>
          </div>
        </div>
      }
      @default {
        <div class="page">
          <div class="card gate">
            <h1>📁 איפה לשמור את הנתונים?</h1>
            <p>כל השחקנים, הדירוגים והכימיה נשמרים בקובץ אחד (<code>soccer-data.json</code>) ולא בדפדפן.
              מומלץ לשמור אותו בתיקיית הפרויקט.</p>
            @if (store.saveError()) { <div class="alert err">{{ store.saveError() }}</div> }
            <div class="row" style="justify-content:center">
              <button class="primary big" (click)="store.createFile()">🆕 צור קובץ חדש</button>
              <button class="big" (click)="store.openFile()">📂 פתח קובץ קיים</button>
            </div>
          </div>
        </div>
      }
    }
  `,
  styles: `
    .top {
      position: sticky; top: 0; z-index: 10;
      display: flex; align-items: center; gap: 14px; padding: 10px 16px;
      background: rgba(255, 255, 255, .92); backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--line);
    }
    .brand { font-size: 1.15rem; white-space: nowrap; }
    nav { display: flex; gap: 4px; flex: 1; overflow-x: auto; }
    nav a {
      display: flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 10px;
      color: var(--muted); text-decoration: none; white-space: nowrap; transition: .15s;
    }
    nav a:hover { color: var(--text); background: var(--card); }
    nav a.on { color: #fff; background: var(--accent); font-weight: 700; }
    .save { white-space: nowrap; }
    .save.err { color: var(--bad); }
    .gate { text-align: center; max-width: 560px; margin: 40px auto; }
    code { background: var(--bg2); padding: 1px 6px; border-radius: 6px; }
    @media (max-width: 760px) {
      .top { flex-wrap: wrap; gap: 6px; padding: 8px; }
      .brand { flex: 1; }
      nav { order: 3; flex-basis: 100%; }
      nav a .tx { font-size: .85rem; }
    }
  `,
})
export class App {
  readonly store = inject(StoreService);
  readonly links = [
    { path: '/lineup', icon: '🎽', label: 'כוחות' },
    { path: '/players', icon: '👥', label: 'שחקנים' },
    { path: '/rankings', icon: '📊', label: 'דירוגים' },
    { path: '/calibrate', icon: '🎚️', label: 'כיול' },
    { path: '/chemistry', icon: '🧪', label: 'כימיה' },
    { path: '/data', icon: '💾', label: 'נתונים' },
  ];
}
