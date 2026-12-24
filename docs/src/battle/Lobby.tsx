import { exportTeam, randomTeam, type PokemonSet } from '@hum2a/pokemon.js';
import { ArrowLeft, Dices, Eye, Swords, TriangleExclamationPoint, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadBuilderState, type SavedTeam } from '../teambuilder/model';
import { useEscape } from '../teambuilder/pickers';
import {
  cleanRoomCode,
  getBattleToken,
  makeRoomCode,
  readBattleName,
  saveBattleName,
  savePending,
  validateTeamSets,
} from './shared';
import { TeamSprites } from './TeamSprites';

interface MatchState {
  mode: 'random' | 'team';
  startedAt: number;
  sets: PokemonSet[];
}

interface LiveRoom {
  code: string;
  p1: string;
  p2: string;
  turn: number;
  phase: 'preview' | 'battle';
  spectators: number;
}

function parseLiveRooms(raw: unknown): LiveRoom[] {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { rooms?: unknown }).rooms)) return [];
  const out: LiveRoom[] = [];
  for (const item of (raw as { rooms: unknown[] }).rooms.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.code !== 'string' || !/^[A-Z0-9]{4,12}$/.test(r.code)) continue;
    out.push({
      code: r.code,
      p1: typeof r.p1 === 'string' && r.p1 ? r.p1.slice(0, 20) : 'Player 1',
      p2: typeof r.p2 === 'string' && r.p2 ? r.p2.slice(0, 20) : 'Player 2',
      turn: typeof r.turn === 'number' && Number.isFinite(r.turn) ? Math.max(0, r.turn) : 0,
      phase: r.phase === 'battle' ? 'battle' : 'preview',
      spectators: typeof r.spectators === 'number' && Number.isFinite(r.spectators) ? Math.max(0, r.spectators) : 0,
    });
  }
  return out;
}

