import { exportTeam, parseTeam, randomTeam, type PokemonSet } from '@hum2a/pokemon.js';
import { ArrowLeft, Check, Copy, Dices, Sparkles, Swords, TriangleExclamationPoint, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { copyText, loadBuilderState, type SavedTeam } from '../teambuilder/model';
import { useEscape } from '../teambuilder/pickers';
import { BattleView } from './BattleView';
import {
  addNotice,
  applyChunk,
  applyOver,
  initialBattleState,
  parseBattleFx,
  type BattleFxEvent,
  type BattleState,
  type OverResult,
  type SideId,
} from './protocol';
import {
  clearPending,
  getBattleToken,
  readAnimationsEnabled,
  readBattleName,
  readPending,
  saveAnimationsEnabled,
  saveBattleName,
  savePending,
  validateTeamSets,
  type PendingJoin,
} from './shared';
import { TeamSprites } from './TeamSprites';

interface ServerMsg {
  type?: string;
  code?: string;
  seat?: string;
  you?: string;
  opponent?: string | null;
  opponentConnected?: boolean;
  started?: boolean;
  finished?: boolean;
  result?: OverResult | null;
  transcript?: string;
  awaiting?: boolean;
  rematchVotes?: string[];
  data?: string;
  name?: string;
  reconnected?: boolean;
  votes?: string[];
  message?: string;
  fatal?: boolean;
}

function asSeat(value: unknown): SideId | null {
  return value === 'p1' || value === 'p2' ? value : null;
}

function seatsFrom(values: unknown): SideId[] {
  if (!Array.isArray(values)) return [];
  return values.map(asSeat).filter((v): v is SideId => v !== null);
}

export function BattleRoom({ code, onClose }: { code: string; onClose: () => void }) {
  const [joinInit] = useState(() => {
    const loaded = loadBuilderState().teams.filter((t) => t.sets.length > 0);
    let preselect = '';
    try {
      preselect = sessionStorage.getItem('pokemonjs.battle.preselect') ?? '';
      if (preselect) sessionStorage.removeItem('pokemonjs.battle.preselect');
    } catch {
      /* ignore */
    }
    let stored = '';
    try {
      stored = localStorage.getItem('pokemonjs.battle.teamId') ?? '';
    } catch {
      /* ignore */
    }
    const preferred = loaded.find((t) => t.id === preselect) ?? loaded.find((t) => t.id === stored) ?? loaded[0];
    return { teams: loaded, choice: preferred?.id ?? '__random__' };
  });

  const [pending, setPending] = useState<PendingJoin | null>(() => readPending(code));
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'>(
    () => (readPending(code) ? 'connecting' : 'idle'),
  );
  const [fatalError, setFatalError] = useState('');
  const [seat, setSeat] = useState<SideId | null>(null);
  const [youName, setYouName] = useState(() => readPending(code)?.name ?? '');
  const [oppName, setOppName] = useState<string | null>(null);
  const [oppConnected, setOppConnected] = useState(false);
  const [started, setStarted] = useState(false);
  const [battle, setBattle] = useState<BattleState>(() => initialBattleState(null));
  const [rematchVotes, setRematchVotes] = useState<SideId[]>([]);
  const [copied, setCopied] = useState(false);
  const [animations, setAnimations] = useState(readAnimationsEnabled);
  const [fxQueue, setFxQueue] = useState<BattleFxEvent[]>([]);

  const [guestName, setGuestName] = useState(readBattleName);
  const [teamChoice, setTeamChoice] = useState(joinInit.choice);
  const [joinError, setJoinError] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const seatRef = useRef<SideId | null>(null);
  const copyTimer = useRef<number | null>(null);
  const animationsRef = useRef(animations);
  const fxIdRef = useRef(0);

  const teams: SavedTeam[] = joinInit.teams;
  const chosenTeam = teams.find((t) => t.id === teamChoice) ?? null;
  const pendingSets = useMemo<PokemonSet[]>(() => (pending ? parseTeam(pending.team) : []), [pending]);
  const shareUrl = `${location.origin}${location.pathname}#/battle/${code}`;

  useEffect(
    () => () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  useEscape(() => {
    if (!started || battle.finished) onClose();
  });

  // Socket lifecycle + reconnect with backoff.
  useEffect(() => {
    if (!pending) return;

    let disposed = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempts = 0;
    let fatal = false;

    const handleMessage = (msg: ServerMsg) => {
      switch (msg.type) {
        case 'joined': {
          const mySeat = asSeat(msg.seat) ?? 'p1';
          seatRef.current = mySeat;
          setFxQueue([]);
          setSeat(mySeat);
          setStatus('connected');
          if (typeof msg.you === 'string' && msg.you) setYouName(msg.you);
          if (typeof msg.opponent === 'string') setOppName(msg.opponent);
          else if (msg.opponent === null) setOppName(null);
          setOppConnected(!!msg.opponentConnected);
          setRematchVotes(seatsFrom(msg.rematchVotes));
          const began = !!(msg.started || msg.transcript || msg.finished);
          setStarted(began);
          if (typeof msg.transcript === 'string' && msg.transcript) {
            setBattle((prev) => {
              let st = initialBattleState(mySeat, prev.battleId + 1);
              st = applyChunk(st, msg.transcript as string);
              if (msg.started && !msg.finished && msg.awaiting === false) {
                st = applyChunk(st, '|request|{"wait":true}');
              }
              if (msg.finished && msg.result) st = applyOver(st, msg.result);
              return st;
            });
          } else if (msg.finished && msg.result) {
            setBattle((prev) => {
              let st = initialBattleState(mySeat, prev.battleId + 1);
              st = applyOver(st, msg.result as OverResult);
              return st;
            });
          }
          break;
        }
        case 'restart': {
          setStarted(true);
          setRematchVotes([]);
          setFxQueue([]);
          setBattle((prev) => initialBattleState(seatRef.current ?? prev.mySide, prev.battleId + 1));
          break;
        }
        case 'chunk': {
          if (typeof msg.data === 'string') {
            const data = msg.data as string;
            if (animationsRef.current) {
              const raw = parseBattleFx(data);
              if (raw.length) {
                const events: BattleFxEvent[] = raw.map((fx) => ({ ...fx, id: ++fxIdRef.current }));
                setFxQueue((prev) => [...prev, ...events].slice(-32));
              }
            }
            setStarted(true);
            setBattle((prev) => applyChunk(prev, data));
          }
          break;
        }
        case 'over': {
          if (msg.result) {
            setBattle((prev) => applyOver(prev, msg.result as OverResult));
          }
          break;
        }
        case 'opponent-joined': {
          setOppConnected(true);
          if (typeof msg.name === 'string' && msg.name) setOppName(msg.name);
          if (msg.reconnected) {
            setBattle((prev) => addNotice(prev, 'info', `${msg.name ?? 'Opponent'} reconnected.`));
          }
          break;
        }
        case 'opponent-left': {
          setOppConnected(false);
          break;
        }
        case 'rematch-waiting': {
          setRematchVotes(seatsFrom(msg.votes));
          break;
        }
        case 'error': {
          const text = typeof msg.message === 'string' && msg.message ? msg.message : 'Something went wrong.';
          if (msg.fatal) {
            fatal = true;
            clearPending(code);
            setFatalError(text);
            setStatus('error');
            setPending(null);
            try {
              socket?.close();
            } catch {
              /* ignore */
            }
          } else {
            setBattle((prev) => addNotice(prev, 'info', `⚠ ${text}`));
          }
          break;
        }
        default:
          break;
      }
    };

    const scheduleReconnect = () => {
      if (disposed || fatal || reconnectTimer != null) return;
      attempts++;
      const delay = Math.min(5000, 500 + attempts * 500);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (disposed || fatal) return;
      if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      let next: WebSocket;
      try {
        next = new WebSocket(`${proto}//${location.host}/api/room?code=${encodeURIComponent(code)}`);
      } catch {
        setStatus('reconnecting');
        scheduleReconnect();
        return;
      }
      socket = next;
      wsRef.current = next;
      if (attempts === 0) setStatus((s) => (s === 'connected' ? 'connected' : 'connecting'));
      next.onopen = () => {
        if (disposed || socket !== next) return;
        attempts = 0;
        try {
          next.send(JSON.stringify({ type: 'join', token: pending.token, name: pending.name, team: pending.team }));
        } catch {
          /* ignore */
        }
      };
      next.onmessage = (ev) => {
        if (disposed || socket !== next) return;
        let msg: ServerMsg;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMsg;
        } catch {
          return;
        }
        handleMessage(msg);
      };
      next.onclose = () => {
        if (disposed || socket !== next) return;
        socket = null;
        if (wsRef.current === next) wsRef.current = null;
        if (fatal) return;
        setStatus('reconnecting');
        scheduleReconnect();
      };
      next.onerror = () => {
        /* onclose handles the retry */
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer != null) window.clearTimeout(reconnectTimer);
      const old = socket;
      socket = null;
      if (wsRef.current === old) wsRef.current = null;
      try {
        old?.close();
      } catch {
        /* ignore */
      }
    };
  }, [pending, code]);

  const send = (payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  };

  const copyLink = async () => {
    const ok = await copyText(shareUrl);
    if (!ok) return;
    setCopied(true);
    if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  };

  const toggleAnimations = () => {
    const next = !animations;
    animationsRef.current = next;
    setAnimations(next);
    saveAnimationsEnabled(next);
    if (!next) setFxQueue([]);
  };

  const goLobby = () => {
    clearPending(code);
    location.hash = '#/battle';
  };

  const handleBack = () => {
    if (started && !battle.finished) {
      if (!window.confirm('Leave this battle? Your opponent will be notified.')) return;
      send({ type: 'forfeit' });
    }
    onClose();
  };

  const joinFromForm = () => {
    const clean = (guestName.trim() || 'Trainer').slice(0, 20);
    let sets: PokemonSet[];
    if (teamChoice === '__random__') {
      sets = randomTeam();
    } else if (chosenTeam) {
      const error = validateTeamSets(chosenTeam.sets);
      if (error) {
        setJoinError(error);
        return;
      }
      sets = chosenTeam.sets;
    } else {
      setJoinError('Choose a team to bring.');
      return;
    }
    setGuestName(clean);
    saveBattleName(clean);
    try {
      if (chosenTeam) localStorage.setItem('pokemonjs.battle.teamId', chosenTeam.id);
    } catch {
      /* ignore */
    }
    const join: PendingJoin = { token: getBattleToken(), name: clean, team: exportTeam(sets) };
    savePending(code, join);
    setJoinError('');
    setFatalError('');
    setStatus('connecting');
    setPending(join);
  };

  const effectiveSeat = seat ?? battle.mySide ?? 'p1';
  const foeSeat: SideId = effectiveSeat === 'p1' ? 'p2' : 'p1';
  const displayYou = battle.playerNames[effectiveSeat] || youName || pending?.name || 'You';
  const displayOpp = battle.playerNames[foeSeat] || oppName || '';
  const chosenJoinSets =
    teamChoice === '__random__' ? null : chosenTeam?.sets ?? null;
  const joinTeamError =
    teamChoice === '__random__'
      ? null
      : chosenJoinSets
        ? validateTeamSets(chosenJoinSets)
        : 'Choose a team to bring.';

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-cream"
      role="dialog"
      aria-modal="true"
      aria-label="Online battle room"
    >
      <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-dex text-white">
        <div className="mx-auto flex h-[65px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-5 md:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Leave battle room"
              title="Leave battle room"
              className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border-[3px] border-ink bg-white text-ink shadow-pop transition hover:-translate-y-0.5 hover:bg-gold"
            >
              <ArrowLeft size={18} />
            </button>
            <div className="min-w-0">
              <p className="truncate font-pixel text-[8px] tracking-widest text-gold">
                ROOM {code}
                {status === 'reconnecting' ? ' · RECONNECTING' : status === 'connecting' ? ' · CONNECTING' : ''}
              </p>
              <h1 className="truncate text-lg leading-tight font-black sm:text-xl">
                {displayOpp ? `${displayYou} vs ${displayOpp}` : 'Private battle room'}
              </h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleAnimations}
              aria-pressed={animations}
              aria-label={animations ? 'Turn battle animations off' : 'Turn battle animations on'}
              title={animations ? 'Battle animations: on' : 'Battle animations: off'}
              className={`btn px-2.5 py-1.5 text-sm text-ink ${
                animations ? 'bg-gold' : 'bg-white'
              }`}
            >
              <Sparkles size={16} />
              <span className="hidden sm:inline">{animations ? 'Animations on' : 'Animations off'}</span>
            </button>
            <button
              type="button"
              onClick={copyLink}
              className="btn shrink-0 bg-white px-2.5 py-1.5 text-sm text-ink"
              title="Copy the room link"
              aria-label="Copy room link"
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              <span className="hidden sm:inline">{copied ? 'Link copied' : 'Copy link'}</span>
            </button>
          </div>
        </div>
      </header>

      {fatalError ? (
        <main className="mx-auto max-w-xl px-4 py-10 sm:px-5">
          <div className="card overflow-hidden text-center">
            <div className="scanlines border-b-[3px] border-ink bg-gold p-6">
              <div className="mx-auto grid size-16 place-items-center rounded-2xl border-[3px] border-ink bg-white shadow-pop">
                <TriangleExclamationPoint size={30} className="text-dex" />
              </div>
              <h2 className="mt-3 text-2xl font-black">Couldn’t join this room</h2>
            </div>
            <div className="space-y-4 p-5">
              <p className="font-semibold text-ink/70">{fatalError}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  className="btn bg-gold"
                  onClick={() => {
                    setFatalError('');
                    setStatus('idle');
                  }}
                >
                  Try another team
                </button>
                <button type="button" className="btn bg-white" onClick={goLobby}>
                  Back to lobby
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : !pending ? (
        <main className="mx-auto max-w-2xl px-4 py-6 sm:px-5 md:py-8">
          <div className="card overflow-hidden">
            <div className="border-b-[3px] border-ink bg-[#ffe9a8] p-5">
              <p className="font-pixel text-[9px] tracking-widest text-dex">PRIVATE ROOM · {code}</p>
              <h2 className="mt-1.5 text-2xl font-black sm:text-3xl">Join this battle</h2>
              <p className="mt-1.5 text-sm font-medium text-ink/65">
                Pick a trainer name and the team you want to bring. The battle starts as soon as you join.
              </p>
            </div>
            <div className="space-y-4 p-5">
              <div>
                <label htmlFor="join-name" className="mb-1 block font-pixel text-[8px] text-ink/45">
                  TRAINER NAME
                </label>
                <input
                  id="join-name"
                  className="input text-lg font-black"
                  value={guestName}
                  maxLength={20}
                  onChange={(e) => setGuestName(e.target.value)}
                  onBlur={() => saveBattleName(guestName)}
                  placeholder="Trainer"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="join-team" className="mb-1 block font-pixel text-[8px] text-ink/45">
                  YOUR TEAM
                </label>
                <select
                  id="join-team"
                  className="input text-base font-bold"
                  value={teamChoice}
                  onChange={(e) => {
                    setTeamChoice(e.target.value);
                    setJoinError('');
                  }}
                >
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name.trim() || 'Untitled team'} · {t.sets.length} Pokémon
                    </option>
                  ))}
                  <option value="__random__">Random team · 6 battle-ready Pokémon</option>
                </select>
                {chosenJoinSets ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3">
                    <TeamSprites sets={chosenJoinSets} size="size-10" />
                    <span className="text-xs font-semibold text-ink/55">
                      {joinTeamError ? '' : `${chosenJoinSets.length} Pokémon ready.`}
                    </span>
                  </div>
                ) : (
                  <p className="mt-2 text-xs font-semibold text-ink/55">
                    A fresh six-Pokémon random team is rolled for this battle.
                  </p>
                )}
                {(joinTeamError || joinError) && (
                  <p className="mt-2 flex items-start gap-1.5 text-xs font-bold text-dex">
                    <TriangleExclamationPoint size={14} className="mt-0.5 shrink-0" /> {joinError || joinTeamError}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <a href="#/teambuilder" className="text-xs font-bold text-dex underline">
                  Edit teams in the Teambuilder
                </a>
                <button
                  type="button"
                  className="btn bg-dex text-white"
                  onClick={joinFromForm}
                  disabled={!!joinTeamError && teamChoice !== '__random__'}
                >
                  <Swords size={16} /> Join battle
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : !started ? (
        <main className="mx-auto max-w-2xl px-4 py-6 sm:px-5 md:py-8">
          <div className="card overflow-hidden">
            <div className="scanlines border-b-[3px] border-ink bg-screen p-6 text-center">
              {status === 'reconnecting' ? (
                <div className="mx-auto grid size-16 place-items-center rounded-2xl border-[3px] border-ink bg-white shadow-pop">
                  <TriangleExclamationPoint size={28} className="text-dex" />
                </div>
              ) : (
                <div className="mx-auto grid size-16 place-items-center rounded-2xl border-[3px] border-ink bg-gold shadow-pop">
                  <Dices size={30} className="animate-spin [animation-duration:3s]" />
                </div>
              )}
              <h2 className="mt-3 text-2xl font-black sm:text-3xl">
                {status === 'reconnecting'
                  ? 'Reconnecting to the room…'
                  : status === 'connecting'
                    ? 'Connecting to the room…'
                    : oppConnected
                      ? 'Opponent joined — starting battle…'
                      : 'Waiting for an opponent…'}
              </h2>
              <p className="mt-1 font-semibold text-ink/65">
                {oppConnected
                  ? 'Get ready. The battle begins as soon as both trainers are set.'
                  : 'Share the room code or link below with a friend.'}
              </p>
            </div>
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="rounded-xl border-[3px] border-ink bg-white px-3 py-1.5 font-pixel text-xs tracking-widest">
                  {code}
                </span>
                <span className="rounded-xl border-[3px] border-ink bg-gold px-2.5 py-1.5 text-xs font-extrabold">
                  {youName || pending.name}
                </span>
                <span className="rounded-xl border-[3px] border-ink bg-white px-2.5 py-1.5 text-xs font-bold text-ink/60">
                  {pendingSets.length} Pokémon
                </span>
              </div>
              <TeamSprites sets={pendingSets} size="size-11" className="justify-center" />
              <div className="flex items-center gap-2">
                <input
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Room link"
                  className="input min-w-0 flex-1 font-mono text-xs"
                />
                <button type="button" className="btn shrink-0 bg-white px-3" onClick={copyLink}>
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-dashed border-ink/20 px-3 py-2 text-xs font-semibold text-ink/55">
                <span className="flex items-center gap-1.5">
                  <Users size={14} /> The battle starts as soon as a second trainer opens this link.
                </span>
                <button type="button" className="cursor-pointer font-bold text-dex underline" onClick={goLobby}>
                  Leave room
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-6xl px-4 py-5 sm:px-5 md:px-8 md:py-6">
          {status === 'reconnecting' && (
            <div className="mb-4 flex items-center gap-2 rounded-2xl border-[3px] border-ink bg-gold px-3 py-2 text-sm font-bold">
              <TriangleExclamationPoint size={17} className="shrink-0 text-dex" />
              Connection lost. Reconnecting to room {code}…
            </div>
          )}
          <BattleView
            state={battle}
            seat={effectiveSeat}
            oppConnected={oppConnected}
            rematchVotes={rematchVotes}
            animations={animations}
            fxQueue={fxQueue}
            onChoose={(choice) => send({ type: 'choice', choice })}
            onForfeit={() => send({ type: 'forfeit' })}
            onRematch={() => send({ type: 'rematch' })}
            onLobby={goLobby}
          />
        </main>
      )}
    </div>
  );
}
