import { getMove, getPokemon } from '@hum2a/pokemon.js';
import {
  Check,
  Clock,
  Copy,
  RefreshCw,
  Send,
  Sparkles,
  Swords,
  TriangleExclamationPoint,
  Trophy,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sprite, TypeBadge } from '../components/ui';
import { copyText } from '../teambuilder/model';
import {
  battleOutcome,
  buildMoveChoice,
  buildSwitchChoice,
  buildTeamChoice,
  DEFAULT_TIMER_STATE,
  formatBattleTime,
  type BattleFxEvent,
  type BattleFxKind,
  type BattleMon,
  type BattleState,
  type ChatMessage,
  type LogKind,
  type SideId,
  type TimerState,
} from './protocol';

export interface BattleViewProps {
  state: BattleState;
  seat: SideId | null;
  /** Watching without taking a seat: both teams are shown, no controls. */
  spectating?: boolean;
  /** Known trainer names from the room (useful before the transcript arrives). */
  players?: Partial<Record<SideId, string | null>>;
  /** Room chat history. */
  chat?: ChatMessage[];
  chatConnected?: boolean;
  onChat?: (message: string) => void;
  /** Server-synced battle timer state. */
  timer?: TimerState;
  onStartTimer?: () => void;
  oppConnected: boolean;
  rematchVotes: SideId[];
  /** Cosmetic battle animations (sprites, move banners, hit shakes). */
  animations: boolean;
  /** Live animation cues extracted from protocol chunks, in order. */
  fxQueue: BattleFxEvent[];
  onChoose: (choice: string) => void;
  onForfeit: () => void;
  onRematch: () => void;
  onLobby: () => void;
}

interface ActiveSideFx {
  key: number;
  kind: BattleFxKind;
  text?: string;
  tone?: BattleFxEvent['tone'];
}

function hpColor(pct: number): string {
  if (pct > 50) return '#4ade80';
  if (pct > 20) return '#ffcb05';
  return '#ff6b6b';
}

const STATUS_STYLE: Record<string, { label: string; bg: string }> = {
  brn: { label: 'BRN', bg: '#ff8a5c' },
  par: { label: 'PAR', bg: '#ffcb05' },
  psn: { label: 'PSN', bg: '#c084fc' },
  tox: { label: 'TOX', bg: '#a855f7' },
  slp: { label: 'SLP', bg: '#cbd5e1' },
  frz: { label: 'FRZ', bg: '#7dd3fc' },
};

function spriteFor(mon: BattleMon | undefined, side: SideId, mySide: SideId, animations: boolean) {
  if (!mon) return null;
  const p = getPokemon(mon.species);
  if (!p) return null;
  const mine = side === mySide;
  const shiny = mon.shiny;
  const staticSrc = mine
    ? shiny
      ? p.sprites.backShiny
      : p.sprites.back
    : shiny
      ? p.sprites.shiny
      : p.sprites.front;
  const staticFallback = p.sprites.artwork || staticSrc;
  if (!animations) return { src: staticSrc, fallback: staticFallback, p };
  const src = mine
    ? shiny
      ? p.sprites.animatedBackShiny
      : p.sprites.animatedBack
    : shiny
      ? p.sprites.animatedShiny
      : p.sprites.animated;
  return { src, fallback: staticSrc, p };
}

function sideFxClass(fx: ActiveSideFx, mine: boolean): string {
  switch (fx.kind) {
    case 'move':
      return mine ? 'fx-lunge-right' : 'fx-lunge-left';
    case 'hit':
      return 'fx-hit';
    case 'heal':
      return 'fx-heal';
    case 'status':
      return 'fx-status';
    case 'boost':
      return fx.tone === 'bad' ? 'fx-drop' : 'fx-rise';
    case 'tera':
      return 'fx-tera';
    case 'faint':
      return 'fx-faint';
    default:
      return '';
  }
}

function floatLabel(fx: ActiveSideFx): string | null {
  switch (fx.kind) {
    case 'status':
      return fx.text || 'STATUS';
    case 'boost':
      return fx.text || null;
    case 'tera':
      return fx.text ? `TERA ${fx.text}` : 'TERA';
    case 'heal':
      return '+HP';
    default:
      return null;
  }
}

function floatTone(fx: ActiveSideFx): string {
  if (fx.kind === 'tera') return 'bg-[#6d28d9] text-white';
  if (fx.kind === 'heal' || fx.tone === 'good') return 'bg-screen text-ink';
  if (fx.tone === 'bad') return 'bg-dex text-white';
  return 'bg-white text-ink';
}

function fxDuration(fx: BattleFxEvent, pendingCount: number): number {
  let base = 400;
  switch (fx.kind) {
    case 'move':
      base = 460;
      break;
    case 'hit':
      base = 300;
      break;
    case 'heal':
      base = 300;
      break;
    case 'status':
      base = 380;
      break;
    case 'boost':
      base = 340;
      break;
    case 'tera':
      base = 620;
      break;
    case 'faint':
      base = 480;
      break;
    case 'effect':
      base = 540;
      break;
    default:
      break;
  }
  // Long multi-hit / setup chains speed up so animation never falls far behind.
  if (pendingCount > 6) return Math.max(140, Math.round(base * 0.55));
  if (pendingCount > 2) return Math.max(180, Math.round(base * 0.8));
  return base;
}

