import { aliasesData } from './generated/aliases.js';
import { distance, toID } from './util.js';

export interface SearchResult<T> {
  item: T;
  /** 0 = exact. Higher is a worse match. */
  score: number;
}

/** Generic fuzzy search over a keyed table. */
export function fuzzy<T extends { id: string; name: string }>(
  table: Record<string, T>,
  query: string,
  limit = 10,
): SearchResult<T>[] {
  const q = toID(query);
  if (!q) return [];
  const results: SearchResult<T>[] = [];
  const alias = aliasesData[q];
  for (const item of Object.values(table)) {
    const id = item.id;
    let score: number;
    if (id === q || id === alias) score = 0;
    else if (id.startsWith(q)) score = 1 + (id.length - q.length) / 100;
    else if (id.includes(q)) score = 2 + id.indexOf(q) / 100;
    else {
      const max = q.length <= 3 ? 1 : q.length <= 6 ? 2 : 3;
      const d = distance(q, id.slice(0, Math.max(q.length, id.length)), max);
      const dPrefix = distance(q, id.slice(0, q.length), max);
      const best = Math.min(d, dPrefix + 0.5);
      if (best > max) continue;
      score = 3 + best;
    }
    results.push({ item, score });
  }
  return results.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name)).slice(0, limit);
}

/** Resolve a name, ID or alias to an entry in a table (exact, then alias, then closest fuzzy match). */
export function resolve<T extends { id: string; name: string }>(table: Record<string, T>, query: string, fuzzyFallback = true): T | undefined {
  const q = toID(query);
  if (table[q]) return table[q];
  const alias = aliasesData[q];
  if (alias && table[alias]) return table[alias];
  if (!fuzzyFallback) return undefined;
  const [best] = fuzzy(table, query, 1);
  return best && best.score < 4.5 ? best.item : undefined;
}
