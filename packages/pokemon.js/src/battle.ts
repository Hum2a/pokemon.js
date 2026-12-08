import { BattleStreams, RandomPlayerAI, Teams } from '@pkmn/sim';
import { getMove } from './moves.js';
import { getPokemon } from './pokedex.js';
import { parseTeam, randomTeam, type PokemonSet } from './teams.js';
import { effectiveness } from './typechart.js';
import { createRng } from './util.js';

export type AIKind = 'random' | 'greedy';

export interface Trainer {
  name?: string;
  /** Sets, or a Showdown paste string. */
  team: PokemonSet[] | string;
  /** `greedy` picks the strongest super-effective move; `random` does anything. Default `greedy`. */
  ai?: AIKind;
}

export interface BattleOptions {
  /** Showdown format ID. Default `gen9customgame` (anything goes, no team validation). */
  format?: string;
  seed?: number | string;
  /** Stop after this many turns (default 500). */
  maxTurns?: number;
}

export interface BattleResult {
  /** Name of the winning trainer, or `null` for a tie. */
  winner: string | null;
  turns: number;
  /** Raw Showdown protocol log. */
  log: string[];
  /** Human-readable play-by-play. */
  summary: string[];
  /** Pokémon remaining for each side at the end. */
  remaining: Record<string, number>;
}

class GreedyAI extends RandomPlayerAI {
  private foe: string[] = [];
  private side = '';
  override receiveRequest(request: any) {
    if (request?.side?.id) this.side = request.side.id;
    return super.receiveRequest(request);
  }
  override receiveLine(line: string) {
    const m = line.match(/^\|(?:switch|drag|replace)\|(p[12])a: [^|]*\|([^|,]+)/);
    if (m && m[1] !== this.side) this.foe = getPokemon(m[2])?.types ?? [];
    return super.receiveLine(line);
  }
  override chooseMove(active: any, moves: { choice: string; move: any }[]) {
    let best = moves[0];
    let bestScore = -1;
    const mine = getPokemon(String(active?.species ?? ''))?.types ?? [];
    for (const m of moves) {
      const data = getMove(String(m.move.move ?? m.move.id ?? ''));
      if (!data) continue;
      let score = data.category === 'Status' ? 15 : data.basePower || 60;
      if (data.category !== 'Status') {
        if (this.foe.length) score *= effectiveness(data.type, this.foe);
        if (mine.includes(data.type)) score *= 1.5;
        score *= (data.accuracy ?? 100) / 100;
      }
      score *= 0.85 + Math.random() * 0.3;
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best.choice;
  }
}

function toSets(team: PokemonSet[] | string) {
  const sets = typeof team === 'string' ? parseTeam(team) : team;
  return sets.map((s) => ({
    name: s.name ?? s.species,
    species: s.species,
    item: s.item ?? '',
    ability: s.ability ?? getPokemon(s.species)?.abilities[0] ?? '',
    moves: s.moves,
    nature: s.nature ?? 'Hardy',
    gender: s.gender ?? '',
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0, ...s.evs },
    ivs: { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31, ...s.ivs },
    level: s.level ?? 100,
    shiny: s.shiny,
    teraType: s.teraType,
    gigantamax: s.gigantamax,
  }));
}

function summarise(line: string, names: Record<string, string>): string | undefined {
  const p = line.split('|');
  const who = (s: string) => {
    const [side, nick] = s.split(': ');
    return `${names[side.slice(0, 2)] ?? side}'s ${nick}`;
  };
  switch (p[1]) {
    case 'turn': return `— Turn ${p[2]} —`;
    case 'switch': case 'drag': return `${who(p[2])} is sent out!`;
    case 'move': return `${who(p[2])} used ${p[3]}!`;
    case '-supereffective': return "It's super effective!";
    case '-resisted': return "It's not very effective…";
    case '-immune': return `It doesn't affect ${who(p[2])}…`;
    case '-crit': return 'A critical hit!';
    case 'faint': return `${who(p[2])} fainted!`;
    case '-terastallize': return `${who(p[2])} terastallized into the ${p[3]} type!`;
    case '-status': return `${who(p[2])} was afflicted with ${p[3]}.`;
    case 'win': return `🏆 ${p[2]} wins!`;
    case 'tie': return 'The battle ended in a tie.';
    default: return undefined;
  }
}

/**
 * Simulate a full battle between two trainers using the real Pokémon Showdown engine (@pkmn/sim).
 * @example const result = await battle({ name: 'Ash', team: randomTeam() }, { name: 'Gary', team: randomTeam() })
 */
export async function battle(p1: Trainer, p2: Trainer, opts: BattleOptions = {}): Promise<BattleResult> {
  const rng = createRng(opts.seed);
  const seed = () => [0, 0, 0, 0].map(() => Math.floor(rng() * 65536)).join(',') as `${number},${string}`;
  const n1 = p1.name ?? 'Player 1';
  const n2 = p2.name ?? 'Player 2';
  const names: Record<string, string> = { p1: n1, p2: n2 };
  const streams = BattleStreams.getPlayerStreams(new BattleStreams.BattleStream());
  const mkAI = (t: Trainer, s: any) => (t.ai === 'random' ? new RandomPlayerAI(s, { seed: seed() }) : new GreedyAI(s, { seed: seed() }));
  void mkAI(p1, streams.p1).start();
  void mkAI(p2, streams.p2).start();
  const maxTurns = opts.maxTurns ?? 500;
  const spec = { formatid: opts.format ?? 'gen9customgame', seed: seed() };
  void streams.omniscient.write(
    `>start ${JSON.stringify(spec)}\n` +
      `>player p1 ${JSON.stringify({ name: n1, team: Teams.pack(toSets(p1.team) as any) })}\n` +
      `>player p2 ${JSON.stringify({ name: n2, team: Teams.pack(toSets(p2.team) as any) })}`,
  );
  const log: string[] = [];
  const summary: string[] = [];
  let winner: string | null = null;
  let turns = 0;
  const fainted: Record<string, number> = { p1: 0, p2: 0 };
  const size = { p1: toSets(p1.team).length, p2: toSets(p2.team).length };
  for await (const chunk of streams.omniscient) {
    let done = false;
    for (const line of chunk.split('\n')) {
      if (!line.startsWith('|')) continue;
      log.push(line);
      const s = summarise(line, names);
      if (s) summary.push(s);
      const parts = line.split('|');
      if (parts[1] === 'turn') turns = Number(parts[2]);
      if (parts[1] === 'faint') fainted[parts[2].slice(0, 2)]++;
      if (parts[1] === 'win') { winner = parts[2]; done = true; }
      if (parts[1] === 'tie') done = true;
    }
    if (done) break;
    if (turns >= maxTurns) { void streams.omniscient.write('>forcetie'); }
  }
  void streams.omniscient.writeEnd();
  return { winner, turns, log, summary, remaining: { [n1]: size.p1 - fainted.p1, [n2]: size.p2 - fainted.p2 } };
}

/** Battle two random teams. Great for demos. */
export async function randomBattle(opts: BattleOptions & { names?: [string, string] } = {}): Promise<BattleResult & { teams: [PokemonSet[], PokemonSet[]] }> {
  const rng = createRng(opts.seed);
  const t1 = randomTeam({ seed: Math.floor(rng() * 1e9) });
  const t2 = randomTeam({ seed: Math.floor(rng() * 1e9) });
  const [a, b] = opts.names ?? ['Red', 'Blue'];
  const r = await battle({ name: a, team: t1 }, { name: b, team: t2 }, opts);
  return { ...r, teams: [t1, t2] };
}

export { randomTeam, parseTeam } from './teams.js';
