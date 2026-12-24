import { getItem, getMove } from '@hum2a/pokemon.js';

export type SideId = 'p1' | 'p2';

export interface BattleMove {
  move: string;
  id: string;
  pp: number;
  maxpp: number;
  disabled?: boolean;
}

export interface RequestPokemon {
  ident: string;
  details: string;
  condition: string;
  active: boolean;
  moves?: string[];
  item?: string;
  ability?: string;
  teraType?: string;
  terastallized?: string;
}

export interface BattleRequest {
  teamPreview?: boolean;
  wait?: boolean;
  forceSwitch?: boolean[];
  active?: {
    moves: BattleMove[];
    canTerastallize?: string;
    trapped?: boolean;
  }[];
  side?: {
    id: SideId;
    name: string;
    pokemon: RequestPokemon[];
  };
}

export interface BattleMon {
  key: string;
  name: string;
  species: string;
  level: number;
  gender: string;
  shiny: boolean;
  hp: number;
  maxhp: number;
  hpKnown: boolean;
  status: string;
  fainted: boolean;
  active: boolean;
  placeholder: boolean;
  item?: string;
  ability?: string;
  teraType?: string;
  terastallized?: string;
  moves?: string[];
}

export interface BattleSide {
  id: SideId;
  name: string;
  mons: BattleMon[];
}

export type LogKind = 'turn' | 'move' | 'info' | 'good' | 'bad' | 'tera' | 'win';

export interface LogLine {
  id: number;
  kind: LogKind;
  text: string;
}

export type BattleResultReason = 'battle' | 'tie' | 'forfeit' | 'error' | 'timeout';

export interface BattleState {
  mySide: SideId | null;
  playerNames: Partial<Record<SideId, string>>;
  sides: { p1: BattleSide; p2: BattleSide };
  request: BattleRequest | null;
  requestNonce: number;
  log: LogLine[];
  logSeq: number;
  turn: number;
  finished: boolean;
  finishedReason: BattleResultReason | null;
  winnerSeat: SideId | null;
  forfeitedBy: SideId | null;
  timedOutBy: SideId | null;
  error: string | null;
  battleId: number;
}

export interface OverResult {
  winnerSeat: SideId | null;
  reason?: string;
  forfeitedBy?: SideId | null;
  timedOutBy?: SideId | null;
}

export interface ChatMessage {
  id: number;
  name: string;
  seat: SideId | null;
  spectator: boolean;
  message: string;
  ts: number;
}

export interface TimerState {
  enabled: boolean;
  remaining: { p1: number; p2: number };
  running: { p1: boolean; p2: boolean };
  baseMs: number;
  bonusMs: number;
}

export const DEFAULT_TIMER_STATE: TimerState = {
  enabled: false,
  remaining: { p1: 0, p2: 0 },
  running: { p1: false, p2: false },
  baseMs: 150000,
  bonusMs: 15000,
};