export function BattleLobby({ onClose }: { onClose: () => void }) {
  useEscape(onClose);
  const [initial] = useState(() => {
    const loaded = loadBuilderState();
    let preselect = '';
    try {
      preselect = sessionStorage.getItem('pokemonjs.battle.preselect') ?? '';
      if (preselect) sessionStorage.removeItem('pokemonjs.battle.preselect');
    } catch {
      /* ignore */
    }
    const teams = loaded.teams.filter((t) => t.sets.length > 0);
    let stored = '';
    try {
      stored = localStorage.getItem('pokemonjs.battle.teamId') ?? '';
    } catch {
      /* ignore */
    }
    const preferred = teams.find((t) => t.id === preselect) ?? teams.find((t) => t.id === stored) ?? teams[0];
    return { teams, selectedId: preferred?.id ?? '' };
  });

  const [teams] = useState<SavedTeam[]>(initial.teams);
  const [selectedId, setSelectedId] = useState(initial.selectedId);
  const [name, setName] = useState(readBattleName);
  const [matching, setMatching] = useState<MatchState | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [matchError, setMatchError] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [liveRooms, setLiveRooms] = useState<LiveRoom[]>([]);
  const matchWs = useRef<WebSocket | null>(null);
  const matchData = useRef<{ name: string; team: string } | null>(null);

  const selectedTeam = useMemo(() => teams.find((t) => t.id === selectedId) ?? null, [teams, selectedId]);
  const teamError = selectedTeam ? validateTeamSets(selectedTeam.sets) : 'No saved team selected.';

  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const res = await fetch('/api/rooms', { cache: 'no-store' });
        if (!res.ok) return;
        const data: unknown = await res.json();
        if (live) setLiveRooms(parseLiveRooms(data));
      } catch {
        /* live list is optional; lobby still works offline */
      }
    };
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const cleanup = () => {
      const ws = matchWs.current;
      matchWs.current = null;
      matchData.current = null;
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
    return cleanup;
  }, []);

  useEffect(() => {
    if (!matching) return;
    const timer = window.setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - matching.startedAt) / 1000)));
    }, 500);
    return () => window.clearInterval(timer);
  }, [matching]);

  const trainerName = (): string => {
    const clean = (name.trim() || 'Trainer').slice(0, 20);
    setName(clean);
    saveBattleName(clean);
    return clean;
  };

  const failMatch = (message: string) => {
    const ws = matchWs.current;
    matchWs.current = null;
    matchData.current = null;
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    setMatching(null);
    setElapsed(0);
    setMatchError(message);
  };

  const cancelMatch = () => {
    const ws = matchWs.current;
    matchWs.current = null;
    matchData.current = null;
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    setMatching(null);
    setElapsed(0);
  };

  const startMatch = (mode: 'random' | 'team', sets: PokemonSet[]) => {
    cancelMatch();
    setJoinError('');
    setMatchError('');
    const clean = trainerName();
    const paste = exportTeam(sets);
    matchData.current = { name: clean, team: paste };
    setMatching({ mode, startedAt: Date.now(), sets });
    setElapsed(0);

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}//${location.host}/api/match`);
    } catch {
      setMatching(null);
      setMatchError('Could not open a connection to matchmaking.');
      return;
    }
    matchWs.current = ws;
    ws.onopen = () => {
      if (matchWs.current !== ws) return;
      ws.send(JSON.stringify({ type: 'queue', mode, name: clean }));
    };
    ws.onmessage = (ev) => {
      if (matchWs.current !== ws) return;
      let msg: { type?: string; code?: string; message?: string };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.type === 'matched' && typeof msg.code === 'string') {
        const data = matchData.current;
        if (!data) return;
        const code = (cleanRoomCode(msg.code).slice(0, 8) || makeRoomCode());
        savePending(code, { token: getBattleToken(), name: data.name, team: data.team, public: true });
        matchWs.current = null;
        matchData.current = null;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        setMatching(null);
        location.hash = `#/battle/${code}`;
      } else if (msg.type === 'error') {
        failMatch(typeof msg.message === 'string' ? msg.message : 'Matchmaking failed.');
      }
    };
    ws.onerror = () => {
      if (matchWs.current === ws) failMatch('Could not reach matchmaking. Check your connection and try again.');
    };
    ws.onclose = () => {
      if (matchWs.current === ws) failMatch('Disconnected from matchmaking. Try again.');
    };
  };

  const findRandom = () => {
    const sets = randomTeam();
    startMatch('random', sets);
  };

  const findTeam = () => {
    if (!selectedTeam) return;
    const error = validateTeamSets(selectedTeam.sets);
    if (error) {
      setMatchError(error);
      return;
    }
    startMatch('team', selectedTeam.sets);
  };

  const createRoom = (sets: PokemonSet[] | null) => {
    const chosen = sets ?? selectedTeam?.sets ?? null;
    if (!chosen) {
      setMatchError('Pick a saved team first, or create a room with a random team.');
      return;
    }
    const error = validateTeamSets(chosen);
    if (error) {
      setMatchError(error);
      return;
    }
    const clean = trainerName();
    const code = makeRoomCode();
    savePending(code, { token: getBattleToken(), name: clean, team: exportTeam(chosen) });
    location.hash = `#/battle/${code}`;
  };

  const joinByCode = () => {
    const code = cleanRoomCode(joinCode);
    if (code.length < 4) {
      setJoinError('Enter the room code your friend shared.');
      return;
    }
    setJoinError('');
    location.hash = `#/battle/${code}`;
  };

  const selectTeam = (id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem('pokemonjs.battle.teamId', id);
    } catch {
      /* ignore */
    }
  };

  const header = (
    <header className="sticky top-0 z-30 border-b-[3px] border-ink bg-dex text-white">
      <div className="mx-auto flex h-[65px] max-w-6xl items-center justify-between gap-2 px-4 sm:px-5 md:px-8">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to site"
            title="Back to site"
            className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl border-[3px] border-ink bg-white text-ink shadow-pop transition hover:-translate-y-0.5 hover:bg-gold"
          >
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <p className="font-pixel text-[8px] tracking-widest text-gold">ONLINE BATTLES</p>
            <h1 className="truncate text-lg leading-tight font-black sm:text-xl">Battle other trainers</h1>
          </div>
        </div>
        <span className="hidden shrink-0 rounded-xl border-[3px] border-ink bg-ink px-2.5 py-1.5 font-pixel text-[8px] text-gold sm:inline-block">
          GEN 9 · LIVE
        </span>
      </div>
    </header>
  );

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-cream"
      role="dialog"
      aria-modal="true"
      aria-label="Online battles"
    >
      {header}

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-5 md:px-8 md:py-7">
        {matching ? (
          <div className="mx-auto max-w-xl">
            <div className="card overflow-hidden text-center">
              <div className="scanlines border-b-[3px] border-ink bg-screen p-6">
                <div className="mx-auto grid size-20 place-items-center rounded-2xl border-[3px] border-ink bg-gold shadow-pop">
                  <Dices size={36} className="animate-spin [animation-duration:3s]" />
                </div>
                <h2 className="mt-4 text-2xl font-black sm:text-3xl">
                  {matching.mode === 'random' ? 'Searching for a random opponent…' : 'Searching for a team opponent…'}
                </h2>
                <p className="mt-1 font-semibold text-ink/65">
                  You’ll be paired with the next trainer who picks the same mode.
                </p>
              </div>
              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-bold">
                  <span className="rounded-xl border-[3px] border-ink bg-white px-2.5 py-1">{name.trim() || 'Trainer'}</span>
                  <span className="rounded-xl border-[3px] border-ink bg-gold px-2.5 py-1">
                    {matching.mode === 'random' ? 'Random battle' : selectedTeam?.name || 'Team battle'}
                  </span>
                  <span className="rounded-xl border-[3px] border-ink bg-white px-2.5 py-1 font-mono">
                    {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                  </span>
                </div>
                <TeamSprites sets={matching.sets} size="size-12" className="justify-center" />
                <p className="text-sm font-medium text-ink/60">
                  Keep this tab open. A second tab of your own works too, but a real opponent is more fun.
                </p>
                <button type="button" className="btn bg-white" onClick={cancelMatch}>
                  <X size={16} /> Cancel search
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-6 max-w-3xl">
              <p className="mb-2 font-pixel text-[10px] tracking-widest text-dex">LIVE · GEN 9 CUSTOM GAME</p>
              <h2 className="text-3xl leading-tight font-black tracking-tight sm:text-4xl">
                Battle other trainers, <span className="text-dex">right here.</span>
              </h2>
              <p className="mt-3 font-medium text-ink/65">
                Every match runs on Pokémon Showdown’s engine (<code className="rounded bg-ink/10 px-1.5 font-mono text-sm">@pkmn/sim</code>) on this
                site’s Cloudflare Worker. No account needed: pick a team, get matched, and play.
              </p>
            </div>

            {matchError && (
              <div className="mb-5 flex items-start justify-between gap-3 rounded-2xl border-[3px] border-ink bg-gold/40 px-4 py-3 text-sm font-bold">
                <span className="flex items-start gap-2">
                  <TriangleExclamationPoint size={18} className="mt-0.5 shrink-0 text-dex" />
                  {matchError}
                </span>
                <button
                  type="button"
                  onClick={() => setMatchError('')}
                  aria-label="Dismiss message"
                  className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg border-2 border-ink bg-white hover:bg-gold"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* trainer + team */}
            <section className="card mb-5 p-4 sm:p-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                <div>
                  <label htmlFor="battle-name" className="mb-1 block font-pixel text-[8px] text-ink/45">
                    TRAINER NAME
                  </label>
                  <input
                    id="battle-name"
                    className="input text-lg font-black"
                    value={name}
                    maxLength={20}
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => saveBattleName(name)}
                    placeholder="Trainer"
                    autoComplete="off"
                  />
                  <p className="mt-1 text-[11px] font-semibold text-ink/45">
                    Shown to your opponent. Saved in this browser.
                  </p>
                </div>
                <div className="min-w-0">
                  <label htmlFor="battle-team" className="mb-1 block font-pixel text-[8px] text-ink/45">
                    YOUR SAVED TEAM
                  </label>
                  {teams.length ? (
                    <>
                      <select
                        id="battle-team"
                        className="input text-base font-bold"
                        value={selectedTeam?.id ?? ''}
                        onChange={(e) => selectTeam(e.target.value)}
                      >
                        {teams.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name.trim() || 'Untitled team'} · {t.sets.length} Pokémon
                          </option>
                        ))}
                      </select>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <TeamSprites sets={selectedTeam?.sets ?? []} size="size-9" />
                        {selectedTeam && (
                          <span className="text-xs font-semibold text-ink/55">
                            {teamError ? '' : 'Ready for team battle and private rooms.'}
                          </span>
                        )}
                      </div>
                      {selectedTeam && teamError && (
                        <p className="mt-1.5 flex items-start gap-1.5 text-xs font-bold text-dex">
                          <TriangleExclamationPoint size={14} className="mt-0.5 shrink-0" /> {teamError} Fix it in the
                          Teambuilder, or use a random team.
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="rounded-xl border-2 border-dashed border-ink/25 bg-cream/60 px-3 py-3 text-sm font-semibold text-ink/60">
                      No saved teams with Pokémon yet.{' '}
                      <a href="#/teambuilder" className="font-bold text-dex underline">
                        Open the Teambuilder
                      </a>{' '}
                      to build one, or start with a random battle below.
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] font-semibold text-ink/45">
                    <a href="#/teambuilder" className="font-bold text-dex underline">
                      Edit teams in the Teambuilder
                    </a>
                  </p>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              {/* random */}
              <section className="card flex flex-col p-5">
                <div className="mb-3 grid size-12 place-items-center rounded-xl border-[3px] border-ink bg-gold">
                  <Dices size={24} />
                </div>
                <h3 className="text-xl font-black">Random battle</h3>
                <p className="mt-1.5 flex-1 text-sm font-medium text-ink/65">
                  Get six random, battle-ready Pokémon and get matched with another trainer. No team building needed.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-dashed border-ink/20 px-2.5 py-2 text-xs font-semibold text-ink/50">
                  Six random Pokémon · Random levels & Tera types
                </div>
                <button type="button" onClick={findRandom} className="btn mt-4 w-full bg-dex text-white">
                  <Dices size={16} /> Find random opponent
                </button>
              </section>

              {/* team */}
              <section className="card flex flex-col p-5">
                <div className="mb-3 grid size-12 place-items-center rounded-xl border-[3px] border-ink bg-screen">
                  <Users size={24} />
                </div>
                <h3 className="text-xl font-black">Team battle</h3>
                <p className="mt-1.5 flex-1 text-sm font-medium text-ink/65">
                  Bring a team from your Teambuilder and get matched with another trainer who brought theirs.
                </p>
                <div className="mt-4 rounded-xl border-2 border-ink bg-cream px-2.5 py-2 text-xs font-bold">
                  {selectedTeam ? (
                    <span className="flex items-center gap-2">
                      <Swords size={14} className="shrink-0 text-dex" />
                      <span className="truncate">{selectedTeam.name.trim() || 'Untitled team'}</span>
                      <span className="ml-auto shrink-0 text-ink/50">{selectedTeam.sets.length} Pokémon</span>
                    </span>
                  ) : (
                    <span className="text-ink/50">No saved team selected</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={findTeam}
                  disabled={!selectedTeam || !!teamError}
                  title={selectedTeam && teamError ? teamError : undefined}
                  className="btn mt-4 w-full bg-gold text-ink"
                >
                  <Swords size={16} /> Find team opponent
                </button>
              </section>

              {/* private room */}
              <section className="card flex flex-col p-5">
                <div className="mb-3 grid size-12 place-items-center rounded-xl border-[3px] border-ink bg-lens">
                  <Swords size={24} />
                </div>
                <h3 className="text-xl font-black">Private room</h3>
                <p className="mt-1.5 text-sm font-medium text-ink/65">
                  Battle a friend. Create a room and share the code or link, or enter their code.
                </p>
                <button
                  type="button"
                  onClick={() => createRoom(null)}
                  disabled={!selectedTeam || !!teamError}
                  title={selectedTeam && teamError ? teamError : undefined}
                  className="btn mt-4 w-full bg-lens text-ink"
                >
                  <Users size={16} /> Create room
                </button>
                <button
                  type="button"
                  onClick={() => createRoom(randomTeam())}
                  className="mt-2 cursor-pointer text-xs font-bold text-dex underline decoration-2 underline-offset-2 hover:text-dex-dark"
                >
                  or create a room with a random team
                </button>
                <div className="my-4 flex items-center gap-2 text-[10px] font-bold text-ink/35 uppercase">
                  <span className="h-0.5 flex-1 bg-ink/10" /> or join a room <span className="h-0.5 flex-1 bg-ink/10" />
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    joinByCode();
                  }}
                >
                  <input
                    className="input min-w-0 flex-1 font-mono font-bold tracking-widest uppercase"
                    placeholder="ROOM CODE"
                    value={joinCode}
                    maxLength={8}
                    onChange={(e) => {
                      setJoinCode(cleanRoomCode(e.target.value));
                      setJoinError('');
                    }}
                    aria-label="Room code"
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button type="submit" className="btn shrink-0 bg-white px-3">
                    Join
                  </button>
                </form>
                {joinError && <p className="mt-1.5 text-xs font-bold text-dex">{joinError}</p>}
              </section>
            </div>

            <section className="card mt-5 p-4 sm:p-5" aria-label="Live battles">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-pixel text-[8px] tracking-widest text-dex">WATCH LIVE</p>
                  <h3 className="text-xl font-black">Active matchmade battles</h3>
                </div>
                <span className="flex items-center gap-1 text-[11px] font-bold text-ink/45">
                  <Eye size={14} /> Spectate live · private rooms stay unlisted
                </span>
              </div>
              {liveRooms.length === 0 ? (
                <p className="rounded-xl border-2 border-dashed border-ink/20 bg-cream/60 px-3 py-3 text-sm font-semibold text-ink/55">
                  No live battles right now. Start one above or create a private room, then watch it here.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {liveRooms.map((room) => (
                    <div
                      key={room.code}
                      className="flex items-center gap-2 rounded-xl border-2 border-ink bg-white px-3 py-2"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg border-2 border-ink bg-lens">
                        <Eye size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold">
                          {room.p1} <span className="text-ink/35">vs</span> {room.p2}
                        </p>
                        <p className="text-[10px] font-semibold text-ink/50">
                          {room.phase === 'preview' ? 'Team preview' : `Turn ${room.turn}`} · {room.code}
                          {room.spectators > 0 ? ` · ${room.spectators} watching` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          location.hash = `#/battle/${room.code}/watch`;
                        }}
                        className="btn shrink-0 bg-gold px-2.5 py-1 text-xs text-ink"
                      >
                        <Eye size={13} /> Watch
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <p className="mt-6 text-center text-xs font-semibold text-ink/45">
              Gen 9 Custom Game · singles · team preview · Tera enabled · matches run on this site’s own Cloudflare Worker.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
