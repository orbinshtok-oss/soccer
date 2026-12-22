export type AttrKey =
  | 'power'
  | 'finishing'
  | 'dribbling'
  | 'passing'
  | 'defense'
  | 'goalkeeping'
  | 'speed'
  | 'stamina'
  | 'gameIq';

export interface AttrDef {
  key: AttrKey;
  label: string;
  icon: string;
  /** משקל בדירוג הכללי */
  weight: number;
  question: string;
  hint: string;
}

/**
 * פרמטרים לכדורגל שכונתי בלי עמדות קבועות - כולם עושים הכל,
 * אבל תמיד יש מי שיותר חד מול השער, יותר דריבליסט, שוער טוב יותר וכו'.
 */
export const ATTRS: AttrDef[] = [
  { key: 'power', label: 'עוצמת בעיטה', icon: '🚀', weight: 0.8, question: 'מי בועט חזק יותר (גם מרחוק)?', hint: 'עוצמה ובעיטות מרחוק, בלי קשר לדיוק' },
  { key: 'finishing', label: 'סיום מול השער', icon: '🎯', weight: 1.2, question: 'מי יותר טוב בסיום מול השער?', hint: 'קור רוח, דיוק, מקום ריק - מי לא מפספס' },
  { key: 'dribbling', label: 'דריבל ושליטה', icon: '🪄', weight: 1.1, question: 'מי יותר דריבליסט / שולט בכדור?', hint: 'לעבור שחקן, להחזיק כדור תחת לחץ' },
  { key: 'passing', label: 'מסירות ויצירתיות', icon: '🧠', weight: 1.0, question: 'מי יותר טוב במסירות ובבניית מהלכים?', hint: 'מסירה מדויקת, מסירת מפתח, חלוקת כדור' },
  { key: 'defense', label: 'הגנה וחטיפות', icon: '🛡️', weight: 1.1, question: 'מי יותר חזק בהגנה ובחטיפת כדורים?', hint: 'חטיפות, מיקום, סגירת שחקן' },
  { key: 'goalkeeping', label: 'שוערות', icon: '🧤', weight: 0.7, question: 'מי שוער טוב יותר?', hint: 'רפלקסים, יציאות, חלוקת כדור מהשער' },
  { key: 'speed', label: 'מהירות', icon: '⚡', weight: 0.9, question: 'מי יותר מהיר?', hint: 'ספרינט, תאוצה, ריצה לרוחב' },
  { key: 'stamina', label: 'כושר ונשימה', icon: '🫁', weight: 0.8, question: 'מי יותר חזק בכושר ובסיבולת?', hint: 'מי עדיין רץ בדקה האחרונה' },
  { key: 'gameIq', label: 'קריאת משחק', icon: '👁️', weight: 1.0, question: 'מי יותר חכם במשחק (מיקום, תזמון, הבנה)?', hint: 'יודע איפה להיות ומתי' },
];

export const ATTR_MAP: Record<AttrKey, AttrDef> = Object.fromEntries(
  ATTRS.map((a) => [a.key, a]),
) as Record<AttrKey, AttrDef>;

export type Ratings = Record<AttrKey, number>;

export interface Player {
  id: string;
  name: string;
  nickname?: string;
  ratings: Ratings;
  /** כמה השוואות/כיולים הפרמטר עבר - משמש לביטחון ולבחירת שאלות */
  samples: Partial<Record<AttrKey, number>>;
  notes?: string;
  /** תפקיד קבוע: none = שחקן שדה, usually = לרוב שוער, only = משחק רק שוער */
  gkRole?: GkRole;
  /** צבע קבוצה קבוע: אם השחקן יצא בקבוצה בצבע אחר, הצבעים מוחלפים */
  fixedColor?: 'black' | 'white' | 'blue' | 'red';
}

export type GkRole = 'none' | 'usually' | 'only';

export const GK_ROLES: { key: GkRole; label: string }[] = [
  { key: 'none', label: 'שחקן שדה' },
  { key: 'usually', label: '🧤 לרוב שוער' },
  { key: 'only', label: '🧤 רק שוער' },
];

/** כימיה בין שני שחקנים: -2 (פיצוץ) עד +2 (חברים טובים) */
export interface Chemistry {
  a: string;
  b: string;
  value: number;
}

export interface TeamColor {
  key: 'black' | 'white' | 'blue' | 'red';
  label: string;
  emoji: string;
  css: string;
}

/** סדר השימוש בצבעים: לבן, שחור, כחול, אדום. עם N קבוצות משתמשים ב-N הראשונים */
export const TEAM_COLORS: TeamColor[] = [
  { key: 'white', label: 'לבנים', emoji: '⚪', css: '#f1f3f5' },
  { key: 'black', label: 'שחורים', emoji: '⚫', css: '#1f2328' },
  { key: 'blue', label: 'כחולים', emoji: '🔵', css: '#2f6fed' },
  { key: 'red', label: 'אדומים', emoji: '🔴', css: '#e03131' },
];

/** כוחות שאושרו (שיחקו בפועל): בסיס לכיול, לנוכחות ולמדדי ציוות */
export interface HistoryEntry {
  id: string;
  /** תאריך המשחק (ISO) */
  date: string;
  teams: { color: TeamColor['key']; players: string[] }[];
  /** שחקנים "לבד" */
  extras: string[];
  /** מי עמד בשער בכל קבוצה (אם היה שוער מוגדר), לפי צבע הקבוצה */
  gk?: Partial<Record<TeamColor['key'], string>>;
  /** ממוצע/כוח הקבוצות כפי שהוצגו בזמן האישור, לפי צבע */
  avg?: Partial<Record<TeamColor['key'], number>>;
}

export interface FullDraft {
  playerIds: string[];
  attrs: AttrKey[];
  /** יעד כיסוי: איזה חלק מהזוגות צריך להיות ידוע (ישירות או בהסקה) בכל פרמטר, 0-1 */
  cov: number;
  /** יומן התשובות לפי הסדר: "attr|aId|bId|margin|auto" (margin ריק = דילוג) */
  log: string[];
  /** לתצוגה בכרטיס "המשך כיול" */
  progress: number;
  manual: number;
  auto: number;
  strength: 'slight' | 'clear' | 'huge';
  spread: number;
  savedAt: string;
}

export interface SingleDraft {
  targetId: string;
  tracks: {
    attr: AttrKey;
    otherIds: string[];
    lo: number;
    hi: number;
    steps: number;
    result: number | null;
  }[];
  idx: number;
  savedAt: string;
}

export interface Drafts {
  full?: FullDraft;
  single?: SingleDraft;
}

export interface AppData {
  version: 1;
  players: Player[];
  chemistry: Chemistry[];
  history: HistoryEntry[];
  /** טיוטת רשימת השמות בעמוד הכוחות */
  lineupText?: string;
  /** סימון שוערים לשבוע הנוכחי (מבטל את התפקיד הקבוע): true = שוער, false = שחקן שדה */
  lineupGk?: Record<string, boolean>;
  /** כיולים שנעצרו באמצע וניתן להמשיך */
  drafts?: Drafts;
}

export function emptyRatings(value = 5): Ratings {
  return Object.fromEntries(ATTRS.map((a) => [a.key, value])) as Ratings;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export function clamp(n: number, min = 0, max = 10): number {
  return Math.min(max, Math.max(min, n));
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function overall(r: Ratings): number {
  let sum = 0;
  let w = 0;
  for (const a of ATTRS) {
    sum += (r[a.key] ?? 5) * a.weight;
    w += a.weight;
  }
  return sum / w;
}

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
