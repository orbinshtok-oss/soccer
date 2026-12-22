import { ATTRS, AttrKey, Player, pairKey } from './models';

/**
 * מודל כוח קבוצה עם שוער.
 *
 * שחקן שדה תורם לפי ממוצע הפרמטרים שלו (בלי "שוער").
 * שוער תורם לפי איכות השוערות שלו + "משחק רגליים": דריבל שפותח שטח, בעיטה
 * ארוכה שנכנסת או יוצרת ריבאונד, מסירות/פסים שמשאירים שחקן מול שוער.
 * שחקן שהוא שוער בלבד שלא עומד בשער - כמעט לא תורם בשדה.
 */

export const KEEPER_WEIGHT = 0.9; // משקל משבצת השוער ביחס לשחקן שדה
/** פער איכות בין שוערים משפיע פחות מפער בין שחקני שדה: מכווצים לממוצע */
export const KEEPER_SHRINK = 0.4;
/** בקבוצה בלי שוער קבוע: כמה "מסתירים את החלש בשער" לעומת סיבוב שווה */
export const HIDE_WEAK = 0.5;
const KEEPER_ATTR_SLOT = 0.6; // כמה "משבצת" תופס השוער בממוצעי הפרמטרים

/** כמה מהפרמטר של השוער "נספר" בהתקפה/משחק רגליים */
const KEEPER_SHARE: Record<AttrKey, number> = {
  power: 0.75,
  finishing: 0.45,
  dribbling: 0.7,
  passing: 0.9,
  defense: 0.4,
  goalkeeping: 1,
  speed: 0.4,
  stamina: 0.5,
  gameIq: 0.8,
};

/** שוער קבוע לא יוצא מהשער: דריבל/ריצה/סיבולת פחות רלוונטיים, בעיטה ומסירה ארוכה נשארות */
const PERM_KEEPER_SHARE: Record<AttrKey, number> = {
  power: 0.8,
  finishing: 0.3,
  dribbling: 0.4,
  passing: 0.9,
  defense: 0.3,
  goalkeeping: 1,
  speed: 0.3,
  stamina: 0.3,
  gameIq: 0.8,
};

/** משקלי "משחק רגליים" של שוער */
const DIST_W: Partial<Record<AttrKey, number>> = {
  power: 0.8,
  passing: 1.2,
  dribbling: 1.0,
  gameIq: 0.8,
  finishing: 0.5,
};
const PERM_DIST_W: Partial<Record<AttrKey, number>> = {
  power: 1.1,
  passing: 1.2,
  dribbling: 0.5,
  gameIq: 0.8,
  finishing: 0.3,
};

export const FIELD_ATTRS = ATTRS.filter((a) => a.key !== 'goalkeeping');

export interface Prof {
  p: Player;
  id: string;
  mark: boolean; // מסומן כשוער השבוע
  only: boolean; // שוער קבוע
  field: number; // ערך כשחקן שדה
  keeper: number; // ערך כשוער
  gk: number; // דירוג שוערות
  stamina: number;
  fvec: number[];
  kvec: number[];
}

export function makeProf(p: Player, mark: boolean): Prof {
  const r = p.ratings;
  const perm = p.gkRole === 'only';
  const share = perm ? PERM_KEEPER_SHARE : KEEPER_SHARE;
  const fvec = FIELD_ATTRS.map((a) => r[a.key]);
  const wsum = FIELD_ATTRS.reduce((s, a) => s + a.weight, 0);
  const field = FIELD_ATTRS.reduce((s, a) => s + r[a.key] * a.weight, 0) / wsum;
  let dw = 0;
  let dsum = 0;
  for (const [k, w] of Object.entries(perm ? PERM_DIST_W : DIST_W)) {
    dsum += r[k as AttrKey] * w;
    dw += w;
  }
  const dist = dsum / dw;
  return {
    p,
    id: p.id,
    mark,
    only: perm,
    field,
    keeper: 0.58 * r.goalkeeping + 0.42 * dist,
    gk: r.goalkeeping,
    stamina: r.stamina,
    fvec,
    kvec: FIELD_ATTRS.map((a) => r[a.key] * share[a.key]),
  };
}

