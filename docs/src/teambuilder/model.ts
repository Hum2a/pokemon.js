import {
  calcStats,
  checkTeam,
  getItem,
  getMove,
  getNature,
  getPokemon,
  STATS,
  TYPES,
  type Pokemon,
  type PokemonSet,
  type StatID,
  type StatsTable,
  type TypeName,
  type ValidationIssue,
} from '@hum2a/pokemon.js';

export const TEAM_STORAGE_KEY = 'pokemonjs.teambuilder.v1';

export interface SavedTeam {
  id: string;
  name: string;
  sets: PokemonSet[];
  updatedAt: number;
}

export interface BuilderState {
  teams: SavedTeam[];
  activeId: string;
}

export const STAT_SHORT: Record<StatID, string> = {
  hp: 'HP',
  atk: 'Atk',
  def: 'Def',
  spa: 'SpA',
  spd: 'SpD',
  spe: 'Spe',
};

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function makeTeam(name: string, sets: PokemonSet[]): SavedTeam {
  return { id: uid(), name, sets, updatedAt: Date.now() };
}

export function uniqueTeamName(teams: readonly { name: string }[], base: string): string {
  const taken = new Set(teams.map((t) => t.name.trim().toLowerCase()));
  if (!taken.has(base.trim().toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

const toID = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '');

/** A fresh, empty-set template for a species. */
export function freshSet(p: Pokemon): PokemonSet {
  return {
    species: p.name,
    name: '',
    item: p.requiredItem ?? '',
    ability: p.abilityList[0] ?? '',
    moves: [],
    nature: 'Hardy',
    level: 100,
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
    teraType: p.types[0],
    shiny: false,
    gender: '',
  };
}

/** Resolve imported names to the canonical Showdown names where possible. */
export function normalizeImportedSet(raw: PokemonSet): PokemonSet {
  const p = getPokemon(raw.species);
  const item = raw.item ? (getItem(raw.item)?.name ?? raw.item) : raw.item;
  let ability = raw.ability;
  if (ability) ability = p?.abilityList.find((a) => toID(a) === toID(ability!)) ?? ability;
  else if (p) ability = p.abilityList[0];
  const moves = (Array.isArray(raw.moves) ? raw.moves : []).map((m) => getMove(m)?.name ?? m);
  const nature = raw.nature ? (getNature(raw.nature)?.name ?? raw.nature) : raw.nature;
  const teraType = raw.teraType
    ? (TYPES.find((t) => toID(t) === toID(raw.teraType!)) ?? raw.teraType)
    : raw.teraType;
  return {
    ...raw,
    species: p?.name ?? raw.species,
    ...(item !== undefined ? { item } : {}),
    ...(ability !== undefined ? { ability } : {}),
    moves,
    ...(nature !== undefined ? { nature } : {}),
    ...(teraType !== undefined ? { teraType } : {}),
  };
}

/** Swap species while keeping as much of the set usable as possible. */
export function changeSpeciesSet(set: PokemonSet, next: Pokemon): PokemonSet {
  const old = getPokemon(set.species);
  const out: PokemonSet = { ...set, species: next.name };
  if (!set.name || set.name.trim() === '' || (old && set.name === old.name)) {
    delete out.name;
  }
  if (next.requiredItem) out.item = next.requiredItem;
  else if (old?.requiredItem && set.item === old.requiredItem) out.item = '';
  if (!out.ability || !next.abilityList.includes(out.ability)) out.ability = next.abilityList[0] ?? '';
  if (!out.teraType || !TYPES.includes(out.teraType as TypeName)) out.teraType = next.types[0];
  if (next.gender || !next.genderRatio || next.genderRatio.M === 1 || next.genderRatio.F === 1) {
    delete out.gender;
  }
  return out;
}

/** Basic checks: the package's checkTeam() plus duplicate moves and missing abilities. */
export function teamIssues(sets: PokemonSet[]): ValidationIssue[] {
  const issues = checkTeam(sets).slice();
  sets.slice(0, 6).forEach((s, index) => {
    const p = getPokemon(s.species);
    if (p && !s.ability) {
      issues.push({ index, species: s.species, problem: 'No ability selected' });
    }
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const raw of s.moves) {
      const move = getMove(raw);
      const id = move?.id ?? toID(raw);
      if (!id) continue;
      if (seen.has(id)) duplicates.add(move?.name ?? raw);
      seen.add(id);
    }
    for (const name of duplicates) {
      issues.push({ index, species: s.species, problem: `Duplicate move "${name}"` });
    }
  });
  return issues;
}

/** calcStats() that tolerates imported sets with an EV total above 510. */
export function safeStats(p: Pokemon, set: PokemonSet): StatsTable | null {
  try {
    const level = set.level && set.level > 0 ? set.level : 100;
    return calcStats(p, { level, nature: set.nature, evs: set.evs, ivs: set.ivs });
  } catch {
    return null;
  }
}

export function reorder<T>(list: readonly T[], from: number, to: number): T[] {
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** Where item `i` ends up after moving the item at `from` to `to`. */
export function mapIndexAfterMove(i: number, from: number, to: number): number {
  if (i === from) return to;
  if (from < to && i > from && i <= to) return i - 1;
  if (from > to && i >= to && i < from) return i + 1;
  return i;
}

export function parseStoredStats(value: unknown): Partial<StatsTable> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const out: Partial<StatsTable> = {};
  for (const s of STATS) {
    const n = Number((value as Record<string, unknown>)[s]);
    if (Number.isFinite(n)) out[s] = n;
  }
  return out;
}

function parseStoredSet(value: unknown): PokemonSet | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<PokemonSet>;
  if (typeof raw.species !== 'string' || !raw.species) return null;
  const evs = parseStoredStats(raw.evs);
  const ivs = parseStoredStats(raw.ivs);
  return {
    ...raw,
    species: raw.species,
    moves: Array.isArray(raw.moves) ? raw.moves.filter((m): m is string => typeof m === 'string') : [],
    ...(evs ? { evs } : {}),
    ...(ivs ? { ivs } : {}),
  };
}

export function loadBuilderState(): BuilderState {
  try {
    const raw = JSON.parse(localStorage.getItem(TEAM_STORAGE_KEY) ?? 'null') as Partial<BuilderState> | null;
    if (raw && Array.isArray(raw.teams)) {
      const teams: SavedTeam[] = [];
      for (const item of raw.teams) {
        if (!item || typeof item.id !== 'string' || typeof item.name !== 'string' || !Array.isArray(item.sets)) continue;
        const sets = item.sets
          .map(parseStoredSet)
          .filter((s): s is PokemonSet => s !== null)
          .slice(0, 6);
        teams.push({
          id: item.id,
          name: item.name,
          sets,
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
        });
        if (teams.length >= 60) break;
      }
      if (teams.length) {
        const activeId = teams.some((t) => t.id === raw.activeId) ? raw.activeId! : teams[0].id;
        return { teams, activeId };
      }
    }
  } catch {
    /* corrupted or unavailable storage: start fresh */
  }
  const team = makeTeam('New team', []);
  return { teams: [team], activeId: team.id };
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function safeFileName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'team'}.txt`;
}
