export interface Group { id: string; name: string; ids: string[] }
export interface Stats { attempts: number; solved: number; mistakes: number; lastMs?: number; bestMs?: number }
export const NONE: Stats = { attempts: 0, solved: 0, mistakes: 0 };

export const startAttempt = (s: Stats = NONE): Stats => ({ ...s, attempts: s.attempts + 1 });
/** Assisted solves (hints or undo) count as completions but never set a best time. */
export function finishAttempt(s: Stats, solved: boolean, ms: number, assisted: boolean): Stats {
  if (!solved) return { ...s, mistakes: s.mistakes + 1 };
  return { ...s, solved: s.solved + 1, lastMs: ms, bestMs: assisted ? s.bestMs : Math.min(ms, s.bestMs ?? ms) };
}
export function describe(list: (Stats | undefined)[]): string {
  const sum = (k: 'attempts' | 'solved' | 'mistakes') => list.reduce((n, s) => n + (s?.[k] ?? 0), 0);
  const attempts = sum('attempts');
  if (!attempts) return 'not tried';
  return `${sum('solved')}/${attempts} solved (${Math.round(100 * sum('solved') / attempts)}%), ${sum('mistakes')} mistakes`;
}
export function pickRandom<T extends { id: string }>(list: T[], not?: string, random = Math.random): T | undefined {
  const others = list.filter(e => e.id !== not);
  const pool = others.length ? others : list;
  return pool[Math.floor(random() * pool.length)];
}