export interface Ctx {
  /** גודל הקבוצה המלאה */
  slots: number;
  /** האם קבוצה קטנה משלימה שוער מהמפסידים */
  borrow: boolean;
  pool: { keeper: number; gk: number; kvec: number[] };
  /** ממוצע ערך-שוער בכל הקבוצה */
  kMean: number;
}

/** ערך שוער אחרי כיווץ */
function kv(x: Prof, ctx: Ctx): number {
  return ctx.kMean + KEEPER_SHRINK * (x.keeper - ctx.kMean);
}

export function makeCtx(profs: Prof[], slots: number, borrow: boolean): Ctx {
  const marked = profs.filter((x) => x.mark);
  const src = marked.length ? marked : profs;
  const n = src.length || 1;
  return {
    slots,
    borrow,
    kMean: profs.reduce((s, x) => s + x.keeper, 0) / (profs.length || 1),
    pool: {
      keeper: src.reduce((s, x) => s + x.keeper, 0) / n,
      gk: src.reduce((s, x) => s + x.gk, 0) / n,
      kvec: FIELD_ATTRS.map((_, i) => src.reduce((s, x) => s + x.kvec[i], 0) / n),
    },
  };
}

export interface TeamEval {
  strength: number;
  vec: number[];
  gk: number;
  keeperIdx: number;
  /** שוער מושלם מהמפסידים (קבוצה של 3) */
  borrowed: boolean;
  /** אין שוער קבוע: כולם מתחלפים בשער */
  rotating: boolean;
  marked: number;
  /** סך הפער מסיבולת סבירה אצל חברי קבוצה עם שוער קבוע */
  tired: number;
  /** ערכי שחקני השדה בסדר יורד (בלי השוער הקבוע) */
  ranks: number[];
  /** הכי טוב בכל פרמטר שדה בין שחקני השדה */
  maxv: number[];
  /** סך "הנוסעים" בקבוצה (שחקני שדה חלשים מאוד) */
  load: number;
}

/** ערך שחקן שאינו עומד בשער */
function fieldValue(x: Prof): number {
  return x.mark ? x.field * (x.only ? 0.3 : 0.8) : x.field;
}

/**
 * כוח קבוצה אינו ממוצע: שחקני הצמרת קובעים יותר, ושחקן חלש מאוד מוריד פחות מליניארי.
 * משקלי הדירוג יורדים ליניארית מהחזק לחלש (STAR_SKEW=0 הוא ממוצע רגיל).
 */
export const STAR_SKEW = 0.45;
/** שחקן שדה מתחת לערך זה נחשב "נטל"; אחד לקבוצה נסבל, יותר מזה מעונשים */
export const LIABILITY_BELOW = 3.6;
export const LIABILITY_COST = 3;

/** ממוצע משוקלל-דירוג של ערכי שחקני שדה (החזק ביותר מקבל את המשקל הגבוה) */
export function wavg(vals: number[]): number {
  const n = vals.length;
  if (n === 0) return 0;
  if (n === 1) return vals[0];
  const v = [...vals].sort((a, b) => b - a);
  let s = 0;
  for (let i = 0; i < n; i++) s += v[i] * (1 + STAR_SKEW * (1 - (2 * i) / (n - 1)));
  return s / n;
}

/** סיבולת נמוכה: שחקן שדה מתחת לערך זה "מתעייף"; אחד לקבוצה נסבל, שניים ויותר - קבוצה עייפה */
export const LOW_STAMINA = 3.5;
export const LOW_STAMINA_COST = 3.5;
/** כפל משקל לפער סיבולת בין קבוצות (עייפות מורגשת יותר מפער רגיל בפרמטר) */
export const STAMINA_STD_BOOST = 2.2;

