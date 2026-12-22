import { HistoryEntry, Player, pairKey } from './models';

/** כמה מהמשחקים האחרונים נחשבים "לאחרונה" */
export const RECENT_GAMES = 8;
/** מתחת למספר המשחקים הזה אין מספיק מידע כדי לסנן אף אחד */
export const MIN_GAMES_FOR_FILTER = 4;

export interface Activity {
  /** בכמה משחקים שנרשמו השחקן השתתף (קבוצה או "לבד") */
  games: number;
  /** תאריך (ISO) של המשחק האחרון שלו, null אם לא הופיע בהיסטוריה */
  lastDate: string | null;
  /** כמה משחקים שנרשמו אחרי המשחק האחרון שלו (0 = היה במשחק האחרון) */
  missedSince: number | null;
  /** לא הופיע ב-RECENT_GAMES המשחקים האחרונים, ויש מספיק היסטוריה כדי לדעת */
  inactive: boolean;
}

export function entryPlayerIds(h: HistoryEntry): string[] {
  return [...h.teams.flatMap((t) => t.players), ...h.extras];
}

/** נוכחות לכל שחקן לפי ההיסטוריה (history ממוין מהחדש לישן) */
export function playerActivity(history: HistoryEntry[], players: Player[]): Map<string, Activity> {
  const enough = history.length >= MIN_GAMES_FOR_FILTER;
  const out = new Map<string, Activity>();
  for (const p of players) {
    let games = 0;
    let lastDate: string | null = null;
    let missedSince: number | null = null;
    history.forEach((h, i) => {
      if (!entryPlayerIds(h).includes(p.id)) return;
      games++;
      if (lastDate === null) {
        lastDate = h.date;
        missedSince = i;
      }
    });
    const seenRecently = missedSince !== null && missedSince < RECENT_GAMES;
    out.set(p.id, { games, lastDate, missedSince, inactive: enough && !seenRecently });
  }
  return out;
}

/** טקסט קצר לתצוגה ליד שחקן לא פעיל */
export function inactiveLabel(a: Activity | undefined): string {
  if (!a?.inactive) return '';
  if (a.lastDate === null) return 'לא הופיע בהיסטוריה';
  const days = Math.floor((Date.now() - new Date(a.lastDate).getTime()) / 86_400_000);
  if (days < 14) return `לא שיחק ${a.missedSince} משחקים אחרונים`;
  return `לא שיחק כבר ${Math.round(days / 7)} שבועות`;
}

/** כמה פעמים כל זוג שיחק באותה קבוצה (בסיס למדדי ציוות וכיול ציוות) */
export function pairsTogether(history: HistoryEntry[]): Map<string, { together: number; last: string }> {
  const out = new Map<string, { together: number; last: string }>();
  for (const h of history) {
    for (const t of h.teams) {
      for (let i = 0; i < t.players.length; i++) {
        for (let j = i + 1; j < t.players.length; j++) {
          const k = pairKey(t.players[i], t.players[j]);
          const cur = out.get(k);
          if (cur) cur.together++;
          else out.set(k, { together: 1, last: h.date });
        }
      }
    }
  }
  return out;
}
