import { ATTRS, AttrKey, Player, TEAM_COLORS, TeamColor, pairKey, round1, overall } from './models';
import { CostOpts, Ctx, FIELD_ATTRS, Prof, cost, evalTeam, makeCtx, makeProf, weightedAttrAvg } from './team-model';

export interface LayoutRule {
  sizes: number[];
  solos: number;
  /** קבוצות של 3 משלימות שוער מהמפסידים */
  borrowsGk: boolean;
  text: string;
}

/** טבלת המבנים לפי מספר שחקנים */
export function layoutFor(n: number): LayoutRule | null {
  const table: Record<number, LayoutRule> = {
    8: { sizes: [4, 4], solos: 0, borrowsGk: false, text: '2 קבוצות של 4' },
    9: { sizes: [4, 4], solos: 1, borrowsGk: false, text: '2 קבוצות של 4 + שחקן לבד שמוציא מישהו מהמפסידים' },
    10: { sizes: [4, 4], solos: 2, borrowsGk: false, text: '2 קבוצות של 4 + 2 לבד שמוציאים 2 מהמפסידים' },
    11: { sizes: [4, 4, 3], solos: 0, borrowsGk: true, text: '2 קבוצות של 4 + קבוצה של 3 שמשלימה שוער מהמפסידים' },
    12: { sizes: [4, 4, 4], solos: 0, borrowsGk: false, text: '3 קבוצות של 4' },
    13: { sizes: [4, 4, 4], solos: 1, borrowsGk: false, text: '3 קבוצות של 4 + שחקן לבד שמוציא מישהו מהמפסידים' },
    14: { sizes: [4, 4, 3, 3], solos: 0, borrowsGk: true, text: '2 קבוצות של 4 + 2 קבוצות של 3 שמשלימות שוער' },
    15: { sizes: [4, 4, 4, 3], solos: 0, borrowsGk: true, text: '3 קבוצות של 4 + קבוצה של 3 שמשלימה שוער' },
    16: { sizes: [4, 4, 4, 4], solos: 0, borrowsGk: false, text: '4 קבוצות של 4' },
  };
  if (table[n]) return table[n];
  if (n >= 6 && n < 8) {
    const a = Math.ceil(n / 2);
    return { sizes: [a, n - a], solos: 0, borrowsGk: n - a < 4, text: `2 קבוצות (${a} מול ${n - a})` };
  }
  return null;
}

export interface BuiltTeam {
  color: TeamColor;
  players: Player[];
  /** כוח אפקטיבי של הקבוצה (שוער נספר לפי תפקידו) */
  avg: number;
  attrAvg: Record<AttrKey, number>;
  /** מי עומד בשער (מסומן או הכי מתאים), null אם משלימים מהמפסידים */
  gk: Player | null;
  /** האם השוער סומן ידנית / תפקיד קבוע */
  gkMarked: boolean;
  /** אין שוער קבוע: השוער מתחלף בין כל חברי הקבוצה */
  rotatingGk: boolean;
  borrowsGk: boolean;
}

export interface ChemNote {
  a: Player;
  b: Player;
  value: number;
  sameTeam: boolean;
}

export interface BuildResult {
  teams: BuiltTeam[];
  solos: Player[];
  rule: LayoutRule;
  spread: number;
  forcedNegative: ChemNote[];
  positives: ChemNote[];
  cost: number;
}