function useBattleFx(queue: BattleFxEvent[], enabled: boolean, battleId: number) {
  const [banner, setBanner] = useState<BattleFxEvent | null>(null);
  const [sideFx, setSideFx] = useState<Partial<Record<SideId, ActiveSideFx>>>({});
  const lastId = useRef(0);
  const pending = useRef<BattleFxEvent[]>([]);
  const playing = useRef(false);
  const timer = useRef<number | null>(null);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  const playNext = useCallback(function playNext() {
    const next = pending.current.shift();
    if (!next) {
      playing.current = false;
      setBanner(null);
      return;
    }
    const showBanner = next.kind === 'move' || next.kind === 'effect' || next.kind === 'tera';
    setBanner(showBanner ? next : null);
    setSideFx({});
    if (next.side) {
      const side = next.side;
      setSideFx({ [side]: { key: next.id, kind: next.kind, text: next.text, tone: next.tone } });
    }
    const duration = fxDuration(next, pending.current.length);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (!enabledRef.current) {
        playing.current = false;
        setBanner(null);
        setSideFx({});
        return;
      }
      setBanner(null);
      setSideFx({});
      playNext();
    }, duration);
  }, []);

  // New battle / rematch / reconnect or toggling the option clears anything in flight.
  useEffect(() => {
    if (timer.current != null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    pending.current = [];
    playing.current = false;
    setBanner(null);
    setSideFx({});
  }, [battleId, enabled]);

  useEffect(() => {
    const newest = queue[queue.length - 1]?.id ?? 0;
    if (!enabled) {
      // Skip anything queued while animations are off.
      lastId.current = Math.max(lastId.current, newest);
      return;
    }
    const fresh = queue.filter((event) => event.id > lastId.current);
    if (!fresh.length) return;
    lastId.current = newest;
    pending.current.push(...fresh);
    if (!playing.current) {
      playing.current = true;
      playNext();
    }
  }, [queue, enabled, playNext]);

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current);
    },
    [],
  );

  return { banner, sideFx };
}

function MonSprite({
  mon,
  side,
  mySide,
  animations,
  fx,
}: {
  mon: BattleMon | undefined;
  side: SideId;
  mySide: SideId;
  animations: boolean;
  fx?: ActiveSideFx;
}) {
  const sprite = spriteFor(mon, side, mySide, animations);
  const mine = side === mySide;
  const label = animations && fx ? floatLabel(fx) : null;
  const activeFx = animations ? fx : undefined;
  return (
    <div className="relative shrink-0">
      <div
        key={`${side}-${activeFx ? activeFx.key : 'idle'}`}
        className={`relative grid size-24 place-items-center rounded-full border-[3px] border-ink bg-white/70 shadow-pop sm:size-32 ${
          activeFx ? sideFxClass(activeFx, mine) : ''
        }`}
      >
        {sprite ? (
          <Sprite
            key={`${sprite.src}-${mon?.fainted}`}
            src={sprite.src}
            fallback={sprite.fallback}
            alt={mon?.species ?? ''}
            className={`pointer-events-none max-h-20 max-w-[92%] scale-110 object-contain sm:max-h-28 ${
              mon?.fainted ? 'opacity-25 grayscale' : ''
            }`}
          />
        ) : (
          <span className="font-pixel text-[10px] text-ink/35">{mon ? '?' : 'VS'}</span>
        )}
      </div>
      {label && fx && (
        <span
          key={`float-${fx.key}`}
          className={`fx-float pointer-events-none absolute -top-2 left-1/2 z-20 -translate-x-1/2 rounded-lg border-2 border-ink px-1.5 py-0.5 text-[10px] leading-none font-black whitespace-nowrap shadow-pop ${floatTone(fx)}`}
        >
          {label}
        </span>
      )}
    </div>
  );
}

function FxBanner({ fx }: { fx: BattleFxEvent | null }) {
  if (!fx) return null;
  if (fx.kind === 'move') {
    return (
      <div
        key={fx.id}
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2"
      >
        <span className="fx-banner flex max-w-[82vw] items-center gap-2 rounded-xl border-[3px] border-ink bg-white px-2.5 py-1.5 shadow-pop sm:px-3">
          {fx.moveType && <TypeBadge type={fx.moveType} size="xs" />}
          <span className="truncate text-sm font-black sm:text-base">{fx.move}</span>
        </span>
      </div>
    );
  }
  if (fx.kind === 'tera') {
    return (
      <div
        key={fx.id}
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2"
      >
        <span className="fx-banner flex max-w-[82vw] items-center gap-2 rounded-xl border-[3px] border-ink bg-[#6d28d9] px-2.5 py-1.5 font-pixel text-[9px] whitespace-nowrap text-white shadow-pop">
          TERASTALLIZE!
          {fx.text && <TypeBadge type={fx.text} size="xs" />}
        </span>
      </div>
    );
  }
  if (fx.kind === 'effect' && fx.text) {
    const tone = fx.tone === 'good' ? 'bg-screen text-ink' : fx.tone === 'bad' ? 'bg-dex text-white' : 'bg-ink text-white';
    return (
      <div
        key={fx.id}
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-1/2 z-30 -translate-x-1/2"
      >
        <span
          className={`fx-banner block rounded-xl border-[3px] border-ink px-3 py-1.5 font-pixel text-[9px] whitespace-nowrap shadow-pop sm:text-[10px] ${tone}`}
        >
          {fx.text}
        </span>
      </div>
    );
  }
  return null;
}

