import { Player } from './models';

export interface ParseResult {
  matched: Player[];
  unknown: { raw: string; suggestions: Player[] }[];
  duplicates: string[];
}

function norm(s: string): string {
  return s.replace(/[\u0591-\u05C7]/g, '').replace(/["'׳״]/g, '').trim().toLowerCase();
}

function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

export function splitNames(text: string): string[] {
  return text
    .split(/[\n,;،\u200f\u200e]+/)
    .map((s) => s.replace(/^[\s\-•*\d.)]+/, '').trim())
    .filter(Boolean);
}

/** התאמה מדויקת בלבד (שם או כינוי) - אחרת שגיאה עם הצעות */
export function parseNames(text: string, players: Player[]): ParseResult {
  const matched: Player[] = [];
  const unknown: ParseResult['unknown'] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();

  for (const raw of splitNames(text)) {
    const n = norm(raw);
    const hit = players.find((p) => norm(p.name) === n || (p.nickname && norm(p.nickname) === n));
    if (hit) {
      if (seen.has(hit.id)) duplicates.push(hit.name);
      else {
        seen.add(hit.id);
        matched.push(hit);
      }
    } else {
      const suggestions = players
        .map((p) => ({ p, d: Math.min(lev(norm(p.name), n), p.nickname ? lev(norm(p.nickname), n) : 99) }))
        .filter((x) => x.d <= Math.max(2, Math.floor(n.length / 3)) || norm(x.p.name).startsWith(n))
        .sort((x, y) => x.d - y.d)
        .slice(0, 3)
        .map((x) => x.p);
      unknown.push({ raw, suggestions });
    }
  }
  return { matched, unknown, duplicates };
}
