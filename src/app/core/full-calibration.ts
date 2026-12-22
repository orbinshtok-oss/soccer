import { ATTRS, AttrKey, FullDraft, Player, clamp, round1 } from './models';
import { Answer, Strength } from './rating';

/** פער (בנקודות) שכל תשובה מייצגת */
const MARGIN: Record<Strength, number> = { slight: 1, clear: 2, huge: 3 };
const MAX_MARGIN = 3;

export interface FullQuestion {
  attr: AttrKey;
  a: Player;
  b: Player;
}

interface Logged {
  attr: AttrKey;
  a: Player;
  b: Player;
  /** פער a פחות b; null = דילוג */
  margin: number | null;
}

type Matrix = (number | undefined)[][];

interface AttrState {
  D: Matrix;
  skipped: boolean[][];
  direct: number;
  /** זוגות שידועים (ישירות/בהסקה) */
  known: number;
  /** זוגות שהוסקו בלי לשאול */
  inferred: number;
  pairs: number;
  coverage: number;
}

/**
 * כיול מלא עם הסקה:
 *  - לכל פרמטר נשמרות התשובות הישירות, ומהן מוסקים זוגות נוספים
 *    (אור > יניב ואיתן > אור  =>  איתן > יניב, בלי לשאול).
 *  - השאלה הבאה היא הזוג שהתשובה עליו תסיק הכי הרבה זוגות אחרים (גם במקרה הגרוע).
 *  - כשמגיעים ליעד הכיסוי (מהיר/מאוזן/מלא) עוברים לפרמטר הבא.
 *  - הדירוג הסופי: ריבועים פחותים על כל הפערים הידועים, ממורכז לממוצע הקיים.
 */
export class FullCalibration {
  private log: Logged[] = [];
  private state = new Map<AttrKey, AttrState>();
  private cur: FullQuestion | null = null;

  constructor(
    readonly players: Player[],
    readonly attrs: AttrKey[] = ATTRS.map((a) => a.key),
    readonly cov = 1,
  ) {
    this.recompute();
  }

  /** הערכה לפי סימולציה (ההסקה כבר מנוכה); פיזור בפועל תלוי בתשובות */
  static estimate(players: number, attrs: number, cov = 1): number {
    if (players < 2) return 0;
    return Math.ceil(attrs * players * Math.log2(players) * 0.55 * cov);
  }

  // ---------- טיוטה ----------
  static fromDraft(draft: FullDraft, all: Player[]): FullCalibration | null {
    const byId = new Map(all.map((p) => [p.id, p]));
    const players = draft.playerIds.map((id) => byId.get(id)).filter((p): p is Player => !!p);
    if (players.length < 3) return null;
    const cal = new FullCalibration(players, draft.attrs, draft.cov);
    for (const line of draft.log) {
      const [attr, aId, bId, m] = line.split('|');
      const a = byId.get(aId);
      const b = byId.get(bId);
      if (!a || !b) continue; // שחקן נמחק - מדלגים על התשובה
      cal.log.push({ attr: attr as AttrKey, a, b, margin: m === '' ? null : Number(m) });
    }
    cal.recompute();
    return cal;
  }

  toDraft(strength: FullDraft['strength'], spread: number): FullDraft {
    return {
      playerIds: this.players.map((p) => p.id),
      attrs: this.attrs,
      cov: this.cov,
      log: this.log.map((l) => `${l.attr}|${l.a.id}|${l.b.id}|${l.margin ?? ''}`),
      progress: this.progress,
      manual: this.manual,
      auto: this.auto,
      strength,
      spread,
      savedAt: new Date().toISOString(),
    };
  }

  // ---------- מצב ----------
  get current(): FullQuestion | null {
    return this.cur;
  }
  get finished(): boolean {
    return this.cur === null;
  }
  get canUndo(): boolean {
    return this.log.length > 0;
  }
  /** כמה שאלות נענו בפועל (כולל דילוגים) */
  get manual(): number {
    return this.log.length;
  }
  get answered(): number {
    return this.log.filter((l) => l.margin !== null).length;
  }
  /** כמה זוגות הוסקו ולא נשאלו */
  get auto(): number {
    let n = 0;
    for (const s of this.state.values()) n += s.inferred;
    return n;
  }
  /** התקדמות כללית 0..1: ממוצע התקדמות מול יעד הכיסוי בכל פרמטר */
  get progress(): number {
    let sum = 0;
    for (const s of this.state.values()) sum += Math.min(1, s.coverage / this.cov);
    return this.attrs.length ? sum / this.attrs.length : 1;
  }
  /** הערכת מספר השאלות שנותרו */
  get remainingEstimate(): number {
    const total = FullCalibration.estimate(this.players.length, this.attrs.length, this.cov);
    return Math.max(this.finished ? 0 : 1, Math.round(total * (1 - this.progress)));
  }

  progressByAttr(): { attr: AttrKey; pct: number; done: boolean }[] {
    return this.attrs.map((attr) => {
      const s = this.state.get(attr)!;
      const pct = Math.min(1, s.coverage / this.cov);
      return { attr, pct: Math.round(pct * 100), done: pct >= 1 };
    });
  }

  // ---------- פעולות ----------
  answer(ans: Answer, strength: Strength): void {
    const q = this.cur;
    if (!q) return;
    const m = MARGIN[strength];
    this.log.push({ ...q, margin: ans === 'equal' ? 0 : ans === 'a' ? m : -m });
    this.recompute();
  }