function ActiveInfo({
  mon,
  side,
  mySide,
  placeholder,
  animations,
}: {
  mon: BattleMon | undefined;
  side: SideId;
  mySide: SideId;
  placeholder: string;
  animations: boolean;
}) {
  if (!mon) {
    return (
      <div className="min-w-0 rounded-2xl border-[3px] border-dashed border-ink/30 bg-white/45 px-3 py-3 text-sm font-bold text-ink/45">
        {placeholder}
      </div>
    );
  }
  const mine = side === mySide;
  const p = getPokemon(mon.species);
  const pct = mon.maxhp > 0 ? Math.max(0, Math.min(100, (mon.hp / mon.maxhp) * 100)) : 0;
  const status = mon.status ? STATUS_STYLE[mon.status] : null;
  return (
    <div className={`min-w-0 rounded-2xl border-[3px] border-ink bg-white/95 p-2.5 shadow-pop ${mine ? 'sm:p-3' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-base leading-tight font-black sm:text-lg">{mon.name}</span>
        {mon.name !== mon.species && (
          <span className="truncate text-[11px] font-semibold text-ink/45">{mon.species}</span>
        )}
        <span className="ml-auto shrink-0 font-mono text-[11px] font-bold text-ink/50">
          Lv {mon.level}
          {mon.gender === 'M' && <span className="ml-1 text-[#2563eb]">♂</span>}
          {mon.gender === 'F' && <span className="ml-1 text-dex">♀</span>}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1">
        {mon.terastallized ? (
          <span className="inline-flex items-center gap-1">
            <span className="font-pixel text-[7px] text-ink/45">TERA</span>
            <TypeBadge type={mon.terastallized} size="xs" />
          </span>
        ) : (
          p?.types.map((t) => <TypeBadge key={t} type={t} size="xs" />)
        )}
        {status && (
          <span
            className="rounded-md border-2 border-ink px-1.5 py-0.5 text-[9px] font-black tracking-wide text-ink"
            style={{ background: status.bg }}
          >
            {status.label}
          </span>
        )}
        {mon.fainted && (
          <span className="rounded-md border-2 border-ink bg-ink px-1.5 py-0.5 text-[9px] font-black text-white">
            FAINTED
          </span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-3.5 min-w-0 flex-1 overflow-hidden rounded-full border-2 border-ink bg-ink/10">
          <div
            className={`h-full rounded-full ${animations ? 'transition-all duration-500' : ''}`}
            style={{ width: `${mon.fainted ? 0 : pct}%`, background: hpColor(pct) }}
          />
        </div>
        <span className="w-20 shrink-0 text-right font-mono text-[11px] font-bold text-ink/60">
          {mon.fainted ? 'Fainted' : mon.hpKnown && mon.maxhp > 0 ? `${Math.round(mon.hp)}/${mon.maxhp}` : 'HP —'}
        </span>
      </div>
    </div>
  );
}

function BenchRow({ label, mons }: { label: string; mons: BattleMon[] }) {
  return (
    <div className="flex items-center gap-2">
      <span className="hidden w-16 shrink-0 text-[10px] font-bold tracking-wide text-ink/45 uppercase sm:block">
        {label}
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-6 gap-1.5">
        {Array.from({ length: 6 }, (_, i) => {
          const mon = mons[i];
          if (!mon) {
            return <div key={i} className="h-[42px] rounded-lg border-2 border-dashed border-ink/15" />;
          }
          const p = getPokemon(mon.species);
          const pct = mon.hpKnown && mon.maxhp > 0 ? Math.max(0, Math.min(100, (mon.hp / mon.maxhp) * 100)) : null;
          const title = `${mon.name}${mon.hpKnown && mon.maxhp > 0 ? ` · ${mon.hp}/${mon.maxhp} HP` : ''}${
            mon.fainted ? ' · fainted' : mon.active ? ' · active' : ''
          }`;
          return (
            <div
              key={`${mon.key}-${i}`}
              title={title}
              className={`relative flex h-[42px] items-center justify-center overflow-hidden rounded-lg border-2 border-ink transition ${
                mon.active && !mon.fainted ? 'bg-gold' : 'bg-cream'
              } ${mon.fainted ? 'opacity-40 grayscale' : ''}`}
            >
              {p ? (
                <Sprite
                  src={mon.shiny ? p.sprites.shiny : p.sprites.front}
                  fallback={p.sprites.artwork}
                  alt={mon.species}
                  className={`pointer-events-none size-8 object-contain ${
                    mon.fainted ? '' : ''
                  }`}
                />
              ) : (
                <span className="font-pixel text-[8px]">?</span>
              )}
              {mon.fainted && (
                <span className="absolute inset-0 grid place-items-center bg-white/30 font-pixel text-[7px] text-dex">
                  FNT
                </span>
              )}
              {pct !== null && !mon.fainted && (
                <span className="absolute right-0 bottom-0 left-0 h-1 overflow-hidden bg-ink/25">
                  <span
                    className="block h-full"
                    style={{ width: `${pct}%`, background: hpColor(pct) }}
                  />
                </span>
              )}
              {mon.active && !mon.fainted && (
                <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-ink bg-dex" />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const LOG_STYLE: Record<LogKind, string> = {
  turn: 'mt-2.5 mb-1 text-center font-pixel text-[8px] text-ink/55 first:mt-0',
  move: 'font-bold',
  info: '',
  good: 'font-bold text-[#1d6b2c]',
  bad: 'font-bold text-dex',
  tera: 'font-bold text-[#6d28d9]',
  win: 'mt-2 text-center text-base font-black',
};

function resultTitle(outcome: 'win' | 'lose' | 'tie'): string {
  if (outcome === 'win') return 'You win!';
  if (outcome === 'lose') return 'You lose…';
  return 'It’s a tie!';
}

function MoveButton({
  index,
  moveId,
  name,
  pp,
  maxpp,
  disabled,
  onClick,
}: {
  index: number;
  moveId: string;
  name: string;
  pp: number;
  maxpp: number;
  disabled: boolean;
  onClick: () => void;
}) {
  const data = getMove(moveId);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={data?.shortDesc}
      className={`group flex min-w-0 flex-col gap-1 rounded-xl border-[3px] border-ink p-2.5 text-left transition ${
        disabled
          ? 'cursor-not-allowed bg-cream/70 opacity-45'
          : 'cursor-pointer bg-white hover:-translate-y-0.5 hover:bg-cream hover:shadow-pop'
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        {data ? (
          <TypeBadge type={data.type} size="xs" />
        ) : (
          <span className="rounded-md border-2 border-ink bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white">?</span>
        )}
        <span className="font-mono text-[11px] font-bold text-ink/50">
          {pp}/{maxpp} PP
        </span>
      </span>
      <span className="truncate text-sm leading-tight font-extrabold sm:text-base">{name}</span>
      <span className="truncate text-[11px] font-semibold text-ink/50">
        {index + 1}. {data ? `${data.category}${data.basePower ? ` · ${data.basePower} BP` : ''}` : 'Move'}
      </span>
    </button>
  );
}

export function BattleView({
  state,
  seat,
  spectating = false,
  players = {},
  chat = [],
  chatConnected = false,
  onChat,
  timer = DEFAULT_TIMER_STATE,
  onStartTimer,
  oppConnected,
  rematchVotes,
  animations,
  fxQueue,
  onChoose,
  onForfeit,
  onRematch,
  onLobby,
}: BattleViewProps) {
  const { banner, sideFx } = useBattleFx(fxQueue, animations, state.battleId);
  const mySide: SideId = state.mySide ?? seat ?? 'p1';
  const foeSide: SideId = mySide === 'p1' ? 'p2' : 'p1';
  const sideName = (side: SideId): string =>
    state.playerNames[side] ||
    state.sides[side].name ||
    players[side] ||
    (side === 'p1' ? 'Player 1' : 'Player 2');
  const myMons = state.sides[mySide].mons;
  const foeMons = state.sides[foeSide].mons;
  const myActive = myMons.find((m) => m.active) ?? myMons.find((m) => !m.fainted) ?? myMons[0];
  const foeActive = foeMons.find((m) => m.active);
  const opponentName = sideName(foeSide);
  const outcome = battleOutcome(state);

  const [sent, setSent] = useState<{ battleId: number; nonce: number } | null>(null);
  const [teraNonce, setTeraNonce] = useState<number | null>(null);
  const [switchNonce, setSwitchNonce] = useState<number | null>(null);
  const [copiedLog, setCopiedLog] = useState(false);
  const [chatText, setChatText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  const chatBoxRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.log.length, state.battleId]);

  useEffect(() => {
    const el = chatBoxRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  useEffect(
    () => () => {
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const request = state.request;
  const awaiting =
    !!request && sent !== null && sent.battleId === state.battleId && sent.nonce === state.requestNonce;
  const choose = (choice: string) => {
    if (!request || awaiting) return;
    setSent({ battleId: state.battleId, nonce: state.requestNonce });
    onChoose(choice);
  };

  const activeReq = request?.active?.[0];
  const canTera = activeReq?.canTerastallize;
  const teraOn = !!canTera && teraNonce === state.requestNonce;
  const switchOpen = !!request && !request.forceSwitch?.[0] && switchNonce === state.requestNonce;

  const chooseLead = (leadIndex: number) => {
    choose(buildTeamChoice(leadIndex, myMons.length));
  };

  // Showdown-style keyboard shortcuts: 1–4 picks a move, 1–6 picks a lead/switch,
  // T toggles Terastallize and S opens the switch panel. Ignored while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (spectating || state.finished || !request || awaiting || e.repeat) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (request.teamPreview) {
        const idx = '123456'.indexOf(e.key);
        if (idx >= 0 && myMons[idx]) {
          e.preventDefault();
          chooseLead(idx);
        }
        return;
      }
      if (request.forceSwitch?.[0]) {
        const idx = '123456'.indexOf(e.key);
        const mon = idx >= 0 ? myMons[idx] : undefined;
        if (mon && !mon.fainted && !mon.active) {
          e.preventDefault();
          choose(buildSwitchChoice(idx));
        }
        return;
      }
      if (!activeReq) return;
      if (e.key.toLowerCase() === 't' && canTera) {
        e.preventDefault();
        setTeraNonce(teraOn ? null : state.requestNonce);
        return;
      }
      if (e.key.toLowerCase() === 's' && !activeReq.trapped) {
        e.preventDefault();
        setSwitchNonce(switchOpen ? null : state.requestNonce);
        return;
      }
      const idx = '1234'.indexOf(e.key);
      const move = idx >= 0 ? activeReq.moves[idx] : undefined;
      if (move && !move.disabled) {
        e.preventDefault();
        choose(buildMoveChoice(idx, teraOn));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const copyLog = async () => {
    const text = [
      `pokemon.js battle — ${sideName('p1')} vs ${sideName('p2')}`,
      state.turn ? `Turn ${state.turn}` : 'Team preview',
      '',
      ...state.log.map((entry) => entry.text),
    ].join('\n');
    if (await copyText(text)) {
      setCopiedLog(true);
      if (copyTimerRef.current != null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedLog(false), 1600);
    }
  };

  let controls: React.ReactNode;
  if (outcome) {
    const winnerName =
      state.winnerSeat === 'p1'
        ? sideName('p1')
        : state.winnerSeat === 'p2'
          ? sideName('p2')
          : '';
    let detail = '';
    if (state.finishedReason === 'forfeit') {
      if (spectating) {
        detail = state.forfeitedBy ? `${sideName(state.forfeitedBy)} forfeited the battle.` : 'The battle ended by forfeit.';
      } else {
        detail = state.forfeitedBy === mySide ? 'You forfeited the battle.' : `${opponentName} forfeited the battle.`;
      }
    } else if (state.finishedReason === 'timeout') {
      if (spectating) {
        detail = state.timedOutBy ? `${sideName(state.timedOutBy)} ran out of time.` : 'A trainer ran out of time.';
      } else {
        detail = state.timedOutBy === mySide ? 'You ran out of time.' : `${opponentName} ran out of time.`;
      }
    } else if (state.finishedReason === 'tie') {
      detail = 'Both trainers are still standing.';
    } else if (state.finishedReason === 'error') {
      detail = 'The battle ended early because of an engine error.';
    } else if (winnerName) {
      detail = `${winnerName} wins the battle!`;
    }
    const youVoted = !spectating && rematchVotes.includes(seat as SideId);
    const oppVoted = !spectating && seat != null && rematchVotes.includes(seat === 'p1' ? 'p2' : 'p1');
    const title =
      spectating && battleOutcome(state) === 'tie'
        ? 'It’s a tie!'
        : spectating && winnerName
          ? `${winnerName} wins!`
          : resultTitle(outcome);
    controls = (
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <div
          className={`grid size-16 place-items-center rounded-2xl border-[3px] border-ink shadow-pop ${
            outcome === 'win' ? 'bg-gold' : outcome === 'lose' ? 'bg-[#ff9a9a]' : 'bg-screen'
          }`}
        >
          {outcome === 'win' ? <Trophy size={30} /> : outcome === 'lose' ? <X size={30} /> : <Swords size={30} />}
        </div>
        <div>
          <h3 className="text-3xl font-black">{title}</h3>
          <p className="mt-1 text-sm font-semibold text-ink/60">{detail}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {!spectating && (
            <button
              type="button"
              className="btn bg-gold"
              onClick={onRematch}
              disabled={youVoted}
              title={youVoted ? 'Waiting for your opponent to accept' : undefined}
            >
              <RefreshCw size={16} />
              {youVoted ? 'Rematch sent' : oppVoted ? 'Accept rematch' : 'Rematch'}
            </button>
          )}
          <button type="button" className={spectating ? 'btn bg-gold' : 'btn bg-white'} onClick={onLobby}>
            Back to lobby
          </button>
        </div>
        {youVoted && !oppVoted && (
          <p className="text-xs font-semibold text-ink/50">Waiting for {opponentName} to accept a rematch…</p>
        )}
        {oppVoted && !youVoted && (
          <p className="text-xs font-bold text-dex">{opponentName} wants a rematch!</p>
        )}
      </div>
    );
  } else if (spectating) {
    controls = (
      <div className="flex flex-col items-center gap-2 py-5 text-center">
        <div className="flex items-center gap-2 rounded-xl border-2 border-ink bg-gold px-3 py-1 font-pixel text-[9px]">
          <Swords size={14} /> WATCHING LIVE
        </div>
        <h3 className="text-xl font-black">
          {state.turn ? `Turn ${state.turn} in progress` : 'Team preview in progress'}
        </h3>
        <p className="max-w-sm text-sm font-medium text-ink/55">
          You’re watching {sideName('p1')} vs {sideName('p2')}. The field and battle log update live for both trainers —
          chat with the room below.
        </p>
      </div>
    );
  } else if (request?.teamPreview) {
    controls = (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-pixel text-[10px]">CHOOSE YOUR LEAD</h3>
          <span className="text-[11px] font-bold text-ink/50">Team preview · pick who goes out first · keys 1–6</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {myMons.map((mon, i) => {
            const p = getPokemon(mon.species);
            return (
              <button
                key={`${mon.key}-${i}`}
                type="button"
                disabled={awaiting}
                onClick={() => chooseLead(i)}
                className="flex cursor-pointer items-center gap-2 rounded-xl border-[3px] border-ink bg-white px-2 py-2 text-left transition hover:-translate-y-0.5 hover:bg-gold/45 hover:shadow-pop disabled:cursor-not-allowed disabled:opacity-50"
              >
                {p ? (
                  <Sprite
                    src={mon.shiny ? p.sprites.shiny : p.sprites.front}
                    fallback={p.sprites.artwork}
                    alt={mon.species}
                    className="pointer-events-none size-10 shrink-0 object-contain"
                  />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center font-pixel text-[8px]">?</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold">{mon.name}</span>
                  <span className="mt-0.5 flex flex-wrap gap-0.5">
                    {p?.types.map((t) => (
                      <TypeBadge key={t} type={t} size="xs" />
                    ))}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {awaiting && (
          <p className="mt-3 text-center text-sm font-bold text-ink/55">Lead sent. Waiting for {opponentName}…</p>
        )}
      </div>
    );
  } else if (request?.forceSwitch?.[0]) {
    controls = (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-pixel text-[10px]">CHOOSE YOUR NEXT POKéMON</h3>
          <span className="text-[11px] font-bold text-ink/50">
            {myMons.filter((m) => !m.fainted).length} still able to battle · keys 1–6
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {myMons.map((mon, i) => {
            const p = getPokemon(mon.species);
            const canSwitch = !mon.fainted && !mon.active && !awaiting;
            return (
              <button
                key={`${mon.key}-${i}`}
                type="button"
                disabled={!canSwitch}
                onClick={() => choose(buildSwitchChoice(i))}
                className={`flex items-center gap-2 rounded-xl border-[3px] border-ink px-2 py-2 text-left transition ${
                  canSwitch
                    ? 'cursor-pointer bg-white hover:-translate-y-0.5 hover:bg-gold/45 hover:shadow-pop'
                    : 'cursor-not-allowed bg-cream opacity-45'
                }`}
              >
                {p ? (
                  <Sprite
                    src={mon.shiny ? p.sprites.shiny : p.sprites.front}
                    fallback={p.sprites.artwork}
                    alt={mon.species}
                    className="pointer-events-none size-10 shrink-0 object-contain"
                  />
                ) : (
                  <span className="grid size-10 shrink-0 place-items-center font-pixel text-[8px]">?</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold">{mon.name}</span>
                  <span className="block text-[11px] font-semibold text-ink/55">
                    {mon.fainted ? 'Fainted' : mon.active ? 'Active' : `${Math.round(mon.hp)}/${mon.maxhp} HP`}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {awaiting && <p className="mt-3 text-center text-sm font-bold text-ink/55">Switch sent. Waiting for {opponentName}…</p>}
      </div>
    );
  } else if (request && activeReq) {
    controls = (
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-pixel text-[10px]">YOUR MOVE</h3>
          <span className="text-[11px] font-bold text-ink/50">
            Turn {state.turn} · {myActive?.name ?? 'Active'}
            {awaiting && ' · choice sent'}
          </span>
        </div>

        {state.error && !awaiting && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border-2 border-ink bg-gold/40 px-3 py-2 text-xs font-bold">
            <TriangleExclamationPoint size={15} className="mt-0.5 shrink-0 text-dex" /> {state.error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {activeReq.moves.map((mv, i) => {
            const data = getMove(mv.move) ?? getMove(mv.id);
            return (
              <MoveButton
                key={`${mv.id}-${i}`}
                index={i}
                moveId={mv.move || mv.id}
                name={data?.name ?? mv.move}
                pp={mv.pp}
                maxpp={mv.maxpp}
                disabled={awaiting || !!mv.disabled}
                onClick={() => choose(buildMoveChoice(i, teraOn))}
              />
            );
          })}
        </div>

        {canTera && (
          <button
            type="button"
            onClick={() => setTeraNonce(teraOn ? null : state.requestNonce)}
            disabled={awaiting}
            aria-pressed={teraOn}
            className={`mt-2 flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border-[3px] border-ink px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
              teraOn ? 'bg-gold shadow-pop' : 'bg-white hover:bg-gold/30'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2 text-sm font-extrabold">
              <Sparkles size={15} className="shrink-0 text-dex" />
              Terastallize
              <TypeBadge type={canTera} size="xs" />
            </span>
            <span className="shrink-0 font-pixel text-[8px]">{teraOn ? 'ON' : 'OFF'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setSwitchNonce(switchOpen ? null : state.requestNonce)}
          disabled={awaiting || !!activeReq.trapped}
          title={activeReq.trapped ? 'Your Pokémon is trapped and can’t switch!' : undefined}
          className="btn mt-2 w-full bg-white py-1.5 text-sm"
        >
          <RefreshCw size={15} /> {switchOpen ? 'Hide switches' : 'Switch Pokémon'}
        </button>
        {activeReq.trapped && (
          <p className="mt-1.5 text-center text-xs font-bold text-dex">Your Pokémon is trapped and can’t switch!</p>
        )}

        {switchOpen && (
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {myMons.map((mon, i) => {
              const p = getPokemon(mon.species);
              const canSwitch = !mon.fainted && !mon.active && !awaiting && !activeReq.trapped;
              return (
                <button
                  key={`${mon.key}-${i}`}
                  type="button"
                  disabled={!canSwitch}
                  onClick={() => choose(buildSwitchChoice(i))}
                  className={`flex items-center gap-2 rounded-xl border-[3px] border-ink px-2 py-1.5 text-left transition ${
                    canSwitch
                      ? 'cursor-pointer bg-white hover:-translate-y-0.5 hover:bg-gold/45 hover:shadow-pop'
                      : 'cursor-not-allowed bg-cream opacity-45'
                  }`}
                >
                  {p ? (
                    <Sprite
                      src={mon.shiny ? p.sprites.shiny : p.sprites.front}
                      fallback={p.sprites.artwork}
                      alt={mon.species}
                      className="pointer-events-none size-9 shrink-0 object-contain"
                    />
                  ) : (
                    <span className="grid size-9 shrink-0 place-items-center font-pixel text-[8px]">?</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-extrabold">{mon.name}</span>
                    <span className="block text-[10px] font-semibold text-ink/55">
                      {mon.fainted ? 'Fainted' : mon.active ? 'Active' : `${Math.round(mon.hp)}/${mon.maxhp} HP`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {awaiting && (
          <p className="mt-3 text-center text-xs font-bold text-ink/50">
            Waiting for {opponentName} to choose…
          </p>
        )}
        {!awaiting && (
          <p className="mt-2 text-center text-[10px] font-semibold text-ink/35">
            Keys: 1–{activeReq.moves.length} moves{canTera ? ' · T Tera' : ''}
            {!activeReq.trapped ? ' · S switch' : ''}
          </p>
        )}
      </div>
    );
  } else {
    controls = (
      <div className="flex flex-col items-center gap-2 py-5 text-center">
        <div className="flex gap-1.5">
          <span className="size-2.5 animate-bounce rounded-full bg-dex [animation-delay:-0.3s]" />
          <span className="size-2.5 animate-bounce rounded-full bg-dex [animation-delay:-0.15s]" />
          <span className="size-2.5 animate-bounce rounded-full bg-dex" />
        </div>
        <h3 className="text-xl font-black">
          {oppConnected ? `Waiting for ${opponentName}…` : `${opponentName} disconnected`}
        </h3>
        <p className="text-sm font-medium text-ink/55">
          {oppConnected ? 'Their move will appear here as soon as they choose.' : 'We’ll keep their seat open so they can reconnect.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!spectating && !oppConnected && !state.finished && (
        <div className="flex items-start gap-2 rounded-2xl border-[3px] border-ink bg-gold px-3 py-2 text-sm font-bold">
          <TriangleExclamationPoint size={17} className="mt-0.5 shrink-0 text-dex" />
          {opponentName} disconnected. Waiting for them to reconnect — their seat is being held.
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start">
        <div className="min-w-0 space-y-4">
          {/* field */}
          <div className="card overflow-hidden">
            <div className="relative overflow-hidden border-b-[3px] border-ink bg-[#ffe9a8] p-4 sm:p-5">
              <div
                className="pointer-events-none absolute inset-0 opacity-50"
                style={{
                  backgroundImage: 'radial-gradient(rgba(22,22,29,.2) 1px, transparent 1px)',
                  backgroundSize: '16px 16px',
                }}
              />
              <div className="relative space-y-5 sm:space-y-6">
                <FxBanner fx={banner} />
                <div className="flex items-center justify-between gap-3 sm:gap-5">
                  <div className="min-w-0 flex-1">
                    <ActiveInfo
                      mon={foeActive}
                      side={foeSide}
                      mySide={mySide}
                      animations={animations}
                      placeholder={
                        spectating
                          ? `Waiting for ${sideName(foeSide)}’s lead…`
                          : oppConnected
                            ? 'Waiting for opponent’s lead…'
                            : 'Opponent is away…'
                      }
                    />
                  </div>
                  <MonSprite
                    mon={foeActive}
                    side={foeSide}
                    mySide={mySide}
                    animations={animations}
                    fx={sideFx[foeSide]}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 sm:gap-5">
                  <MonSprite
                    mon={myActive}
                    side={mySide}
                    mySide={mySide}
                    animations={animations}
                    fx={sideFx[mySide]}
                  />
                  <div className="min-w-0 flex-1">
                    <ActiveInfo
                      mon={myActive}
                      side={mySide}
                      mySide={mySide}
                      animations={animations}
                      placeholder={spectating ? `Waiting for ${sideName(mySide)}’s lead…` : 'Choose your lead below…'}
                    />
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-2 bg-white p-3">
              <BenchRow label={spectating ? `${sideName(mySide)}’s team` : 'Your team'} mons={myMons} />
              <BenchRow label={spectating ? `${sideName(foeSide)}’s team` : 'Foe’s team'} mons={foeMons} />
            </div>
          </div>

          {/* controls */}
          <div className="card p-4 sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <span className="font-pixel text-[9px] text-ink/45">
                {outcome ? 'RESULT' : spectating ? 'SPECTATING' : 'BATTLE'}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {timer.enabled && !state.finished && (
                  <div
                    className="flex items-center gap-1 rounded-lg border-2 border-ink bg-white px-2 py-1 font-mono text-[11px] font-bold"
                    aria-label="Battle timer"
                  >
                    <Clock size={13} className="shrink-0 text-dex" />
                    <span className={timer.running[mySide] ? 'text-dex' : 'text-ink/55'}>
                      <span className="mr-1 max-w-[64px] truncate align-bottom font-sans text-[9px] font-extrabold tracking-wide text-ink/45 uppercase">
                        {spectating ? sideName(mySide) : 'You'}
                      </span>
                      {formatBattleTime(timer.remaining[mySide])}
                    </span>
                    <span className="text-ink/25">·</span>
                    <span className={timer.running[foeSide] ? 'text-dex' : 'text-ink/55'}>
                      <span className="mr-1 max-w-[64px] truncate align-bottom font-sans text-[9px] font-extrabold tracking-wide text-ink/45 uppercase">
                        {spectating ? sideName(foeSide) : 'Foe'}
                      </span>
                      {formatBattleTime(timer.remaining[foeSide])}
                    </span>
                  </div>
                )}
                {!outcome && !spectating && onStartTimer && !timer.enabled && (
                  <button
                    type="button"
                    onClick={onStartTimer}
                    title={`Start the battle timer: ${formatBattleTime(timer.baseMs)} each, +${Math.round(
                      timer.bonusMs / 1000,
                    )}s per decision. It cannot be stopped once started.`}
                    className="flex cursor-pointer items-center gap-1 rounded-lg border-2 border-ink bg-white px-2 py-0.5 text-[11px] font-bold text-ink transition hover:bg-gold"
                  >
                    <Clock size={13} /> Start timer
                  </button>
                )}
                {!outcome && !spectating && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm('Forfeit this battle?')) onForfeit();
                    }}
                    className="cursor-pointer rounded-lg border-2 border-ink bg-white px-2 py-0.5 text-[11px] font-bold text-dex transition hover:bg-dex hover:text-white"
                  >
                    Forfeit
                  </button>
                )}
              </div>
            </div>
            {controls}
          </div>
        </div>

        {/* log + room chat */}
        <div className="card min-w-0 overflow-hidden lg:sticky lg:top-20">
          <div className="flex items-center justify-between gap-2 border-b-[3px] border-ink bg-ink px-3 py-2 text-white">
            <span className="font-pixel text-[9px] text-gold">BATTLE LOG</span>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold text-white/55">
                {state.turn ? `Turn ${state.turn}` : 'Team preview'}
              </span>
              <button
                type="button"
                onClick={copyLog}
                aria-label="Copy battle log"
                title={copiedLog ? 'Battle log copied' : 'Copy battle log'}
                className="grid size-6 cursor-pointer place-items-center rounded-md border-2 border-white/25 bg-white/10 text-white transition hover:bg-gold hover:text-ink"
              >
                {copiedLog ? <Check size={12} /> : <Copy size={12} />}
              </button>
            </div>
          </div>
          <div
            ref={logRef}
            className="scanlines h-[260px] overflow-y-auto overscroll-contain bg-screen p-3 font-mono text-[12px] leading-relaxed lg:h-[340px]"
            aria-label="Battle log"
          >
            {state.log.length === 0 && <p className="text-ink/50">The battle log appears here.</p>}
            {state.log.map((entry) => (
              <p key={entry.id} className={`break-words ${LOG_STYLE[entry.kind]}`}>
                {entry.text}
              </p>
            ))}
          </div>
          <div className="border-t-[3px] border-ink bg-cream/70">
            <div className="flex items-center justify-between gap-2 px-3 pt-2">
              <span className="font-pixel text-[8px] text-ink/50">ROOM CHAT</span>
              <span className="text-[10px] font-semibold text-ink/40">
                {spectating ? 'Spectator chat' : 'Players and spectators'}
              </span>
            </div>
            <div
              ref={chatBoxRef}
              className="h-[104px] space-y-1 overflow-y-auto overscroll-contain px-3 py-1.5 text-[11px] leading-snug"
              aria-label="Room chat messages"
              aria-live="polite"
            >
              {chat.length === 0 && <p className="text-ink/40">No messages yet. Say hello!</p>}
              {chat.map((entry) => (
                <p key={entry.id} className="break-words">
                  <span
                    className={`font-extrabold ${
                      entry.spectator
                        ? 'text-[#6d28d9]'
                        : !spectating && entry.seat === mySide
                          ? 'text-dex'
                          : 'text-[#1d6b2c]'
                    }`}
                  >
                    {entry.name}
                    {entry.spectator ? ' (spec)' : ''}:
                  </span>{' '}
                  <span className="font-medium text-ink/80">{entry.message}</span>
                </p>
              ))}
            </div>
            <form
              className="flex gap-1.5 border-t-2 border-ink/10 p-2"
              onSubmit={(e) => {
                e.preventDefault();
                const text = chatText.trim();
                if (!text || !onChat) return;
                onChat(text);
                setChatText('');
              }}
            >
              <input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                maxLength={300}
                disabled={!chatConnected || !onChat}
                placeholder={chatConnected ? 'Message the room…' : 'Reconnecting…'}
                aria-label="Chat message"
                className="input min-w-0 flex-1 py-1 text-xs"
                autoComplete="off"
              />
              <button
                type="submit"
                disabled={!chatConnected || !chatText.trim() || !onChat}
                className="btn shrink-0 bg-gold px-2.5 py-1 text-xs text-ink disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Send chat message"
              >
                <Send size={13} />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