export interface BuildOptions {
  chem: Map<string, number>;
  /** הימנעות מאותן חבילות כמו במשחק האחרון */
  variety?: boolean;
  lastTeams?: string[][];
  lastSolos?: string[];
  /** שחקנים שנקבעו כ"לבד" ידנית */
  pinnedSolos?: string[];
  /** מזהי שחקנים שמסומנים כשוערים השבוע */
  gkIds?: Set<string>;
  /** מספר התחלות אקראיות */
  seedTries?: number;
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

interface Candidate {
  teams: Prof[][];
  solos: Prof[];
  c: number;
}

/** חיפוש: סימולציית חישול (annealing) ואז טיפוס עד אופטימום מקומי */
function searchOnce(
  profs: Prof[],
  rule: LayoutRule,
  pinned: Prof[],
  ctx: Ctx,
  poolField: number,
  co: CostOpts,
  iters: number,
): Candidate {
  const rest = shuffle(profs.filter((x) => !pinned.includes(x)));
  const solos = [...pinned, ...rest.splice(0, rule.solos - pinned.length)];
  const teams: Prof[][] = rule.sizes.map((s) => rest.splice(0, s));
  const groups = [...teams, solos];
  const fixed = pinned.length;
  // כל המשבצות הניתנות להחלפה
  const slots: [number, number][] = [];
  groups.forEach((g, gi) => g.forEach((_, i) => { if (!(gi === groups.length - 1 && i < fixed)) slots.push([gi, i]); }));

  const eval_ = () => cost(teams, solos, ctx, poolField, co);
  const sw = (a: [number, number], b: [number, number]) => {
    const t = groups[a[0]][a[1]];
    groups[a[0]][a[1]] = groups[b[0]][b[1]];
    groups[b[0]][b[1]] = t;
  };

  let cur = eval_();
  let best = cur;
  let bestState = snapshot(teams, solos);
  const t0 = 2.0;
  const t1 = 0.02;
  for (let it = 0; it < iters; it++) {
    const T = t0 * Math.pow(t1 / t0, it / iters);
    const a = slots[Math.floor(Math.random() * slots.length)];
    const b = slots[Math.floor(Math.random() * slots.length)];
    if (a[0] === b[0]) continue;
    sw(a, b);
    const c = eval_();
    if (c <= cur || Math.random() < Math.exp((cur - c) / T)) {
      cur = c;
      if (c < best - 1e-9) {
        best = c;
        bestState = snapshot(teams, solos);
      }
    } else sw(a, b);
  }
  // טיפוס על הפתרון הטוב ביותר שנמצא
  restore(bestState, teams, solos);
  cur = best;
  let improved = true;
  let guard = 0;
  while (improved && guard++ < 60) {
    improved = false;
    for (let x = 0; x < slots.length; x++) {
      for (let y = x + 1; y < slots.length; y++) {
        const a = slots[x];
        const b = slots[y];
        if (a[0] === b[0]) continue;
        sw(a, b);
        const c = eval_();
        if (c + 1e-9 < cur) {
          cur = c;
          improved = true;
        } else sw(a, b);
      }
    }
  }
  return { teams: teams.map((t) => [...t]), solos: [...solos], c: cur };
}

function snapshot(teams: Prof[][], solos: Prof[]): Prof[][] {
  return [...teams.map((t) => [...t]), [...solos]];
}
function restore(state: Prof[][], teams: Prof[][], solos: Prof[]): void {
  teams.forEach((t, i) => state[i].forEach((x, j) => (t[j] = x)));
  state[state.length - 1].forEach((x, j) => (solos[j] = x));
}

export function buildTeams(players: Player[], opts: BuildOptions): BuildResult | null {
  const rule = layoutFor(players.length);
  if (!rule) return null;

  const gkIds = opts.gkIds ?? new Set<string>();
  const profs = players.map((p) => makeProf(p, gkIds.has(p.id)));
  const slotsN = Math.max(...rule.sizes);
  const ctx = makeCtx(profs, slotsN, rule.borrowsGk);
  const poolField = profs.reduce((s, x) => s + x.field, 0) / profs.length;
  const pinnedIds = (opts.pinnedSolos ?? []).slice(0, rule.solos);
  const pinned = profs.filter((x) => pinnedIds.includes(x.id));
  const co: CostOpts = { chem: opts.chem, variety: opts.variety, lastTeams: opts.lastTeams, lastSolos: opts.lastSolos };

  const tries = opts.seedTries ?? 14;
  const cands: Candidate[] = [];
  for (let r = 0; r < tries; r++) cands.push(searchOnce(profs, rule, pinned, ctx, poolField, co, 2500));
  cands.sort((a, b) => a.c - b.c);
  // בין הפתרונות הכמעט-שווים בוחרים אקראית, כדי ש"ערבב שוב" יתן חלוקה אחרת
  const near = cands.filter((x) => x.c <= cands[0].c + Math.max(0.12, cands[0].c * 0.02));
  const pick = near[Math.floor(Math.random() * near.length)];
  const colors = applyFixedColors(pick.teams.map((t) => t.map((x) => x.p)), shuffle(colorsInPlay(pick.teams.length)));
  return finalize(pick, rule, ctx, opts, colors);
}

/** הצבעים בשימוש לפי מספר הקבוצות: לבן, שחור, כחול, אדום (אדום רק מ-4 קבוצות, כחול מ-3) */
export function colorsInPlay(n: number): TeamColor[] {
  return TEAM_COLORS.slice(0, n);
}

/**
 * צבע קבוע לשחקן (למשל לין = שחורים): אם הוא בקבוצה בצבע אחר, מחליפים בין הצבעים של הקבוצות -
 * הקבוצה שלו מקבלת את הצבע, והקבוצה שהחזיקה בו מקבלת את הצבע שלו. החלוקה עצמה לא משתנה.
 * צבע קבוע שלא בשימוש (למשל אדום ב-3 קבוצות) - מתעלמים ממנו.
 */
export function applyFixedColors(teams: Player[][], initial: TeamColor[]): TeamColor[] {
  const colors = [...initial];
  const locked = new Set<number>();
  for (let i = 0; i < teams.length; i++) {
    const want = teams[i].map((p) => p.fixedColor).find((k) => !!k && colors.some((c) => c.key === k));
    if (!want || locked.has(i)) continue;
    if (colors[i].key !== want) {
      const other = colors.findIndex((c, j) => c.key === want && !locked.has(j));
      if (other < 0) continue;
      [colors[i], colors[other]] = [colors[other], colors[i]];
    }
    locked.add(i);
  }
  return colors;
}

function finalize(c: Candidate, rule: LayoutRule, ctx: Ctx, opts: BuildOptions, colors: TeamColor[]): BuildResult {
  const built: BuiltTeam[] = c.teams.map((profTeam, i) => {
    const ev = evalTeam(profTeam, ctx);
    const keeper = ev.keeperIdx >= 0 ? profTeam[ev.keeperIdx] : null;
    const attrAvg = {} as Record<AttrKey, number>;
    for (const a of ATTRS) attrAvg[a.key] = 0;
    FIELD_ATTRS.forEach((a, k) => (attrAvg[a.key] = round1(ev.vec[k])));
    attrAvg.goalkeeping = round1(ev.gk);
    const players = profTeam
      .map((x) => x.p)
      .sort((a, b) => {
        // השוער ראשון, אחר כך לפי דירוג
        if (keeper && a.id === keeper.id) return -1;
        if (keeper && b.id === keeper.id) return 1;
        return overall(b.ratings) - overall(a.ratings);
      });
    return {
      color: colors[i],
      players,
      avg: round1(weightedAttrAvg(ev.vec)),
      attrAvg,
      gk: keeper?.p ?? null,
      gkMarked: !!keeper?.mark,
      rotatingGk: ev.rotating,
      borrowsGk: ev.borrowed,
    };
  });

  const forcedNegative: ChemNote[] = [];
  const positives: ChemNote[] = [];
  for (const t of built) {
    for (let i = 0; i < t.players.length; i++) {
      for (let j = i + 1; j < t.players.length; j++) {
        const v = opts.chem.get(pairKey(t.players[i].id, t.players[j].id)) ?? 0;
        if (v < 0) forcedNegative.push({ a: t.players[i], b: t.players[j], value: v, sameTeam: true });
        if (v > 0) positives.push({ a: t.players[i], b: t.players[j], value: v, sameTeam: true });
      }
    }
  }

  const avgs = built.map((t) => t.avg);
  return {
    teams: built,
    solos: c.solos.map((x) => x.p),
    rule,
    spread: round1(Math.max(...avgs) - Math.min(...avgs)),
    forcedNegative,
    positives,
    cost: c.c,
  };
}

export function whatsappText(r: BuildResult, title = 'כוחות להיום ⚽'): string {
  const lines: string[] = [`*${title}*`, ''];
  for (const t of r.teams) {
    lines.push(`${t.color.emoji} *${t.color.label}* (ממוצע ${t.avg.toFixed(1)})`);
    t.players.forEach((p) => lines.push(`• ${p.name}${t.gkMarked && t.gk?.id === p.id && p.gkRole === 'none' ? ' 🧤' : ''}`));
    if (t.borrowsGk) lines.push('🧤 משלימים שוער מהמפסידים');
    lines.push('');
  }
  if (r.solos.length) {
    lines.push(`🕴️ *לבד* (נכנסים במקום מהמפסידים):`);
    r.solos.forEach((p) => lines.push(`• ${p.name}`));
  }
  return lines.join('\n').trim();
}

/**
 * החלפה ידנית 1 תמורת 1 בין שני שחקנים (בין קבוצות, או בין קבוצה לשחקן "לבד").
 * הכול מחושב מחדש: ממוצעים, שוער, כימיה. שחקן עם צבע קבוע נשאר בצבעו, והקבוצה שלו מחליפה צבע.
 */
export function swapPlayers(prev: BuildResult, idA: string, idB: string, opts: BuildOptions): BuildResult {
  const teams: Player[][] = prev.teams.map((t) => [...t.players]);
  const solos: Player[] = [...prev.solos];
  const where = (id: string): [Player[], number] | null => {
    for (const g of [...teams, solos]) {
      const i = g.findIndex((p) => p.id === id);
      if (i >= 0) return [g, i];
    }
    return null;
  };
  const A = where(idA);
  const B = where(idB);
  if (!A || !B || A[0] === B[0]) return prev;
  const tmp = A[0][A[1]];
  A[0][A[1]] = B[0][B[1]];
  B[0][B[1]] = tmp;

  const gkIds = opts.gkIds ?? new Set<string>();
  const all = [...teams.flat(), ...solos];
  const profOf = new Map(all.map((p) => [p.id, makeProf(p, gkIds.has(p.id))]));
  const teamsP = teams.map((t) => t.map((p) => profOf.get(p.id)!));
  const solosP = solos.map((p) => profOf.get(p.id)!);
  const ctx = makeCtx([...profOf.values()], Math.max(...prev.rule.sizes), prev.rule.borrowsGk);
  const poolField = [...profOf.values()].reduce((a, x) => a + x.field, 0) / profOf.size;
  const co: CostOpts = { chem: opts.chem, variety: opts.variety, lastTeams: opts.lastTeams, lastSolos: opts.lastSolos };
  const c = cost(teamsP, solosP, ctx, poolField, co);
  const colors = applyFixedColors(teams, prev.teams.map((t) => t.color));
  return finalize({ teams: teamsP, solos: solosP, c }, prev.rule, ctx, opts, colors);
}