  skip(): void {
    const q = this.cur;
    if (!q) return;
    this.log.push({ ...q, margin: null });
    this.recompute();
  }

  undo(): void {
    if (this.log.pop()) this.recompute();
  }

  // ---------- תוצאה ----------
  results(spread = 1.5): Map<string, Partial<Record<AttrKey, number>>> {
    const out = new Map<string, Partial<Record<AttrKey, number>>>();
    const n = this.players.length;
    for (const attr of this.attrs) {
      const { D } = this.state.get(attr)!;
      const involved = this.players.map((_, i) => D[i].some((v, j) => i !== j && v !== undefined));
      const idx = this.players.map((_, i) => i).filter((i) => involved[i]);
      if (!idx.length) continue;

      // ריבועים פחותים: r_i = ממוצע (r_j + D_ij) על הזוגות הידועים (Gauss-Seidel)
      const r = new Array<number>(n).fill(0);
      for (let it = 0; it < 80; it++) {
        for (const i of idx) {
          let s = 0;
          let c = 0;
          for (let j = 0; j < n; j++) {
            const v = D[i][j];
            if (i !== j && v !== undefined) {
              s += r[j] + v;
              c++;
            }
          }
          if (c) r[i] = s / c;
        }
      }
      const mean = idx.reduce((s, i) => s + r[i], 0) / idx.length;
      const oldMean = idx.reduce((s, i) => s + this.players[i].ratings[attr], 0) / idx.length;
      for (const i of idx) {
        const p = this.players[i];
        const v = clamp(round1(oldMean + (r[i] - mean) * spread));
        const cur = out.get(p.id) ?? {};
        cur[attr] = v;
        out.set(p.id, cur);
      }
    }
    return out;
  }

  // ---------- פנימי ----------
  private recompute(): void {
    const n = this.players.length;
    const index = new Map(this.players.map((p, i) => [p.id, i]));
    for (const attr of this.attrs) {
      const D: Matrix = Array.from({ length: n }, () => new Array(n).fill(undefined));
      const skipped = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
      let direct = 0;
      for (const l of this.log) {
        if (l.attr !== attr) continue;
        const i = index.get(l.a.id);
        const j = index.get(l.b.id);
        if (i === undefined || j === undefined) continue;
        if (l.margin === null) {
          skipped[i][j] = skipped[j][i] = true;
        } else {
          if (D[i][j] === undefined) direct++;
          D[i][j] = l.margin;
          D[j][i] = -l.margin;
        }
      }
      closure(D, n);
      const known = countKnown(D, n);
      let skippedOnly = 0;
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) if (skipped[i][j] && D[i][j] === undefined) skippedOnly++;
      const pairs = (n * (n - 1)) / 2;
      this.state.set(attr, {
        D,
        skipped,
        direct,
        known,
        inferred: Math.max(0, known - direct),
        pairs,
        coverage: pairs ? (known + skippedOnly) / pairs : 1,
      });
    }
    this.cur = this.pickNext();
  }

  private pickNext(): FullQuestion | null {
    const n = this.players.length;
    for (const attr of this.attrs) {
      const st = this.state.get(attr)!;
      if (st.coverage >= this.cov - 1e-9) continue;

      let best: { i: number; j: number; score: number } | null = null;
      const base = st.known;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          if (st.D[i][j] !== undefined || st.skipped[i][j]) continue;
          // כמה זוגות יוסקו אם i>j, וכמה אם j>i - מחפשים את הזוג שמשתלם גם במקרה הגרוע
          const up = gain(st.D, n, i, j, 1, base);
          const down = gain(st.D, n, i, j, -1, base);
          const score = Math.min(up, down) + (up + down) * 0.01 + Math.random() * 0.005;
          if (!best || score > best.score) best = { i, j, score };
        }
      }
      if (best) {
        const flip = Math.random() < 0.5;
        const a = this.players[best.i];
        const b = this.players[best.j];
        return { attr, a: flip ? b : a, b: flip ? a : b };
      }
    }
    return null;
  }
}

/** סגור טרנזיטיבי: i≥k≥j (או i≤k≤j) מסיק i,j; הפער הוא הסכום (חסום ב-3) */
function closure(D: Matrix, n: number): void {
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      const x = D[i][k];
      if (i === k || x === undefined) continue;
      for (let j = 0; j < n; j++) {
        if (j === i || j === k || D[i][j] !== undefined) continue;
        const y = D[k][j];
        if (y === undefined) continue;
        if ((x >= 0 && y >= 0) || (x <= 0 && y <= 0)) {
          const v = clamp(x + y, -MAX_MARGIN, MAX_MARGIN);
          D[i][j] = v;
          D[j][i] = -v;
        }
      }
    }
  }
}

function countKnown(D: Matrix, n: number): number {
  let c = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (D[i][j] !== undefined) c++;
  return c;
}

/** כמה זוגות חדשים ייוודעו אם נוסיף תשובה i-j בפער m */
function gain(D: Matrix, n: number, i: number, j: number, m: number, base: number): number {
  const copy = D.map((row) => row.slice());
  copy[i][j] = m;
  copy[j][i] = -m;
  closure(copy, n);
  return countKnown(copy, n) - base;
}
