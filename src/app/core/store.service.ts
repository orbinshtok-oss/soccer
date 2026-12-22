import { Injectable, computed, effect, signal } from '@angular/core';
import { AppData, Chemistry, Drafts, HistoryEntry, Player, emptyRatings, pairKey, uid } from './models';
import { playerActivity } from './attendance';

export type FileStatus = 'loading' | 'unsupported' | 'needsFile' | 'needsPermission' | 'ready';

const IDB_NAME = 'soccer-file-handle';
const IDB_STORE = 'handles';
const IDB_KEY = 'data-file';

function emptyData(): AppData {
  return { version: 1, players: [], chemistry: [], history: [], lineupText: '' };
}

/** החדש ראשון: history()[0] תמיד המשחק האחרון */
function sortHistory(h: HistoryEntry[]): HistoryEntry[] {
  return [...h].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

async function saveHandle(h: unknown): Promise<void> {
  const db = await idb();
  await new Promise<void>((res, rej) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(h, IDB_KEY);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function loadHandle(): Promise<any | null> {
  try {
    const db = await idb();
    return await new Promise((res, rej) => {
      const req = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => res(req.result ?? null);
      req.onerror = () => rej(req.error);
    });
  } catch {
    return null;
  }
}

/**
 * הנתונים נשמרים אך ורק בקובץ JSON בדיסק (File System Access API).
 * בדפדפן נשמר רק "מצביע" לקובץ, כדי לא לבקש לבחור אותו מחדש בכל פתיחה.
 */
@Injectable({ providedIn: 'root' })
export class StoreService {
  private readonly data = signal<AppData>(emptyData());

  readonly status = signal<FileStatus>('loading');
  readonly fileName = signal<string | null>(null);
  readonly lastSaved = signal<Date | null>(null);
  readonly saveError = signal<string>('');
  readonly fileSupported = typeof window !== 'undefined' && 'showSaveFilePicker' in window;

  readonly players = computed(() => this.data().players);
  readonly chemistry = computed(() => this.data().chemistry);
  readonly history = computed(() => this.data().history);
  /** נוכחות לפי היסטוריית הכוחות שאושרו (למשל לסינון הכיול) */
  readonly activity = computed(() => playerActivity(this.data().history, this.data().players));
  readonly lineupText = computed(() => this.data().lineupText ?? '');
  readonly drafts = computed<Drafts>(() => this.data().drafts ?? {});

  readonly chemMap = computed(() => {
    const m = new Map<string, number>();
    for (const c of this.data().chemistry) m.set(pairKey(c.a, c.b), c.value);
    return m;
  });

  private fileHandle: any = null;
  private dirty = false;
  private timer: any = null;
  private writing: Promise<void> = Promise.resolve();

  constructor() {
    // כתיבה לקובץ בכל שינוי (עם השהיה קצרה), רק כשהקובץ מוכן
    effect(() => {
      const d = this.data();
      if (this.status() !== 'ready') return;
      this.scheduleWrite(d);
    });
    void this.init();
  }

  // ---------- אתחול וחיבור לקובץ ----------
  private async init(): Promise<void> {
    if (!this.fileSupported) {
      this.status.set('unsupported');
      return;
    }
    const handle = await loadHandle();
    if (!handle) {
      this.status.set('needsFile');
      return;
    }
    this.fileHandle = handle;
    this.fileName.set(handle.name);
    const perm = await handle.queryPermission?.({ mode: 'readwrite' });
    if (perm === 'granted') await this.readFromHandle();
    else this.status.set('needsPermission');
  }

  /** נקרא מלחיצת משתמש אחרי שהדפדפן נפתח מחדש */
  async grantPermission(): Promise<void> {
    if (!this.fileHandle) return;
    const perm = await this.fileHandle.requestPermission({ mode: 'readwrite' });
    if (perm === 'granted') await this.readFromHandle();
  }

  async openFile(): Promise<void> {
    const w = window as any;
    let handles: any[];
    try {
      handles = await w.showOpenFilePicker({
        types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
      });
    } catch {
      return;
    }
    await this.useHandle(handles[0]);
  }

  async createFile(): Promise<void> {
    const w = window as any;
    let handle: any;
    try {
      handle = await w.showSaveFilePicker({
        suggestedName: 'soccer-data.json',
        types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
      });
    } catch {
      return;
    }
    await this.useHandle(handle, true);
  }

  private async useHandle(handle: any, fresh = false): Promise<void> {
    this.fileHandle = handle;
    this.fileName.set(handle.name);
    await saveHandle(handle);
    if (fresh) {
      this.data.set(this.data().players.length ? this.data() : emptyData());
      this.status.set('ready');
      await this.flush(this.data());
    } else {
      await this.readFromHandle();
    }
  }

  private async readFromHandle(): Promise<void> {
    try {
      const text = await (await this.fileHandle.getFile()).text();
      this.dirty = false;
      this.data.set(text.trim() ? this.normalize(JSON.parse(text)) : emptyData());
      this.status.set('ready');
      if (!text.trim()) await this.flush(this.data());
    } catch {
      this.saveError.set('לא ניתן לקרוא את הקובץ - ודאו שזה קובץ JSON תקין של האפליקציה');
      this.status.set('needsFile');
    }
  }

  // ---------- כתיבה ----------
  private scheduleWrite(d: AppData): void {
    if (!this.dirty) {
      // השינוי הראשון אחרי הטעינה הוא הטעינה עצמה - לא כותבים
      this.dirty = true;
      return;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(d), 250);
  }

  private flush(d: AppData): Promise<void> {
    this.writing = this.writing.then(async () => {
      if (!this.fileHandle) return;
      try {
        const w = await this.fileHandle.createWritable();
        await w.write(JSON.stringify(d, null, 2));
        await w.close();
        this.lastSaved.set(new Date());
        this.saveError.set('');
      } catch (e: any) {
        this.saveError.set('השמירה לקובץ נכשלה: ' + (e?.message ?? e));
      }
    });
    return this.writing;
  }

  private normalize(d: any): AppData {
    const players: Player[] = (d?.players ?? []).map((p: any) => {
      const ratings = { ...(p.ratings ?? {}) };
      const samples = { ...(p.samples ?? {}) };
      // מיגרציה: "בעיטה וסיום" (shooting) פוצל לעוצמת בעיטה + סיום מול השער
      if ('shooting' in ratings) {
        ratings.power ??= ratings.shooting;
        ratings.finishing ??= ratings.shooting;
        delete ratings.shooting;
      }
      if ('shooting' in samples) {
        samples.power ??= samples.shooting;
        samples.finishing ??= samples.shooting;
        delete samples.shooting;
      }
      return {
        id: p.id ?? uid(),
        name: String(p.name ?? '').trim(),
        nickname: p.nickname,
        notes: p.notes,
        gkRole: p.gkRole === 'only' || p.gkRole === 'usually' ? p.gkRole : 'none',
        fixedColor: ['black', 'white', 'blue', 'red'].includes(p.fixedColor) ? p.fixedColor : undefined,
        ratings: { ...emptyRatings(5), ...ratings },
        samples,
      } as Player;
    });
    // טיוטות שמבוססות על הפרמטר הישן אינן ניתנות לשחזור
    const drafts: Drafts = d?.drafts && typeof d.drafts === 'object' ? { ...d.drafts } : {};
    if (drafts.full && !Array.isArray((drafts.full as any).log)) delete drafts.full;
    if (drafts.full?.attrs?.includes('shooting' as any)) delete drafts.full;
    if (drafts.single?.tracks?.some((t) => (t.attr as string) === 'shooting')) delete drafts.single;
    return {
      version: 1,
      players,
      chemistry: Array.isArray(d?.chemistry) ? d.chemistry : [],
      history: Array.isArray(d?.history) ? sortHistory(d.history) : [],
      lineupText: typeof d?.lineupText === 'string' ? d.lineupText : '',
      lineupGk: d?.lineupGk && typeof d.lineupGk === 'object' ? d.lineupGk : {},
      drafts,
    };
  }

  // ---------- שחקנים ----------
  getPlayer(id: string): Player | undefined {
    return this.data().players.find((p) => p.id === id);
  }

  nameExists(name: string, exceptId?: string): boolean {
    const n = name.trim().toLowerCase();
    return this.data().players.some((p) => p.id !== exceptId && p.name.trim().toLowerCase() === n);
  }

  addPlayer(p: Omit<Player, 'id' | 'samples'> & { samples?: Player['samples'] }): Player {
    const player: Player = { ...p, id: uid(), samples: p.samples ?? {} };
    this.data.update((d) => ({ ...d, players: [...d.players, player] }));
    return player;
  }

  updatePlayer(id: string, patch: Partial<Player>): void {
    this.data.update((d) => ({
      ...d,
      players: d.players.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  }

  updatePlayers(patches: Map<string, Partial<Player>>): void {
    this.data.update((d) => ({
      ...d,
      players: d.players.map((p) => (patches.has(p.id) ? { ...p, ...patches.get(p.id)! } : p)),
    }));
  }

  removePlayer(id: string): void {
    this.data.update((d) => ({
      ...d,
      players: d.players.filter((p) => p.id !== id),
      chemistry: d.chemistry.filter((c) => c.a !== id && c.b !== id),
    }));
  }

  // ---------- כימיה ----------
  getChem(a: string, b: string): number {
    return this.chemMap().get(pairKey(a, b)) ?? 0;
  }

  setChem(a: string, b: string, value: number): void {
    const key = pairKey(a, b);
    this.data.update((d) => {
      const rest = d.chemistry.filter((c) => pairKey(c.a, c.b) !== key);
      const next: Chemistry[] = value === 0 ? rest : [...rest, { a, b, value }];
      return { ...d, chemistry: next };
    });
  }

  // ---------- היסטוריה וטיוטה ----------
  /** מוסיף משחק מאושר (ממוין מהחדש לישן לפי תאריך) ומחזיר את מזהה הרשומה */
  addHistory(entry: Omit<HistoryEntry, 'id'>): string {
    const id = uid();
    this.data.update((d) => ({
      ...d,
      history: sortHistory([{ ...entry, id }, ...d.history]).slice(0, 500),
    }));
    return id;
  }

  /** עדכון רשומה קיימת (למשל אחרי החלפה ידנית או שינוי תאריך) */
  updateHistory(id: string, entry: Omit<HistoryEntry, 'id'>): void {
    this.data.update((d) => ({
      ...d,
      history: sortHistory(d.history.map((h) => (h.id === id ? { ...entry, id } : h))),
    }));
  }

  removeHistory(id: string): void {
    this.data.update((d) => ({ ...d, history: d.history.filter((h) => h.id !== id) }));
  }

  clearHistory(): void {
    this.data.update((d) => ({ ...d, history: [] }));
  }

  readonly lineupGk = computed(() => this.data().lineupGk ?? {});

  /** האם השחקן מסומן כשוער השבוע: סימון שבועי גובר על התפקיד הקבוע */
  isGkThisWeek(p: Player): boolean {
    if (p.gkRole === 'only') return true; // שוער קבוע - תמיד בשער
    const o = this.lineupGk()[p.id];
    return o ?? p.gkRole === 'usually';
  }

  /** מחזור: לפי ברירת מחדל → הפוך מברירת המחדל → חזרה לברירת מחדל */
  cycleGkThisWeek(p: Player): void {
    if (p.gkRole === 'only') return;
    const def = p.gkRole === 'usually';
    const cur = this.isGkThisWeek(p);
    const next = { ...this.lineupGk() };
    if (cur === def) next[p.id] = !def;
    else delete next[p.id];
    this.data.update((d) => ({ ...d, lineupGk: next }));
  }

  setLineupText(text: string): void {
    this.data.update((d) => ({ ...d, lineupText: text }));
  }

  /** שמירה זמנית של כיול באמצע (נכתבת לקובץ) או מחיקתה כשמעבירים null */
  setDraft<K extends keyof Drafts>(kind: K, draft: Drafts[K] | null): void {
    this.data.update((d) => {
      const drafts = { ...(d.drafts ?? {}) };
      if (draft === null) delete drafts[kind];
      else drafts[kind] = draft;
      return { ...d, drafts };
    });
  }

  // ---------- גיבוי ידני ----------
  downloadJson(): void {
    const blob = new Blob([JSON.stringify(this.data(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'soccer-data-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  importJson(text: string): void {
    this.data.set(this.normalize(JSON.parse(text)));
  }
}