/** Formats a remaining timer bank as `m:ss` (rounds up so 0:00 only appears at expiry). */
export function formatBattleTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';
  const total = Math.ceil(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function initialBattleState(mySide: SideId | null = null, battleId = 0): BattleState {
  return {
    mySide,
    playerNames: {},
    sides: {
      p1: { id: 'p1', name: '', mons: [] },
      p2: { id: 'p2', name: '', mons: [] },
    },
    request: null,
    requestNonce: 0,
    log: [],
    logSeq: 0,
    turn: 0,
    finished: false,
    finishedReason: null,
    winnerSeat: null,
    forfeitedBy: null,
    timedOutBy: null,
    error: null,
    battleId,
  };
}

/** Showdown choice strings built from zero-based UI indexes. */
export function buildTeamChoice(leadIndex: number, total: number): string {
  const order = [leadIndex, ...Array.from({ length: total }, (_, i) => i).filter((i) => i !== leadIndex)];
  return `team ${order.map((i) => i + 1).join('')}`;
}

export function buildMoveChoice(moveIndex: number, tera = false): string {
  return `move ${moveIndex + 1}${tera ? ' terastallize' : ''}`;
}

export function buildSwitchChoice(monIndex: number): string {
  return `switch ${monIndex + 1}`;
}

export type BattleFxKind = 'move' | 'hit' | 'heal' | 'status' | 'boost' | 'tera' | 'faint' | 'effect';

export interface BattleFx {
  kind: BattleFxKind;
  /** The acting side for moves, or the affected side for hits/heals/status/boost/Tera/faint. */
  side?: SideId;
  targetSide?: SideId;
  move?: string;
  moveType?: string;
  category?: string;
  text?: string;
  tone?: 'good' | 'bad' | 'info' | 'tera';
}

export interface BattleFxEvent extends BattleFx {
  id: number;
}

/**
 * Purely cosmetic animation cues extracted from a live protocol chunk, in the
 * same order as the engine emitted them. Never affects game state.
 */
export function parseBattleFx(chunk: string): BattleFx[] {
  const out: BattleFx[] = [];
  for (const raw of chunk.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.startsWith('|')) continue;
    const p = line.split('|');
    const cmd = p[1];
    switch (cmd) {
      case 'move': {
        const side = identSide(p[2] ?? '');
        const moveName = p[3] ?? '';
        const data = getMove(moveName);
        const target = p[4] ?? '';
        const targetSide = /^p[12]/.test(target) ? identSide(target) : side;
        out.push({
          kind: 'move',
          side,
          targetSide,
          move: data?.name ?? moveName,
          moveType: data?.type,
          category: data?.category,
        });
        break;
      }
      case '-damage':
        if (p[2]) out.push({ kind: 'hit', side: identSide(p[2]) });
        break;
      case '-heal':
        if (p[2]) out.push({ kind: 'heal', side: identSide(p[2]) });
        break;
      case '-status': {
        const code = p[3] ?? '';
        if (p[2]) out.push({ kind: 'status', side: identSide(p[2]), text: code.toUpperCase(), tone: 'bad' });
        break;
      }
      case '-boost':
      case '-unboost': {
        const stat = p[3] ?? '';
        const amount = Math.abs(Number(p[4]) || 1);
        const label = STAT_NAMES[stat] ?? stat;
        const up = cmd === '-boost';
        if (p[2]) {
          out.push({
            kind: 'boost',
            side: identSide(p[2]),
            text: `${label} ${up ? '▲' : '▼'}${amount > 1 ? `×${amount}` : ''}`,
            tone: up ? 'good' : 'bad',
          });
        }
        break;
      }
      case '-terastallize':
        if (p[2]) out.push({ kind: 'tera', side: identSide(p[2]), text: p[3] ?? '', tone: 'tera' });
        break;
      case 'faint':
      case '-faint':
        if (p[2]) out.push({ kind: 'faint', side: identSide(p[2]) });
        break;
      case '-supereffective':
        out.push({ kind: 'effect', text: 'SUPER EFFECTIVE!', tone: 'good' });
        break;
      case '-crit':
        out.push({ kind: 'effect', text: 'CRITICAL HIT!', tone: 'good' });
        break;
      case '-resisted':
        out.push({ kind: 'effect', text: 'NOT VERY EFFECTIVE…', tone: 'info' });
        break;
      case '-immune':
        out.push({ kind: 'effect', text: 'NO EFFECT', tone: 'info' });
        break;
      case '-miss':
        out.push({ kind: 'effect', text: 'MISSED!', tone: 'info' });
        break;
      case '-fail':
        out.push({ kind: 'effect', text: 'BUT IT FAILED!', tone: 'bad' });
        break;
      case '-ohko':
        out.push({ kind: 'effect', text: 'ONE-HIT KO!', tone: 'good' });
        break;
      case '-hitcount': {
        const count = Number(p[3]) || 1;
        if (count > 1) out.push({ kind: 'effect', text: `HIT ${count} TIMES!`, tone: 'info' });
        break;
      }
      default:
        break;
    }
  }
  return out;
}

