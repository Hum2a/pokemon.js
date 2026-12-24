/**
 * Test helpers for talking to a real local battle Worker with real WebSocket
 * clients. Every socket in these tests is an independent player connection.
 */
import { buildMoveChoice, buildSwitchChoice, buildTeamChoice } from '../src/battle/protocol';

export type ServerMessage = Record<string, any>;

export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

export async function waitUntil(check: () => boolean, timeout = 5000, label = 'condition'): Promise<void> {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (check()) return;
    await sleep(25);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

export class TestSocket {
  messages: ServerMessage[] = [];
  closeInfo: { code: number; reason: string } | null = null;
  private ws: WebSocket;
  private opened: Promise<void>;
  private closedPromise: Promise<{ code: number; reason: string }>;
  private listeners = new Set<() => void>();

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.opened = new Promise<void>((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', () => reject(new Error(`WebSocket failed to connect: ${url}`)), { once: true });
    });
    this.closedPromise = new Promise((resolve) => {
      this.ws.addEventListener('close', (ev) => {
        this.closeInfo = { code: (ev as CloseEvent).code, reason: (ev as CloseEvent).reason };
        this.notify();
        resolve(this.closeInfo);
      });
    });
    this.ws.addEventListener('message', (ev) => {
      let parsed: ServerMessage;
      try {
        parsed = JSON.parse(String((ev as MessageEvent).data)) as ServerMessage;
      } catch {
        parsed = { type: '__raw', raw: String((ev as MessageEvent).data) };
      }
      this.messages.push(parsed);
      this.notify();
    });
  }

  private notify() {
    for (const listener of [...this.listeners]) listener();
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async open(): Promise<this> {
    await this.opened;
    return this;
  }

  get closed(): boolean {
    return this.closeInfo !== null;
  }

  get isOpen(): boolean {
    return this.ws.readyState === WebSocket.OPEN;
  }

  mark(): number {
    return this.messages.length;
  }

  send(msg: Record<string, unknown>) {
    this.ws.send(JSON.stringify(msg));
  }

  sendRaw(data: string) {
    this.ws.send(data);
  }

  find(pred: (msg: ServerMessage, index: number) => boolean, from = 0): number {
    for (let i = from; i < this.messages.length; i++) {
      if (pred(this.messages[i], i)) return i;
    }
    return -1;
  }

  waitFor(
    pred: (msg: ServerMessage, index: number) => boolean,
    opts: { from?: number; timeout?: number; label?: string } = {},
  ): Promise<ServerMessage> {
    const from = opts.from ?? 0;
    const timeout = opts.timeout ?? 10000;
    const label = opts.label ?? 'message';
    return new Promise((resolve, reject) => {
      const inspect = (): boolean => {
        const idx = this.find(pred, from);
        if (idx >= 0) {
          cleanup();
          resolve(this.messages[idx]);
          return true;
        }
        if (this.closed) {
          cleanup();
          reject(
            new Error(
              `Socket closed (${this.closeInfo?.code} ${this.closeInfo?.reason}) while waiting for ${label}. Messages since ${from}: ${JSON.stringify(
                this.messages.slice(from),
              ).slice(0, 900)}`,
            ),
          );
          return true;
        }
        return false;
      };
      const onChange = () => {
        inspect();
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            `Timed out waiting for ${label}. Messages since ${from}: ${JSON.stringify(this.messages.slice(from)).slice(0, 900)}`,
          ),
        );
      }, timeout);
      const cleanup = () => {
        clearTimeout(timer);
        this.listeners.delete(onChange);
      };
      if (inspect()) return;
      this.listeners.add(onChange);
    });
  }

  async waitClosed(timeout = 5000): Promise<{ code: number; reason: string }> {
    if (this.closeInfo) return this.closeInfo;
    return await Promise.race([
      this.closedPromise,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Timed out waiting for socket to close (${timeout}ms)`)), timeout),
      ),
    ]);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }

  async closeAndWait() {
    this.close();
    if (!this.closed) {
      try {
        await this.waitClosed(3000);
      } catch {
        /* ignore */
      }
    }
  }
}

const trackedSockets = new Set<TestSocket>();

export async function openSocket(url: string): Promise<TestSocket> {
  const sock = await new TestSocket(url).open();
  trackedSockets.add(sock);
  return sock;
}

/** Close every socket opened by openSocket/joinRoom and give the local Worker time to process close events. */
export async function closeAllSockets(): Promise<void> {
  for (const sock of trackedSockets) sock.close();
  await sleep(120);
  trackedSockets.clear();
}

export function wsUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/^http/, 'ws')}${path}`;
}

export function chunkLines(msg: ServerMessage): string[] {
  if (msg.type !== 'chunk' || typeof msg.data !== 'string') return [];
  return msg.data.split('\n');
}

/** Wait for any server `chunk` containing a protocol line that matches. */
export async function waitForLine(
  client: TestSocket,
  linePred: (line: string) => boolean,
  from = 0,
  opts: { timeout?: number; label?: string } = {},
): Promise<{ line: string; message: ServerMessage }> {
  const message = await client.waitFor((m) => chunkLines(m).some(linePred), { from, ...opts });
  const line = chunkLines(message).find(linePred)!;
  return { line, message };
}

export async function waitForControl(
  client: TestSocket,
  type: string,
  from = 0,
  opts: { timeout?: number; label?: string } = {},
): Promise<ServerMessage> {
  return await client.waitFor((m) => m.type === type, { from, label: `control ${type}`, ...opts });
}

export interface RequestFound {
  request: any;
  message: ServerMessage;
  index: number;
}

/**
 * Wait for the next actionable Showdown request (`|request|{...}` where wait is
 * not true) in a chunk after `from` that satisfies `predicate`.
 */
export async function nextRequest(
  client: TestSocket,
  from: number,
  predicate: (req: any) => boolean = () => true,
  opts: { timeout?: number; label?: string } = {},
): Promise<RequestFound> {
  let found: any = null;
  const message = await client.waitFor(
    (m) => {
      for (const line of chunkLines(m)) {
        if (!line.startsWith('|request|')) continue;
        let req: any;
        try {
          req = JSON.parse(line.slice('|request|'.length));
        } catch {
          continue;
        }
        if (req.wait) continue;
        if (predicate(req)) {
          found = req;
          return true;
        }
      }
      return false;
    },
    { from, label: opts.label ?? 'request', timeout: opts.timeout },
  );
  return { request: found, message, index: client.messages.indexOf(message) };
}

export function nextToken() {
  const rand = Math.random().toString(36).slice(2, 10);
  return `test-${Date.now().toString(36)}-${rand}-${Math.random().toString(36).slice(2, 6)}`;
}

export interface JoinRoomOptions {
  token?: string;
  name?: string;
  team: string;
  public?: boolean;
}

export async function joinRoom(baseUrl: string, code: string, opts: JoinRoomOptions) {
  const sock = await openSocket(wsUrl(baseUrl, `/api/room?code=${encodeURIComponent(code)}`));
  const mark = sock.mark();
  const payload = {
    type: 'join',
    token: opts.token ?? nextToken(),
    name: opts.name ?? 'Ash',
    team: opts.team,
    ...(opts.public ? { public: true } : {}),
  };
  sock.send(payload);
  const reply = await sock.waitFor((m) => m.type === 'joined' || m.type === 'error', {
    from: mark,
    label: `join reply for ${code}`,
  });
  return {
    sock,
    token: payload.token as string,
    name: payload.name as string,
    team: opts.team,
    reply,
    joined: reply.type === 'joined' ? reply : null,
    error: reply.type === 'error' ? reply : null,
  };
}

export interface SpectatorJoin {
  sock: TestSocket;
  token: string;
  name: string;
  reply: ServerMessage;
  joined: ServerMessage | null;
  error: ServerMessage | null;
}

export async function joinSpectator(
  baseUrl: string,
  code: string,
  opts: { token?: string; name?: string } = {},
): Promise<SpectatorJoin> {
  const sock = await openSocket(wsUrl(baseUrl, `/api/room?code=${encodeURIComponent(code)}`));
  const mark = sock.mark();
  const payload = {
    type: 'join',
    token: opts.token ?? `spec-${nextToken()}`,
    name: opts.name ?? 'Watcher',
    spectate: true,
  };
  sock.send(payload);
  const reply = await sock.waitFor((m) => m.type === 'joined' || m.type === 'error', {
    from: mark,
    label: `spectator join for ${code}`,
  });
  return {
    sock,
    token: payload.token,
    name: payload.name,
    reply,
    joined: reply.type === 'joined' ? reply : null,
    error: reply.type === 'error' ? reply : null,
  };
}

export interface StartedBattle {
  code: string;
  host: Awaited<ReturnType<typeof joinRoom>>;
  guest: Awaited<ReturnType<typeof joinRoom>>;
  hostSock: TestSocket;
  guestSock: TestSocket;
  hostReq: RequestFound;
  guestReq: RequestFound;
}

export async function joinAndStart(
  baseUrl: string,
  code: string,
  hostOpts: JoinRoomOptions,
  guestOpts: JoinRoomOptions,
): Promise<StartedBattle> {
  const host = await joinRoom(baseUrl, code, hostOpts);
  if (!host.joined) throw new Error(`Host join failed: ${JSON.stringify(host.reply)}`);
  const guest = await joinRoom(baseUrl, code, guestOpts);
  if (!guest.joined) throw new Error(`Guest join failed: ${JSON.stringify(guest.reply)}`);
  await host.sock.waitFor((m) => m.type === 'restart', { label: 'host restart' });
  await guest.sock.waitFor((m) => m.type === 'restart', { label: 'guest restart' });
  const hostReq = await nextRequest(host.sock, 0, (r) => !!r.teamPreview, { label: 'host team preview' });
  const guestReq = await nextRequest(guest.sock, 0, (r) => !!r.teamPreview, { label: 'guest team preview' });
  return {
    code,
    host,
    guest,
    hostSock: host.sock,
    guestSock: guest.sock,
    hostReq,
    guestReq,
  };
}

/** Both players pick leads (zero-based indexes) and we wait for turn-one requests. */
export async function chooseLeads(
  battle: Pick<StartedBattle, 'hostSock' | 'guestSock' | 'hostReq' | 'guestReq'>,
  hostLead = 0,
  guestLead = 0,
  predicate: (req: any) => boolean = (r) => !!r.active,
) {
  const hostFrom = battle.hostSock.mark();
  const guestFrom = battle.guestSock.mark();
  const hostCount = battle.hostReq.request.side.pokemon.length;
  const guestCount = battle.guestReq.request.side.pokemon.length;
  battle.hostSock.send({ type: 'choice', choice: buildTeamChoice(hostLead, hostCount) });
  battle.guestSock.send({ type: 'choice', choice: buildTeamChoice(guestLead, guestCount) });
  const [hostNext, guestNext] = await Promise.all([
    nextRequest(battle.hostSock, hostFrom, predicate, { label: 'host next request' }),
    nextRequest(battle.guestSock, guestFrom, predicate, { label: 'guest next request' }),
  ]);
  return { host: hostNext, guest: guestNext };
}

/** Both players submit a choice and we wait for their next actionable requests. */
export async function chooseBoth(
  hostSock: TestSocket,
  guestSock: TestSocket,
  hostChoice: string | null,
  guestChoice: string | null,
  predicate: (req: any) => boolean = () => true,
) {
  const hostFrom = hostSock.mark();
  const guestFrom = guestSock.mark();
  if (hostChoice != null) hostSock.send({ type: 'choice', choice: hostChoice });
  if (guestChoice != null) guestSock.send({ type: 'choice', choice: guestChoice });
  const [host, guest] = await Promise.all([
    nextRequest(hostSock, hostFrom, predicate, { label: 'host next request' }),
    nextRequest(guestSock, guestFrom, predicate, { label: 'guest next request' }),
  ]);
  return { host, guest };
}

export function linesSince(client: TestSocket, from = 0): string[] {
  const lines: string[] = [];
  for (const msg of client.messages.slice(from)) lines.push(...chunkLines(msg));
  return lines;
}

export function textSince(client: TestSocket, from = 0): string {
  return client.messages
    .slice(from)
    .filter((m) => m.type === 'chunk')
    .map((m) => m.data)
    .join('\n');
}

/** Drives a socket through a whole battle automatically (stress tests / bot-like player). */
export function startAutoPlayer(sock: TestSocket): { stop: () => void; get processed(): number } {
  let processed = 0;
  let teraUsed = false;
  const process = () => {
    while (processed < sock.messages.length) {
      const msg = sock.messages[processed++];
      if (msg.type === 'restart') {
        teraUsed = false;
        continue;
      }
      for (const line of chunkLines(msg)) {
        if (!line.startsWith('|request|')) continue;
        let req: any;
        try {
          req = JSON.parse(line.slice('|request|'.length));
        } catch {
          continue;
        }
        if (req.wait) continue;
        if (req.teamPreview) {
          const count = req.side.pokemon.length;
          sock.send({ type: 'choice', choice: buildTeamChoice(0, count) });
        } else if (req.forceSwitch && req.forceSwitch[0]) {
          const mons: any[] = req.side.pokemon;
          // U-turn / Volt Switch / Eject Button use forceSwitch too while the active mon is alive.
          const idx = mons.findIndex((p) => !p.active && !String(p.condition).startsWith('0'));
          if (idx >= 0) sock.send({ type: 'choice', choice: buildSwitchChoice(idx) });
        } else if (req.active && req.active[0]) {
          const moves: any[] = req.active[0].moves || [];
          let idx = moves.findIndex((m) => !m.disabled && m.pp > 0);
          if (idx < 0) idx = moves.findIndex((m) => !m.disabled);
          if (idx < 0) idx = 0;
          const tera = !teraUsed && !!req.active[0].canTerastallize;
          if (tera) teraUsed = true;
          sock.send({ type: 'choice', choice: buildMoveChoice(idx, tera) });
        }
      }
    }
  };
  const off = sock.onChange(process);
  process();
  return {
    stop: off,
    get processed() {
      return processed;
    },
  };
}

// ---------------------------------------------------------------------------
// Reusable legal teams for integration tests.
// ---------------------------------------------------------------------------

export const TEAM_STURDY = `Lugia @ Leftovers
Ability: Pressure
Tera Type: Psychic
EVs: 252 HP / 252 Def / 4 SpD
Hardy Nature
IVs: 0 Atk
- Calm Mind
- Aeroblast
- Psychic
- Recover

Ceruledge (M) @ Focus Sash
Ability: Flash Fire
Tera Type: Fire
EVs: 252 Atk / 4 SpD / 252 Spe
Hardy Nature
- Swords Dance
- Bitter Blade
- Shadow Sneak
- Close Combat`;

export const TEAM_FISH = `Magikarp (M)
Ability: Swift Swim
Level: 1
Hardy Nature
- Splash

Feebas (F)
Ability: Swift Swim
Level: 1
Hardy Nature
- Splash`;

export const TEAM_FISH_ONE = `Magikarp (M)
Ability: Swift Swim
Level: 1
Hardy Nature
- Splash`;

export const TEAM_MEWTWO = `Mewtwo @ Life Orb
Ability: Pressure
Tera Type: Psychic
EVs: 4 HP / 252 SpA / 252 Spe
Modest Nature
- Psychic`;

export const TEAM_ABOMASNOW = `Abomasnow (M) @ Icy Rock
Ability: Snow Warning
Tera Type: Grass
EVs: 252 HP / 252 SpA / 4 SpD
Hardy Nature
IVs: 0 Atk
- Aurora Veil
- Blizzard
- Giga Drain
- Earth Power`;

export const TEAM_JOLTEON = `Jolteon (M) @ Leftovers
Ability: Volt Absorb
Tera Type: Electric
EVs: 4 HP / 252 SpA / 252 Spe
Hardy Nature
IVs: 0 Atk
- Thunder Wave
- Thunderbolt
- Shadow Ball
- Volt Switch`;

export const TEAM_TWO_A = `Pikachu (M) @ Light Ball
Ability: Static
Tera Type: Electric
EVs: 4 HP / 252 SpA / 252 Spe
Hardy Nature
- Thunderbolt
- Quick Attack
- Iron Tail
- Volt Switch

Garchomp (M) @ Choice Scarf
Ability: Rough Skin
Tera Type: Ground
EVs: 252 Atk / 4 SpD / 252 Spe
Jolly Nature
- Earthquake
- Outrage
- Stone Edge
- Fire Fang`;

export const TEAM_TWO_B = `Charizard (M) @ Heavy-Duty Boots
Ability: Blaze
Tera Type: Fire
EVs: 4 HP / 252 SpA / 252 Spe
Timid Nature
- Flamethrower
- Air Slash
- Roost
- Will-O-Wisp

Venusaur (F) @ Leftovers
Ability: Overgrow
Tera Type: Grass
EVs: 252 HP / 252 SpA / 4 SpD
Modest Nature
- Giga Drain
- Sludge Bomb
- Sleep Powder
- Synthesis`;