/**
 * "נוסעים": שחקן שדה חלש מאוד לא באמת משחק. עד DEPTH_LO הוא נוסע מלא, מ-DEPTH_HI הוא שחקן מלא.
 * קבוצה צריכה מספיק שחקנים שבאמת משחקים: כוכב אחד לא מחפה על שני נוסעים.
 */
export const DEPTH_LO = 2.5;
export const DEPTH_HI = 4.5;
export const LOAD_STD_W = 6;
/** עונש על עומס נוסעים מעל נוסע אחד בקבוצה */
export const LOAD_OVER_W = 4;
/** כוכב "בודד" (אין לידו שני חזק) לא צריך לשאת נוסעים: קנס על העומס בקבוצה שלו */
export const STAR_LINE = 6;
export const ISOLATED_STAR_W = 5;

/** כמה השחקן "נוסע" (0 = שחקן מלא, 1 = נוסע מלא) */
export function passenger(field: number): number {
  return 1 - Math.min(1, Math.max(0, (field - DEPTH_LO) / (DEPTH_HI - DEPTH_LO)));
}

export const TIRED_STRENGTH = 0.08;
export const TIRED_COST = 1.2;

export function evalTeam(team: Prof[], ctx: Ctx): TeamEval {
  const n = team.length;
  let kIdx = -1;
  let best = -Infinity;
  let marked = 0;
  for (let i = 0; i < n; i++) {
    if (!team[i].mark) continue;
    marked++;
    if (team[i].keeper > best) {
      best = team[i].keeper;
      kIdx = i;
    }
  }
  let borrowed = false;
  let rotating = false;
  if (kIdx < 0) {
    if (n < ctx.slots && ctx.borrow) borrowed = true;
    else rotating = true; // אין שוער קבוע/מסומן: השוער מתחלף בין כולם
  }

  const F = FIELD_ATTRS.length;
  const vec = new Array(F).fill(0);
  const maxv = new Array(F).fill(0);
  const ranks: number[] = [];
  let sum = 0;
  let ks = 0;
  let gk = 0;
  let tired = 0;
  let denomN = 0;
  let load = 0;

  if (rotating) {
    // בכל רגע אחד מ-n בשער: תרומת שדה (n-1)/n, תרומת שוער 1/n, בממוצע על כולם
    // בפועל נוטים להעמיד בשער את החלש בשדה - משלבים את שני המצבים
    let hide = 0;
    let hideMargin = -Infinity;
    for (let i = 0; i < n; i++) {
      const m = kv(team[i], ctx) - team[i].field;
      if (m > hideMargin) {
        hideMargin = m;
        hide = i;
      }
    }
    const others = team.filter((_, i) => i !== hide).map((x) => x.field);
    const hideStrength = (n - 1) * wavg(others) + KEEPER_WEIGHT * kv(team[hide], ctx);
    sum = (n - 1) * wavg(team.map((x) => x.field));
    for (const x of team) {
      ks += kv(x, ctx) / n;
      gk += x.gk / n;
      ranks.push(x.field);
      for (let a = 0; a < F; a++) {
        vec[a] += (x.fvec[a] * (n - 1)) / n + x.kvec[a] / n;
        if (x.fvec[a] > maxv[a]) maxv[a] = x.fvec[a];
      }
    }
    denomN = n - 1;
    const loads = team.map((x) => passenger(x.field));
    const loadAll = loads.reduce((a, b) => a + b, 0);
    load = (1 - HIDE_WEAK) * ((loadAll * (n - 1)) / n) + HIDE_WEAK * (loadAll - Math.max(...loads));
    // ערבוב: (1-h) סיבוב שווה + h הסתרת החלש
    const rotStrength = sum + KEEPER_WEIGHT * ks;
    const mixed = (1 - HIDE_WEAK) * rotStrength + HIDE_WEAK * hideStrength;
    sum = mixed;
    ks = 0;
  } else {
    const permKeeper = kIdx >= 0 && team[kIdx].only;
    const vals: number[] = [];
    for (let i = 0; i < n; i++) {
      if (i === kIdx) continue;
      const x = team[i];
      let v = fieldValue(x);
      denomN++;
      load += passenger(x.field);
      // עם שוער קבוע אף אחד לא "נח בשער": שחקן עם סיבולת נמוכה סובל
      if (permKeeper) {
        const d = Math.max(0, 5.5 - x.stamina);
        tired += d;
        v -= TIRED_STRENGTH * d;
      }
      vals.push(v);
      ranks.push(fieldValue(x));
      const k = x.mark && x.only ? 0.3 : 1;
      for (let a = 0; a < F; a++) {
        vec[a] += x.fvec[a] * k;
        if (x.fvec[a] > maxv[a]) maxv[a] = x.fvec[a];
      }
    }
    sum = vals.length * wavg(vals);
    if (kIdx >= 0) {
      ks = kv(team[kIdx], ctx);
      gk = team[kIdx].gk;
      for (let a = 0; a < F; a++) vec[a] += team[kIdx].kvec[a];
    } else if (borrowed) {
      ks = ctx.kMean + KEEPER_SHRINK * (ctx.pool.keeper - ctx.kMean);
      gk = ctx.pool.gk;
      for (let a = 0; a < F; a++) vec[a] += ctx.pool.kvec[a];
    }
  }
  const denom = denomN + KEEPER_ATTR_SLOT;
  for (let a = 0; a < F; a++) vec[a] /= denom;
  ranks.sort((x, y) => y - x);
  return {
    strength: (sum + KEEPER_WEIGHT * ks) / (ctx.slots - 1 + KEEPER_WEIGHT),
    vec,
    gk,
    keeperIdx: kIdx,
    borrowed,
    rotating,
    marked,
    tired,
    ranks,
    maxv,
    load,
  };
}