export function resetForRematch(prev: BattleState): BattleState {
  return initialBattleState(prev.mySide, prev.battleId + 1);
}

function cloneState(s: BattleState): BattleState {
  return {
    ...s,
    playerNames: { ...s.playerNames },
    sides: {
      p1: { ...s.sides.p1, mons: s.sides.p1.mons.map((m) => ({ ...m })) },
      p2: { ...s.sides.p2, mons: s.sides.p2.mons.map((m) => ({ ...m })) },
    },
    log: s.log.slice(),
  };
}

function addLog(st: BattleState, kind: LogKind, text: string) {
  if (!text) return;
  st.log.push({ id: ++st.logSeq, kind, text });
  if (st.log.length > 220) st.log.splice(0, st.log.length - 220);
}

export function notice(prev: BattleState, kind: LogKind, text: string): BattleState {
  const st = cloneState(prev);
  addLog(st, kind, text);
  return st;
}

function otherSide(side: SideId): SideId {
  return side === 'p1' ? 'p2' : 'p1';
}

export function opponentOf(side: SideId): SideId {
  return otherSide(side);
}

function identSide(ident: string): SideId {
  return ident.trim().startsWith('p2') ? 'p2' : 'p1';
}

function identName(ident: string): string {
  const i = ident.indexOf(':');
  return (i >= 0 ? ident.slice(i + 1) : ident).trim();
}

function parseDetails(details: string) {
  const parts = details.split(',').map((p) => p.trim());
  let level = 100;
  let gender = '';
  let shiny = false;
  let tera = '';
  for (const part of parts.slice(1)) {
    if (/^L\d+$/.test(part)) level = Number(part.slice(1));
    else if (part === 'M' || part === 'F') gender = part;
    else if (part.toLowerCase() === 'shiny') shiny = true;
    else if (part.startsWith('tera:')) tera = part.slice(5);
  }
  return { species: parts[0] || '', level, gender, shiny, tera };
}

function parseCondition(cond: string) {
  const tokens = cond.trim().split(/\s+/);
  const hpPart = tokens[0] || '';
  const [hpStr, maxStr] = hpPart.split('/');
  const hasHp = hpStr !== undefined && hpStr !== '';
  const hp = Number(hpStr);
  const maxhp = Number(maxStr);
  const rest = tokens.slice(1);
  const fainted = rest.includes('fnt') || (hasHp && Number.isFinite(hp) && hp <= 0);
  const status = rest.find((x) => x !== 'fnt') ?? '';
  return {
    hp: hasHp && Number.isFinite(hp) ? hp : 0,
    maxhp: Number.isFinite(maxhp) ? maxhp : 0,
    status,
    fainted,
  };
}

function who(st: BattleState, ident: string): string {
  const side = identSide(ident);
  const name = identName(ident);
  if (st.mySide === side) return `You: ${name}`;
  if (st.mySide === null) {
    const owner = st.playerNames[side] || (side === 'p1' ? 'Player 1' : 'Player 2');
    return `${owner}: ${name}`;
  }
  return `Foe: ${name}`;
}

function sideLabel(st: BattleState, side: SideId): string {
  return side === st.mySide ? 'your' : "the foe's";
}

function findMon(st: BattleState, side: SideId, name: string): BattleMon | undefined {
  const mons = st.sides[side].mons;
  return mons.find((m) => !m.placeholder && m.name === name) ?? mons.find((m) => m.name === name);
}

function findMonByIdent(st: BattleState, ident: string): BattleMon | undefined {
  return findMon(st, identSide(ident), identName(ident));
}

