import { ATTRS, AttrKey, Player, SingleDraft, clamp, round1 } from './models';

export type Answer = 'a' | 'b' | 'equal';
export type Strength = 'slight' | 'clear' | 'huge';

const GAP: Record<Strength, number> = { slight: 0.5, clear: 1.5, huge: 3 };

/**
 * השוואה בין שני שחקנים בפרמטר אחד.
 * מחזיר עדכון לדירוגים: מרחיק את המנצח מהמפסיד עד לפער שמתאים לעוצמת התשובה,
 * או מקרב ביניהם כשתשובה "שווים". קצב הלמידה גדול יותר לשחקן עם מעט דגימות.
 */
export function applyComparison(
  a: Player,
  b: Player,
  attr: AttrKey,
  answer: Answer,
  strength: Strength = 'clear',
): { a: Player; b: Player } {
  const ra = a.ratings[attr];
  const rb = b.ratings[attr];
  const na = a.samples[attr] ?? 0;
  const nb = b.samples[attr] ?? 0;
  // שחקן עם מעט דגימות זז יותר, שחקן "יציב" זז פחות
  const ka = 0.35 + 0.65 / (1 + na * 0.5);
  const kb = 0.35 + 0.65 / (1 + nb * 0.5);
  const wa = ka / (ka + kb);
  const wb = 1 - wa;

  let newA = ra;
  let newB = rb;

  if (answer === 'equal') {
    const diff = ra - rb;
    newA = ra - diff * 0.5 * wa * 2 * 0.6;
    newB = rb + diff * 0.5 * wb * 2 * 0.6;
  } else {
    const winnerIsA = answer === 'a';
    const win = winnerIsA ? ra : rb;
    const lose = winnerIsA ? rb : ra;
    const want = GAP[strength];
    const deficit = want - (win - lose);
    if (deficit > 0) {
      const ww = winnerIsA ? wa : wb;
      const wl = 1 - ww;
      const nWin = win + deficit * ww;
      const nLose = lose - deficit * wl;
      if (winnerIsA) {
        newA = nWin;
        newB = nLose;
      } else {
        newB = nWin;
        newA = nLose;
      }
    }
  }

  return {
    a: bump(a, attr, clamp(round1(newA))),
    b: bump(b, attr, clamp(round1(newB))),
  };
}

function bump(p: Player, attr: AttrKey, value: number): Player {
  return {
    ...p,
    ratings: { ...p.ratings, [attr]: value },
    samples: { ...p.samples, [attr]: (p.samples[attr] ?? 0) + 1 },
  };
}

/**
 * בחירת השאלה הבאה ב"בניית דירוגים": הזוג והפרמטר עם הכי הרבה חוסר ודאות -
 * שחקנים קרובים בדירוג עם מעט דגימות.
 */
export function pickNextPair(
  players: Player[],
  asked: Set<string>,
  attrs: AttrKey[] = ATTRS.map((a) => a.key),
): { a: Player; b: Player; attr: AttrKey } | null {
  let best: { a: Player; b: Player; attr: AttrKey; score: number } | null = null;
  for (const attr of attrs) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i];
        const b = players[j];
        const key = `${attr}|${[a.id, b.id].sort().join('|')}`;
        if (asked.has(key)) continue;
        const closeness = 1 / (1 + Math.abs(a.ratings[attr] - b.ratings[attr]));
        const unknown = 1 / (1 + (a.samples[attr] ?? 0)) + 1 / (1 + (b.samples[attr] ?? 0));
        const score = closeness * 0.6 + unknown + Math.random() * 0.15;
        if (!best || score > best.score) best = { a, b, attr, score };
      }
    }
  }
  return best ? { a: best.a, b: best.b, attr: best.attr } : null;
}

export function pairId(attr: AttrKey, a: string, b: string): string {
  return `${attr}|${[a, b].sort().join('|')}`;
}

// ---------------- כיול שחקן בודד ----------------

export type CalAnswer = 'better' | 'worse' | 'equal';

interface AttrTrack {
  attr: AttrKey;
  others: Player[]; // ממוינים עולה לפי הדירוג בפרמטר
  lo: number;
  hi: number;
  steps: number;
  result: number | null;
}

/**
 * כיול: בוחרים שחקן, ולכל פרמטר מבצעים חיפוש בינארי מול שאר השחקנים
 * ("הוא יותר טוב / פחות טוב מ-X ב-...?") עד שמוצאים את מקומו ביניהם.
 */
export class Calibration {
  readonly tracks: AttrTrack[];
  private idx = 0;