/** ממוצע הקבוצה לתצוגה: ממוצע משוקלל של פרמטרי השדה (משקל לכל פרמטר); השוער כבר נספר בחלקיות בתוך הווקטור */
export function weightedAttrAvg(vec: number[]): number {
  let s = 0;
  let w = 0;
  FIELD_ATTRS.forEach((a, i) => {
    s += vec[i] * a.weight;
    w += a.weight;
  });
  return s / w;
}

export function std(xs: number[]): number {
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / xs.length);
}

export interface CostOpts {
  chem: Map<string, number>;
  variety?: boolean;
  lastTeams?: string[][];
  lastSolos?: string[];
}

export function cost(teams: Prof[][], solos: Prof[], ctx: Ctx, poolField: number, o: CostOpts): number {
  const evs = teams.map((t) => evalTeam(t, ctx));
  const strengths = evs.map((e) => e.strength);
  let c = std(strengths) * 16 + (Math.max(...strengths) - Math.min(...strengths)) * 6;

  FIELD_ATTRS.forEach((a, i) => {
    c += std(evs.map((e) => e.vec[i])) * a.weight * 1.8 * (a.key === 'stamina' ? STAMINA_STD_BOOST : 1);
  });
  // קבוצה עייפה: שני שחקני שדה או יותר עם סיבולת נמוכה (שוער קבוע לא נספר, הוא לא רץ)
  for (const t of teams) {
    const low = t.filter((x) => !(x.mark && x.only) && x.stamina < LOW_STAMINA).length;
    if (low > 1) c += (low - 1) * LOW_STAMINA_COST;
  }
  c += std(evs.map((e) => e.gk)) * 1.2;

  // פיזור כוכבים: הטוב ביותר בכל קבוצה, השני, השלישי... צריכים להיות דומים בין הקבוצות
  const RANK_W = [4.5, 3, 1.4, 0.5];
  for (let r = 0; r < RANK_W.length; r++) {
    const vals = evs.filter((e) => e.ranks.length > r).map((e) => e.ranks[r]);
    if (vals.length >= 2) c += std(vals) * RANK_W[r];
  }
  // עומק: כל קבוצה צריכה מספיק שחקנים שבאמת משחקים; כוכב לא מחפה על שני נוסעים
  c += std(evs.map((e) => e.load)) * LOAD_STD_W;
  for (const e of evs) {
    c += Math.max(0, e.load - 1) * LOAD_OVER_W;
    if (e.ranks.length > 1 && e.ranks[0] >= STAR_LINE) {
      const isolation = Math.min(1, Math.max(0, (e.ranks[0] - e.ranks[1] - 1) / 2));
      c += e.load * isolation * ISOLATED_STAR_W;
    }
  }
  // נטל: שחקן חלש מאוד אחד בקבוצה נסבל, שני חלשים - לא
  for (const e of evs) {
    const weak = e.ranks.filter((v) => v < LIABILITY_BELOW).length;
    if (weak > 1) c += (weak - 1) * LIABILITY_COST;
  }
  // יוצרי משחק ועוגנים: לכל קבוצה צריך להיות מישהו חזק במסירה/דריבל/קריאת משחק/סיום, וגם מגן ורץ (הגנה/מהירות)
  FIELD_ATTRS.forEach((a, i) => {
    if (['passing', 'dribbling', 'gameIq', 'finishing', 'defense', 'speed'].includes(a.key)) {
      c += std(evs.map((e) => e.maxv[i])) * a.weight * 0.7;
    }
  });

  // שוערים: לא שניים באותה קבוצה, ושוער לכל קבוצה כשיש מספיק
  let totalMarked = solos.filter((x) => x.mark).length;
  for (const t of teams) totalMarked += t.filter((x) => x.mark).length;
  const borrowing = (t: Prof[]) => ctx.borrow && t.length < ctx.slots;
  const nTeams = teams.filter((t) => !borrowing(t)).length;
  teams.forEach((t, i) => {
    const m = evs[i].marked;
    // שני שוערים באותה קבוצה כשאפשר לפזר: עונש כבד
    if (m > 1) {
      for (const x of t.filter((y) => y.mark)) if (x.only) c += 4;
      c += (m - 1) * (totalMarked <= teams.length ? 14 : 8);
    }
    // קבוצה מלאה בלי שוער מסומן, כשיש מספיק שוערים לכולן
    if (m === 0 && !borrowing(t) && totalMarked >= nTeams) c += 7;
    // שוער קבוע + שחקן חלש בסיבולת: רק אם אין ברירה (משקל מתון)
    c += evs[i].tired * TIRED_COST;
  });

  for (const t of teams) {
    for (let i = 0; i < t.length; i++) {
      for (let j = i + 1; j < t.length; j++) {
        const v = o.chem.get(pairKey(t[i].id, t[j].id)) ?? 0;
        if (v < 0) c += v === -2 ? 9 : 3.5;
        else if (v > 0) c -= v === 2 ? 0.9 : 0.4;
      }
    }
  }
  if (o.variety && o.lastTeams) {
    for (const t of teams) {
      for (let i = 0; i < t.length; i++) {
        for (let j = i + 1; j < t.length; j++) {
          if (o.lastTeams.some((l) => l.includes(t[i].id) && l.includes(t[j].id))) c += 0.8;
        }
      }
    }
  }
  // שחקני "לבד" מחליפים מישהו בכל סיבוב: עדיף ברמה בינונית ולא שוערים-בלבד
  for (const s of solos) {
    if (o.lastSolos?.includes(s.id)) c += 2;
    c += Math.abs(s.field - poolField) * 0.4;
    if (s.mark && s.only) c += 0.8;
  }
  return c;
}