function syncFromRequest(st: BattleState, side: SideId, req: BattleRequest) {
  if (!req.side) return;
  if (req.side.name) {
    st.playerNames[side] = req.side.name;
    st.sides[side].name = req.side.name;
  }
  st.sides[side].mons = req.side.pokemon.map((rp) => {
    const d = parseDetails(rp.details);
    const c = parseCondition(rp.condition);
    const name = identName(rp.ident);
    return {
      key: `${side}:${name}`,
      name,
      species: d.species,
      level: d.level,
      gender: d.gender,
      shiny: d.shiny,
      hp: c.hp,
      maxhp: c.maxhp,
      hpKnown: true,
      status: c.status,
      fainted: c.fainted,
      active: !!rp.active,
      placeholder: false,
      item: rp.item ? (getItem(rp.item)?.name ?? rp.item) : undefined,
      ability: rp.ability,
      teraType: rp.teraType,
      terastallized: rp.terastallized || d.tera || undefined,
      moves: rp.moves?.map((m) => getMove(m)?.name ?? m),
    };
  });
  st.mySide = side;
}

function applyRequest(st: BattleState, req: BattleRequest) {
  st.requestNonce++;
  st.error = null;
  if (req.wait) {
    st.request = null;
    return;
  }
  const side = req.side?.id;
  if (side === 'p1' || side === 'p2') {
    st.mySide = side;
    syncFromRequest(st, side, req);
  }
  st.request = req;
}

function updateMonCondition(mon: BattleMon, condition: string) {
  const c = parseCondition(condition);
  mon.hp = c.hp;
  mon.maxhp = c.maxhp;
  mon.hpKnown = true;
  mon.status = c.status;
  mon.fainted = c.fainted;
}

function sourceLabel(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('[from] ')) s = s.slice(7).trim();
  else if (s === '[from]') return '';
  if (s.startsWith('move: ')) return s.slice(6);
  if (s.startsWith('item: ')) return `its ${s.slice(6)}`;
  if (s.startsWith('ability: ')) return `its ${s.slice(9)}`;
  if (s === 'brn') return 'its burn';
  if (s === 'psn' || s === 'tox') return 'its poison';
  return s;
}

const STATUS_TEXT: Record<string, string> = {
  brn: 'was burned!',
  par: 'is paralyzed! It may be unable to move!',
  psn: 'was poisoned!',
  tox: 'was badly poisoned!',
  slp: 'fell asleep!',
  frz: 'was frozen solid!',
};

const STAT_NAMES: Record<string, string> = {
  atk: 'Attack',
  def: 'Defense',
  spa: 'Sp. Atk',
  spd: 'Sp. Def',
  spe: 'Speed',
  accuracy: 'accuracy',
  evasion: 'evasiveness',
};

const WEATHER_TEXT: Record<string, string> = {
  Sandstorm: 'A sandstorm kicked up!',
  SunnyDay: 'The sunlight turned harsh!',
  RainDance: 'It started to rain!',
  Snowscape: 'It started to snow!',
  Snow: 'It started to snow!',
  Hail: 'It started to hail!',
};

const TERRAIN_TEXT: Record<string, string> = {
  'Electric Terrain': 'An Electric Terrain formed!',
  'Grassy Terrain': 'A Grassy Terrain formed!',
  'Psychic Terrain': 'A Psychic Terrain formed!',
  'Misty Terrain': 'A Misty Terrain formed!',
  'Trick Room': 'Trick Room activated!',
  Gravity: 'Gravity intensified!',
  'Magic Room': 'Magic Room activated!',
  'Wonder Room': 'Wonder Room activated!',
};

const START_TEXT: Record<string, string> = {
  Substitute: 'put up a Substitute!',
  'Leech Seed': 'was seeded!',
  Confusion: 'became confused!',
  Encore: 'received an Encore!',
  Taunt: 'fell for the taunt!',
  Disable: 'was disabled!',
  Yawn: 'grew drowsy!',
  Curse: 'was cursed!',
  'Focus Energy': 'is getting pumped!',
  'Magnet Rise': 'levitated with electromagnetism!',
  Ingrain: 'planted its roots!',
  'Aqua Ring': 'surrounded itself with a veil of water!',
  Torment: 'was subjected to torment!',
  Nightmare: 'fell into a nightmare!',
  Stockpile: 'stockpiled!',
  'Perish Song': 'heard the perish song!',
};