  constructor(
    readonly target: Player,
    others: Player[],
    attrs: AttrKey[] = ATTRS.map((a) => a.key),
    restore?: SingleDraft,
  ) {
    if (restore) {
      const byId = new Map(others.map((p) => [p.id, p]));
      this.tracks = restore.tracks.map((t) => ({
        attr: t.attr,
        others: t.otherIds.map((id) => byId.get(id)).filter((p): p is Player => !!p),
        lo: t.lo,
        hi: t.hi,
        steps: t.steps,
        result: t.result,
      }));
      // אם שחקן נמחק מאז, הטווח עלול לחרוג - מצמצמים בבטחה
      for (const t of this.tracks) {
        t.hi = Math.min(t.hi, t.others.length);
        t.lo = Math.min(t.lo, t.hi);
        this.settle(t);
      }
      this.idx = Math.min(restore.idx, this.tracks.length);
      this.skipDone();
      return;
    }
    this.tracks = attrs.map((attr) => {
      const sorted = [...others].sort(
        (x, y) => x.ratings[attr] - y.ratings[attr] || x.name.localeCompare(y.name),
      );
      return { attr, others: sorted, lo: 0, hi: sorted.length, steps: 0, result: null };
    });
    this.tracks.forEach((t) => this.settle(t));
    this.skipDone();
  }

  toDraft(): SingleDraft {
    return {
      targetId: this.target.id,
      tracks: this.tracks.map((t) => ({
        attr: t.attr,
        otherIds: t.others.map((p) => p.id),
        lo: t.lo,
        hi: t.hi,
        steps: t.steps,
        result: t.result,
      })),
      idx: this.idx,
      savedAt: new Date().toISOString(),
    };
  }

  /** שאלות שנענו עד כה */
  get questionsDone(): number {
    return this.tracks.reduce((s, t) => s + t.steps, 0);
  }

  /** הערכה לסך השאלות: מה שנענה + המקסימום האפשרי בפרמטרים שנותרו */
  get questionsEstimate(): number {
    return this.tracks.reduce((s, t) => s + (t.result !== null ? t.steps : this.maxSteps(t)), 0);
  }

  private maxSteps(t: AttrTrack): number {
    return Math.max(1, Math.ceil(Math.log2(t.others.length + 1)));
  }

  private settle(t: AttrTrack): void {
    if (t.result !== null) return;
    if (t.others.length === 0) {
      t.result = this.target.ratings[t.attr];
      return;
    }
    if (t.lo >= t.hi || t.steps >= this.maxSteps(t)) {
      t.result = this.resolve(t);
    }
  }

  private resolve(t: AttrTrack): number {
    const o = t.others;
    const pos = Math.floor((t.lo + t.hi) / 2);
    const below = pos > 0 ? o[pos - 1].ratings[t.attr] : null;
    const above = pos < o.length ? o[pos].ratings[t.attr] : null;
    let v: number;
    if (below !== null && above !== null) v = (below + above) / 2;
    else if (below !== null) v = below + 0.6;
    else v = (above ?? 5) - 0.6;
    return clamp(round1(v));
  }

  private skipDone(): void {
    while (this.idx < this.tracks.length && this.tracks[this.idx].result !== null) this.idx++;
  }

  get finished(): boolean {
    return this.idx >= this.tracks.length;
  }

  get total(): number {
    return this.tracks.length;
  }

  get progress(): number {
    return this.tracks.filter((t) => t.result !== null).length / this.tracks.length;
  }

  get current(): { attr: AttrKey; opponent: Player; step: number; maxSteps: number } | null {
    if (this.finished) return null;
    const t = this.tracks[this.idx];
    const mid = Math.floor((t.lo + t.hi) / 2);
    return { attr: t.attr, opponent: t.others[mid], step: t.steps + 1, maxSteps: this.maxSteps(t) };
  }

  /**
   * strong = "בהרבה": מדלגים גם על יריבים שקרובים בדירוג ליריב הנוכחי
   * (פחות שאלות, ומקום מדויק יותר).
   */
  answer(ans: CalAnswer, strong = false): void {
    if (this.finished) return;
    const t = this.tracks[this.idx];
    const mid = Math.floor((t.lo + t.hi) / 2);
    const r = t.others[mid].ratings[t.attr];
    t.steps++;
    if (ans === 'equal') {
      t.result = r;
    } else if (ans === 'better') {
      let lo = mid + 1;
      if (strong) while (lo < t.hi && t.others[lo].ratings[t.attr] <= r + 1) lo++;
      t.lo = lo;
    } else {
      let hi = mid;
      if (strong) while (hi > t.lo && t.others[hi - 1].ratings[t.attr] >= r - 1) hi--;
      t.hi = hi;
    }
    this.settle(t);
    this.skipDone();
  }

  /** דילוג על הפרמטר הנוכחי - נשאר כמו שהיה */
  skip(): void {
    if (this.finished) return;
    const t = this.tracks[this.idx];
    t.result = this.target.ratings[t.attr];
    this.skipDone();
  }

  /** התוצאה: דירוגים חדשים לכל הפרמטרים שכוילו */
  results(): Partial<Record<AttrKey, number>> {
    const out: Partial<Record<AttrKey, number>> = {};
    for (const t of this.tracks) if (t.result !== null) out[t.attr] = t.result;
    return out;
  }
}