const END_TEXT: Record<string, string> = {
  Substitute: "'s Substitute faded!",
  'Leech Seed': ' was freed from Leech Seed!',
  Confusion: ' snapped out of its confusion!',
  Encore: "'s Encore ended!",
  Taunt: "'s taunt wore off!",
  Disable: "'s move is no longer disabled!",
  Yawn: ' became alert again!',
};

function effectName(raw: string): string {
  return raw.replace(/^move: /, '').replace(/^item: /, '').replace(/^ability: /, '');
}

function processLine(st: BattleState, line: string) {
  if (!line.startsWith('|')) return;
  if (line.startsWith('|request|')) {
    try {
      applyRequest(st, JSON.parse(line.slice('|request|'.length)) as BattleRequest);
    } catch {
      /* ignore malformed request */
    }
    return;
  }
  const p = line.split('|');
  const cmd = p[1];
  switch (cmd) {
    case 'player': {
      const side = p[2];
      if (side !== 'p1' && side !== 'p2') return;
      const name = p[3] ?? '';
      st.playerNames[side] = name;
      st.sides[side].name = name;
      return;
    }
    case 'poke': {
      const side = p[2];
      if (side !== 'p1' && side !== 'p2') return;
      const d = parseDetails(p[3] ?? '');
      st.sides[side].mons.push({
        key: `${side}:#${st.sides[side].mons.length}`,
        name: d.species,
        species: d.species,
        level: d.level,
        gender: d.gender,
        shiny: d.shiny,
        hp: 0,
        maxhp: 0,
        hpKnown: false,
        status: '',
        fainted: false,
        active: false,
        placeholder: true,
      });
      return;
    }
    case 'switch':
    case 'drag': {
      const ident = p[2] ?? '';
      const d = parseDetails(p[3] ?? '');
      const c = parseCondition(p[4] ?? '');
      const side = identSide(ident);
      const name = identName(ident);
      const mons = st.sides[side].mons;
      for (const m of mons) m.active = false;
      let mon = mons.find((m) => !m.placeholder && m.name === name);
      if (!mon) {
        const idx = mons.findIndex((m) => m.placeholder && m.species === d.species);
        const fresh: BattleMon = {
          key: `${side}:${name}`,
          name,
          species: d.species,
          level: d.level,
          gender: d.gender,
          shiny: d.shiny,
          hp: c.hp,
          maxhp: c.maxhp,
          hpKnown: true,
          status: c.status,
          fainted: c.fainted,
          active: true,
          placeholder: false,
        };
        if (idx >= 0) {
          mons[idx] = fresh;
          mon = fresh;
        } else {
          mons.push(fresh);
          mon = fresh;
        }
      } else {
        mon.species = d.species;
        mon.level = d.level;
        mon.gender = d.gender;
        mon.shiny = d.shiny;
        mon.hp = c.hp;
        mon.maxhp = c.maxhp;
        mon.hpKnown = true;
        mon.status = c.status;
        mon.fainted = c.fainted;
      }
      mon.active = true;
      addLog(
        st,
        'info',
        `${who(st, ident)} was ${cmd === 'drag' ? 'dragged out' : 'sent out'}!`,
      );
      return;
    }
    case 'replace':
    case 'detailschange': {
      const ident = p[2] ?? '';
      const d = parseDetails(p[3] ?? '');
      const mon = findMonByIdent(st, ident);
      if (mon) {
        mon.species = d.species;
        mon.level = d.level;
        mon.gender = d.gender;
        mon.shiny = d.shiny;
        if (p[4] && p[4].includes('/')) updateMonCondition(mon, p[4]);
      }
      return;
    }
    case 'move': {
      const ident = p[2] ?? '';
      const moveName = p[3] ?? '';
      addLog(st, 'move', `${who(st, ident)} used ${getMove(moveName)?.name ?? moveName}!`);
      return;
    }
    case 'turn': {
      st.turn = Number(p[2]) || st.turn;
      addLog(st, 'turn', `Turn ${st.turn}`);
      return;
    }
    case 'cant': {
      const ident = p[2] ?? '';
      const reason = p[3] ?? '';
      const map: Record<string, string> = {
        par: 'is paralyzed! It can’t move!',
        slp: 'is fast asleep.',
        frz: 'is frozen solid!',
        flinch: 'flinched!',
        recharge: 'must recharge!',
        Disable: 'can’t use its move!',
        Taunt: 'can’t use status moves!',
        Attract: 'is in love with its foe!',
        nopp: 'has no PP left!',
        move: 'can’t use its move!',
      };
      addLog(st, 'info', `${who(st, ident)} ${map[reason] ?? `can’t move (${reason.toLowerCase()})!`}`);
      return;
    }
    case '-damage':
    case '-heal':
    case '-sethp': {
      const ident = p[2] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) updateMonCondition(mon, p[3] ?? '');
      const srcRaw = p.slice(4).join('|');
      const src = sourceLabel(srcRaw);
      if (cmd === '-heal') {
        addLog(st, 'good', src ? `${who(st, ident)} restored HP with ${src}!` : `${who(st, ident)} restored HP!`);
      } else if (cmd === '-sethp') {
        addLog(st, 'info', `${who(st, ident)}’s HP was set!`);
      } else if (src) {
        addLog(st, 'info', `${who(st, ident)} was hurt by ${src}!`);
      }
      return;
    }
    case '-status': {
      const ident = p[2] ?? '';
      const status = p[3] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) mon.status = status;
      addLog(st, 'bad', `${who(st, ident)} ${STATUS_TEXT[status] ?? `was afflicted with ${status}!`}`);
      return;
    }
    case '-curestatus': {
      const ident = p[2] ?? '';
      const status = p[3] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) mon.status = '';
      addLog(st, 'good', `${who(st, ident)} recovered from ${status === 'par' ? 'paralysis' : status === 'slp' ? 'sleep' : status === 'frz' ? 'being frozen' : status === 'brn' ? 'its burn' : 'poison'}!`);
      return;
    }
    case 'faint':
    case '-faint': {
      const ident = p[2] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) {
        mon.fainted = true;
        mon.hp = 0;
        mon.status = '';
      }
      addLog(st, 'bad', `${who(st, ident)} fainted!`);
      return;
    }
    case '-terastallize': {
      const ident = p[2] ?? '';
      const type = p[3] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) mon.terastallized = type;
      addLog(st, 'tera', `${who(st, ident)} terastallized into the ${type} type!`);
      return;
    }
    case '-formechange': {
      const ident = p[2] ?? '';
      const d = parseDetails(p[3] ?? '');
      const mon = findMonByIdent(st, ident);
      if (mon) mon.species = d.species;
      if (!p.includes('[silent]')) addLog(st, 'info', `${who(st, ident)} transformed into ${d.species}!`);
      return;
    }
    case '-boost':
    case '-unboost': {
      const ident = p[2] ?? '';
      const stat = p[3] ?? '';
      const amount = Math.abs(Number(p[4]) || 1);
      const rose = cmd === '-boost';
      const label = STAT_NAMES[stat] ?? stat;
      const strongly = amount >= 2 ? ' sharply' : '';
      addLog(st, 'info', `${who(st, ident)}’s ${label}${strongly} ${rose ? 'rose' : 'fell'}!`);
      return;
    }
    case '-setboost': {
      const ident = p[2] ?? '';
      const stat = p[3] ?? '';
      const amount = Number(p[4]) || 0;
      addLog(st, 'info', `${who(st, ident)}’s ${STAT_NAMES[stat] ?? stat} was set to ${amount >= 0 ? '+' : ''}${amount}!`);
      return;
    }
    case '-clearboost': {
      addLog(st, 'info', `${who(st, p[2] ?? '')}’s stat changes were removed!`);
      return;
    }
    case '-clearallboost': {
      addLog(st, 'info', 'All stat changes were cleared!');
      return;
    }
    case '-weather': {
      if (p.includes('[upkeep]')) return;
      const weather = p[2] ?? '';
      const text = WEATHER_TEXT[weather];
      if (text) addLog(st, 'info', text);
      return;
    }
    case '-fieldstart': {
      if (p.includes('[upkeep]')) return;
      const label = effectName(p[2] ?? '');
      addLog(st, 'info', TERRAIN_TEXT[label] ?? `${label} started!`);
      return;
    }
    case '-fieldend': {
      if (p.includes('[upkeep]')) return;
      const label = effectName(p[2] ?? '');
      if (TERRAIN_TEXT[label]) addLog(st, 'info', `${label} ended!`);
      return;
    }
    case '-sidestart': {
      const side = (p[2] ?? '').startsWith('p2') ? 'p2' : 'p1';
      const label = effectName(p[3] ?? '');
      addLog(st, 'info', `${label} was set up on ${sideLabel(st, side)} side!`);
      return;
    }
    case '-sideend': {
      const side = (p[2] ?? '').startsWith('p2') ? 'p2' : 'p1';
      const label = effectName(p[3] ?? '');
      addLog(st, 'info', `${label} was removed from ${sideLabel(st, side)} side!`);
      return;
    }
    case '-item': {
      const ident = p[2] ?? '';
      const item = getItem(p[3] ?? '')?.name ?? p[3] ?? '';
      addLog(st, 'info', `${who(st, ident)} was revealed to hold ${item}!`);
      return;
    }
    case '-enditem': {
      const ident = p[2] ?? '';
      const item = getItem(p[3] ?? '')?.name ?? p[3] ?? '';
      const mon = findMonByIdent(st, ident);
      if (mon) mon.item = undefined;
      addLog(st, 'info', `${who(st, ident)} lost its ${item}!`);
      return;
    }
    case '-ability': {
      const ident = p[2] ?? '';
      addLog(st, 'info', `${who(st, ident)}’s ${p[3] ?? 'ability'}!`);
      return;
    }
    case '-endability': {
      addLog(st, 'info', `${who(st, p[2] ?? '')}’s ${p[3] ?? 'ability'} was suppressed!`);
      return;
    }
    case '-start': {
      const ident = p[2] ?? '';
      const raw = p[3] ?? '';
      if (!raw.startsWith('move: ')) return;
      const text = START_TEXT[raw.slice(6)];
      if (text) addLog(st, 'info', `${who(st, ident)} ${text}`);
      return;
    }
    case '-end': {
      const ident = p[2] ?? '';
      const raw = p[3] ?? '';
      if (!raw.startsWith('move: ')) return;
      const text = END_TEXT[raw.slice(6)];
      if (text) addLog(st, 'info', `${who(st, ident)}${text}`);
      return;
    }
    case '-hitcount': {
      const count = Number(p[3]) || 1;
      if (count > 1) addLog(st, 'info', `Hit ${count} times!`);
      return;
    }
    case '-crit':
      addLog(st, 'good', 'A critical hit!');
      return;
    case '-supereffective':
      addLog(st, 'good', 'It’s super effective!');
      return;
    case '-resisted':
      addLog(st, 'info', 'It’s not very effective…');
      return;
    case '-immune':
      addLog(st, 'info', 'It doesn’t affect the target…');
      return;
    case '-miss':
      addLog(st, 'info', 'The attack missed!');
      return;
    case '-fail':
      addLog(st, 'info', 'But it failed!');
      return;
    case '-ohko':
      addLog(st, 'good', 'It’s a one-hit KO!');
      return;
    case '-transform':
      addLog(st, 'info', `${who(st, p[2] ?? '')} transformed!`);
      return;
    case 'error': {
      st.error = p.slice(2).join('|').replace(/^\[Invalid choice\]\s*/, '') || 'Invalid choice.';
      st.requestNonce++;
      return;
    }
    case 'win': {
      const name = (p[2] ?? '').trim();
      st.finished = true;
      st.finishedReason = 'battle';
      st.request = null;
      if (name && name === st.playerNames.p1) st.winnerSeat = 'p1';
      else if (name && name === st.playerNames.p2) st.winnerSeat = 'p2';
      else st.winnerSeat = null;
      addLog(st, 'win', `🏆 ${name || 'The winner'} wins!`);
      return;
    }
    case 'tie': {
      st.finished = true;
      st.finishedReason = 'tie';
      st.winnerSeat = null;
      st.request = null;
      addLog(st, 'win', 'The battle ended in a tie!');
      return;
    }
    default:
      return;
  }
}

export function applyChunk(prev: BattleState, chunk: string): BattleState {
  const st = cloneState(prev);
  for (const raw of chunk.split('\n')) {
    processLine(st, raw.replace(/\r$/, ''));
  }
  return st;
}

export function applyOver(prev: BattleState, result: OverResult): BattleState {
  const st = cloneState(prev);
  st.finished = true;
  st.request = null;
  st.winnerSeat = result.winnerSeat ?? null;
  const reason = result.reason || 'battle';
  if (reason === 'forfeit') {
    st.finishedReason = 'forfeit';
    st.forfeitedBy = result.forfeitedBy ?? null;
    let text = 'The battle ended by forfeit.';
    if (st.mySide) {
      text = st.forfeitedBy === st.mySide ? 'You forfeited the battle.' : 'Your opponent forfeited the battle.';
    } else if (st.forfeitedBy) {
      const whoLost =
        st.playerNames[st.forfeitedBy] || (st.forfeitedBy === 'p1' ? 'Player 1' : 'Player 2');
      text = `${whoLost} forfeited the battle.`;
    }
    addLog(st, 'win', text);
  } else if (reason === 'timeout') {
    st.finishedReason = 'timeout';
    st.timedOutBy = result.timedOutBy ?? null;
    let text = 'The battle ended because a trainer ran out of time.';
    if (st.mySide) {
      text = st.timedOutBy === st.mySide ? 'You ran out of time.' : 'Your opponent ran out of time.';
    } else if (st.timedOutBy) {
      const whoLost =
        st.playerNames[st.timedOutBy] || (st.timedOutBy === 'p1' ? 'Player 1' : 'Player 2');
      text = `${whoLost} ran out of time.`;
    }
    addLog(st, 'win', text);
  } else if (reason === 'tie') {
    st.finishedReason = 'tie';
  } else if (reason === 'error') {
    st.finishedReason = 'error';
    addLog(st, 'bad', 'The battle ended because of an error.');
  } else {
    st.finishedReason = 'battle';
  }
  return st;
}

export function resetBattleState(prev: BattleState): BattleState {
  return resetForRematch(prev);
}

export function addNotice(prev: BattleState, kind: LogKind, text: string): BattleState {
  return notice(prev, kind, text);
}

export type Outcome = 'win' | 'lose' | 'tie' | null;

export function battleOutcome(st: BattleState): Outcome {
  if (!st.finished) return null;
  if (st.mySide === null) {
    // Spectators hear the victory jingle when there is a winner, otherwise the tie sting.
    return st.winnerSeat == null ? 'tie' : 'win';
  }
  if (st.finishedReason === 'forfeit') return st.forfeitedBy === st.mySide ? 'lose' : 'win';
  if (st.finishedReason === 'timeout') return st.timedOutBy === st.mySide ? 'lose' : 'win';
  if (st.winnerSeat == null) return st.finishedReason === 'battle' || st.finishedReason === 'error' ? 'tie' : 'tie';
  return st.winnerSeat === st.mySide ? 'win' : 'lose';
}
