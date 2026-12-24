import { exportTeam, randomTeam } from '@hum2a/pokemon.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  applyChunk,
  applyOver,
  battleOutcome,
  buildMoveChoice,
  buildSwitchChoice,
  buildTeamChoice,
  initialBattleState,
  resetForRematch,
  type BattleState,
} from '../src/battle/protocol';
import {
  TEAM_ABOMASNOW,
  TEAM_FISH,
  TEAM_FISH_ONE,
  TEAM_JOLTEON,
  TEAM_MEWTWO,
  TEAM_STURDY,
  TEAM_TWO_A,
  TEAM_TWO_B,
  chooseBoth,
  chooseLeads,
  chunkLines,
  closeAllSockets,
  joinAndStart,
  joinRoom,
  joinSpectator,
  linesSince,
  nextRequest,
  nextToken,
  openSocket,
  sleep,
  startAutoPlayer,
  textSince,
  waitForControl,
  waitForLine,
  wsUrl,
  type TestSocket,
} from './battle-harness';
import { startDevServer, type DevServer } from './dev-server';

let server: DevServer;
let baseUrl = '';
let roomSeq = 0;

function nextRoom(): string {
  roomSeq++;
  return `T${roomSeq.toString(36).toUpperCase().padStart(5, '0')}`;
}

function parseAll(client: TestSocket, seat: 'p1' | 'p2'): BattleState {
  let state = initialBattleState(seat);
  for (const msg of client.messages) {
    if (msg.type === 'chunk' && typeof msg.data === 'string') state = applyChunk(state, msg.data);
  }
  return state;
}

/** Rebuild a seatless spectator state from a public transcript plus subsequent chunks. */
function parsePublic(client: TestSocket, transcript = ''): BattleState {
  let state = applyChunk(initialBattleState(null), transcript);
  for (const msg of client.messages) {
    if (msg.type === 'chunk' && typeof msg.data === 'string') state = applyChunk(state, msg.data);
  }
  return state;
}

interface LiveRoomInfo {
  code: string;
  p1: string;
  p2: string;
  turn: number;
  phase: 'preview' | 'battle';
  spectators: number;
  startedAt: number;
}

async function listLiveRooms(): Promise<LiveRoomInfo[]> {
  const res = await fetch(`${baseUrl}/api/rooms`);
  expect(res.status).toBe(200);
  const data = (await res.json()) as { rooms: LiveRoomInfo[] };
  return data.rooms;
}

async function waitForLiveRoom(
  code: string,
  predicate: (room: LiveRoomInfo) => boolean = () => true,
  timeout = 5000,
): Promise<LiveRoomInfo> {
  const deadline = Date.now() + timeout;
  let last: LiveRoomInfo[] = [];
  while (Date.now() < deadline) {
    last = await listLiveRooms();
    const match = last.find((room) => room.code === code);
    if (match && predicate(match)) return match;
    await sleep(100);
  }
  throw new Error(`Room ${code} was not listed as expected. Rooms: ${JSON.stringify(last)}`);
}

async function waitForRoomUnlisted(code: string, timeout = 5000): Promise<void> {
  const deadline = Date.now() + timeout;
  let last: LiveRoomInfo[] = [];
  while (Date.now() < deadline) {
    last = await listLiveRooms();
    if (!last.some((room) => room.code === code)) return;
    await sleep(100);
  }
  throw new Error(`Room ${code} stayed listed. Rooms: ${JSON.stringify(last)}`);
}

function parseFrom(client: TestSocket, from: number, seat: 'p1' | 'p2', previous?: BattleState): BattleState {
  let state = previous ?? initialBattleState(seat);
  for (const msg of client.messages.slice(from)) {
    if (msg.type === 'chunk' && typeof msg.data === 'string') state = applyChunk(state, msg.data);
  }
  return state;
}

async function matchSocket(): Promise<TestSocket> {
  return await openSocket(wsUrl(baseUrl, '/api/match'));
}

beforeAll(async () => {
  server = await startDevServer({ vars: { TIMER_BASE_MS: 5000, TIMER_BONUS_MS: 1000 } });
  baseUrl = server.baseUrl;
}, 180000);

afterEach(async () => {
  await closeAllSockets();
});

afterAll(async () => {
  await closeAllSockets();
  await server?.stop();
});

describe('HTTP surface and static assets', () => {
  it('serves health, the app shell, static files and SPA fallbacks', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    expect(health.headers.get('content-type')).toContain('application/json');
    expect(await health.json()).toEqual({ ok: true });

    for (const path of ['/', '/?utm=test', '/some/spa/route']) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status, path).toBe(200);
      const html = await res.text();
      expect(html).toContain('<div id="root"></div>');
      expect(html).toContain('pokemon.js');
    }

    const icon = await fetch(`${baseUrl}/favicon.svg`);
    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type') ?? '').toMatch(/svg/);
  });

  it('rejects bad API requests with JSON errors', async () => {
    const missing = await fetch(`${baseUrl}/api/nope`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: 'Not found.' });

    for (const path of ['/api/match', '/api/room?code=ABCDEF']) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status, path).toBe(426);
      expect((await res.json()).error).toContain('WebSocket');
    }

    for (const path of ['/api/room', '/api/room?code=', '/api/room?code=ab', '/api/room?code=---']) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status, path).toBe(400);
      expect((await res.json()).error).toContain('room code');
    }
  });
});

describe('matchmaking', () => {
  it('pairs two random-queue players with the same six-character room code', async () => {
    const a = await matchSocket();
    const b = await matchSocket();
    a.send({ type: 'queue', mode: 'random', name: 'Ash' });
    await sleep(120);
    expect(a.find((m) => m.type === 'matched')).toBe(-1);

    const aMark = a.mark();
    const bMark = b.mark();
    b.send({ type: 'queue', mode: 'random', name: 'Gary' });
    const [ma, mb] = await Promise.all([
      a.waitFor((m) => m.type === 'matched', { from: aMark, label: 'A matched' }),
      b.waitFor((m) => m.type === 'matched', { from: bMark, label: 'B matched' }),
    ]);
    expect(ma.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(mb.code).toBe(ma.code);
  });

  it('keeps random and team queues separate', async () => {
    const randomA = await matchSocket();
    const teamB = await matchSocket();
    const teamC = await matchSocket();
    const randomD = await matchSocket();

    randomA.send({ type: 'queue', mode: 'random', name: 'A' });
    teamB.send({ type: 'queue', mode: 'team', name: 'B' });
    await sleep(220);
    expect(randomA.find((m) => m.type === 'matched')).toBe(-1);
    expect(teamB.find((m) => m.type === 'matched')).toBe(-1);

    const bMark = teamB.mark();
    const cMark = teamC.mark();
    teamC.send({ type: 'queue', mode: 'team', name: 'C' });
    const [mb, mc] = await Promise.all([
      teamB.waitFor((m) => m.type === 'matched', { from: bMark }),
      teamC.waitFor((m) => m.type === 'matched', { from: cMark }),
    ]);
    expect(mb.code).toBe(mc.code);
    expect(randomA.find((m) => m.type === 'matched')).toBe(-1);

    const aMark = randomA.mark();
    const dMark = randomD.mark();
    randomD.send({ type: 'queue', mode: 'random', name: 'D' });
    const [ma, md] = await Promise.all([
      randomA.waitFor((m) => m.type === 'matched', { from: aMark }),
      randomD.waitFor((m) => m.type === 'matched', { from: dMark }),
    ]);
    expect(ma.code).toBe(md.code);
    expect(ma.code).not.toBe(mb.code);
  });

  it('removes disconnected and cancelled players from the queue', async () => {
    const ghost = await matchSocket();
    ghost.send({ type: 'queue', mode: 'random', name: 'Ghost' });
    await sleep(100);
    await ghost.closeAndWait();
    await sleep(150);

    const b = await matchSocket();
    const c = await matchSocket();
    b.send({ type: 'queue', mode: 'random', name: 'B' });
    await sleep(100);
    const bMark = b.mark();
    const cMark = c.mark();
    c.send({ type: 'queue', mode: 'random', name: 'C' });
    const [mb, mc] = await Promise.all([
      b.waitFor((m) => m.type === 'matched', { from: bMark }),
      c.waitFor((m) => m.type === 'matched', { from: cMark }),
    ]);
    expect(mb.code).toBe(mc.code);
    expect(ghost.find((m) => m.type === 'matched')).toBe(-1);
  });

  it('ignores malformed, duplicate and unknown matchmaking messages', async () => {
    const a = await matchSocket();
    const b = await matchSocket();
    a.sendRaw('{broken');
    a.sendRaw('x'.repeat(25000));
    a.send({ type: 'nope' });
    a.send({});
    await sleep(100);
    expect(a.messages).toHaveLength(0);

    a.send({ type: 'queue', mode: 'random', name: 'A' });
    a.send({ type: 'queue', mode: 'random', name: 'A' }); // duplicate must not self-match
    await sleep(100);
    expect(a.find((m) => m.type === 'matched')).toBe(-1);
    const aMark = a.mark();
    const bMark = b.mark();
    b.send({ type: 'queue', mode: 'random', name: 'B' });
    const [ma, mb] = await Promise.all([
      a.waitFor((m) => m.type === 'matched', { from: aMark }),
      b.waitFor((m) => m.type === 'matched', { from: bMark }),
    ]);
    expect(ma.code).toBe(mb.code);
    expect(a.messages.filter((m) => m.type === 'matched')).toHaveLength(1);
  });

  it('unknown queue modes fall back to the team queue', async () => {
    const a = await matchSocket();
    const b = await matchSocket();
    a.send({ type: 'queue', mode: 'weird-mode', name: 'A' });
    await sleep(100);
    const aMark = a.mark();
    const bMark = b.mark();
    b.send({ type: 'queue', mode: 'team', name: 'B' });
    const [ma, mb] = await Promise.all([
      a.waitFor((m) => m.type === 'matched', { from: aMark }),
      b.waitFor((m) => m.type === 'matched', { from: bMark }),
    ]);
    expect(ma.code).toBe(mb.code);
  });

  it('pairs eight concurrent players into four distinct same-mode pairs', async () => {
    const socks = await Promise.all(Array.from({ length: 8 }, () => matchSocket()));
    const marks = socks.map((s) => s.mark());
    socks.forEach((sock, i) => {
      sock.send({ type: 'queue', mode: i % 2 === 0 ? 'random' : 'team', name: `Player ${i}` });
    });
    const matched = await Promise.all(
      socks.map((sock, i) => sock.waitFor((m) => m.type === 'matched', { from: marks[i], label: `player ${i} matched` })),
    );
    const byCode = new Map<string, number[]>();
    matched.forEach((msg, i) => {
      expect(msg.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
      byCode.set(msg.code, [...(byCode.get(msg.code) ?? []), i]);
    });
    expect(byCode.size).toBe(4);
    for (const members of byCode.values()) {
      expect(members).toHaveLength(2);
      expect(members[0] % 2).toBe(members[1] % 2); // random only pairs with random, team with team
    }
  });

  it('matched players can immediately start a battle in the room code they receive', async () => {
    const a = await matchSocket();
    const b = await matchSocket();
    const aMark = a.mark();
    const bMark = b.mark();
    a.send({ type: 'queue', mode: 'team', name: 'Ash' });
    await sleep(80);
    b.send({ type: 'queue', mode: 'team', name: 'Gary' });
    const [ma] = await Promise.all([
      a.waitFor((m) => m.type === 'matched', { from: aMark }),
      b.waitFor((m) => m.type === 'matched', { from: bMark }),
    ]);
    const battle = await joinAndStart(
      baseUrl,
      ma.code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    expect(battle.hostReq.request.teamPreview).toBe(true);
    expect(battle.guestReq.request.teamPreview).toBe(true);
  });
});

describe('room joining, seats and validation', () => {
  it('walks a host and guest through waiting, joining, restart and team preview', async () => {
    const code = nextRoom();
    const hostToken = nextToken();
    const host = await joinRoom(baseUrl, code, { token: hostToken, name: 'Ash', team: TEAM_STURDY });
    expect(host.joined).toMatchObject({
      type: 'joined',
      code,
      seat: 'p1',
      you: 'Ash',
      opponent: null,
      opponentConnected: false,
      started: false,
      finished: false,
      awaiting: false,
      transcript: '',
      rematchVotes: [],
    });
    expect(host.joined!.result).toBeNull();
    const hostMark = host.sock.mark();

    const guest = await joinRoom(baseUrl, code, { token: nextToken(), name: 'Gary', team: TEAM_FISH });
    expect(guest.joined).toMatchObject({
      type: 'joined',
      code,
      seat: 'p2',
      you: 'Gary',
      opponent: 'Ash',
      opponentConnected: true,
      started: false,
      finished: false,
      awaiting: false,
      transcript: '',
    });
    expect(guest.joined!.result).toBeNull();
    const guestMark = guest.sock.mark();

    const opponentJoined = await host.sock.waitFor((m) => m.type === 'opponent-joined', { from: hostMark });
    expect(opponentJoined).toMatchObject({ name: 'Gary', reconnected: false });
    expect(await host.sock.waitFor((m) => m.type === 'restart', { from: hostMark })).toMatchObject({ type: 'restart' });
    expect(await guest.sock.waitFor((m) => m.type === 'restart', { from: guestMark })).toMatchObject({ type: 'restart' });

    const hostPreview = await nextRequest(host.sock, hostMark, (r) => !!r.teamPreview);
    const guestPreview = await nextRequest(guest.sock, guestMark, (r) => !!r.teamPreview);
    expect(hostPreview.request.side).toMatchObject({ id: 'p1', name: 'Ash' });
    expect(hostPreview.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Lugia', 'Ceruledge']);
    expect(guestPreview.request.side).toMatchObject({ id: 'p2', name: 'Gary' });
    expect(guestPreview.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Magikarp', 'Feebas']);
    expect(hostPreview.request.side.pokemon.every((p: any) => p.moves.length > 0)).toBe(true);

    // Both players see the same opening protocol lines.
    for (const sock of [host.sock, guest.sock]) {
      const text = textSince(sock, 0);
      expect(text).toContain('|player|p1|Ash|');
      expect(text).toContain('|player|p2|Gary|');
      expect(text).toContain('|poke|p1|');
      expect(text).toContain('|teampreview');
      expect(text).toContain('|tier|');
    }
  });

  it('rejects invalid tokens, empty/garbage teams and every invalid team shape without using a seat', async () => {
    const code = nextRoom();
    const bad: { label: string; token?: string; team: string; expect: string }[] = [
      { label: 'short token', token: 'short', team: TEAM_STURDY, expect: 'Invalid player token.' },
      { label: 'empty paste', team: '', expect: 'did not contain a team' },
      { label: 'whitespace paste', team: '   \n\n  ', expect: 'did not contain a team' },
      { label: 'oversized paste', team: 'x'.repeat(13000), expect: 'Team paste is too large.' },
      {
        label: 'seven Pokémon',
        team: Array.from({ length: 7 }, () => 'Pikachu\n- Thunderbolt').join('\n\n'),
        expect: 'at most six',
      },
      { label: 'unknown species', team: 'Notamon\nAbility: Static\n- Tackle', expect: 'Unknown Pokémon' },
      { label: 'no moves', team: 'Pikachu\nAbility: Static', expect: 'Pikachu has no moves.' },
      {
        label: 'five moves',
        team: 'Pikachu\nAbility: Static\n- Thunderbolt\n- Quick Attack\n- Iron Tail\n- Volt Switch\n- Surf',
        expect: 'more than four moves',
      },
      { label: 'unknown move', team: 'Pikachu\nAbility: Static\n- Fakemove', expect: 'Unknown move' },
      {
        label: 'unknown item',
        team: 'Pikachu @ Zzzzzz\nAbility: Static\n- Thunderbolt',
        expect: 'Unknown item',
      },
      {
        label: 'unknown ability',
        team: 'Pikachu\nAbility: Zzzzzz\n- Thunderbolt',
        expect: 'Unknown ability',
      },
      {
        label: 'unknown nature',
        team: 'Pikachu\nAbility: Static\nZzzzzz Nature\n- Thunderbolt',
        expect: 'Unknown nature',
      },
    ];

    for (const entry of bad) {
      const token = entry.token ?? nextToken();
      const res = await joinRoom(baseUrl, code, { token, name: 'Bad', team: entry.team });
      expect(res.error, entry.label).toMatchObject({ type: 'error', fatal: true });
      expect(res.error!.message, entry.label).toContain(entry.expect);
      const closed = await res.sock.waitClosed();
      if (entry.label === 'short token') expect(closed.code).toBe(4001);
      else expect(closed.code).toBe(4002);
    }
    // A rejected player did not take a seat: two valid players still start a battle in this room.
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    expect(battle.host.joined!.seat).toBe('p1');
    expect(battle.guest.joined!.seat).toBe('p2');
  });

  it('rejects a third player when the room is full and keeps the battle running', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const third = await joinRoom(baseUrl, code, { token: nextToken(), name: 'Late', team: TEAM_TWO_A });
    expect(third.error).toMatchObject({ type: 'error', fatal: true });
    expect(third.error!.message).toContain('already full');
    expect((await third.sock.waitClosed()).code).toBe(4004);
    expect(battle.hostSock.isOpen).toBe(true);
    expect(battle.guestSock.isOpen).toBe(true);

    // Original pair still plays normally.
    await chooseLeads(battle, 0, 0);
    const after = await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0));
    expect(after.host.request.active[0].moves[0].id).toBe('calmmind');
    expect(after.guest.request.active[0].moves[0].id).toBe('splash');
  });

  it('ignores malformed, oversized and pre-join messages on a room socket', async () => {
    const code = nextRoom();
    const sock = await openSocket(wsUrl(baseUrl, `/api/room?code=${code}`));
    sock.sendRaw('{not json');
    sock.sendRaw('x'.repeat(25000));
    sock.send({ type: 'choice', choice: 'move 1' });
    sock.send({ type: 'forfeit' });
    sock.send({ type: 'rematch' });
    sock.send({ type: 'totally-unknown' });
    await sleep(200);
    expect(sock.messages).toHaveLength(0);

    const mark = sock.mark();
    const token = nextToken();
    sock.send({ type: 'join', token, name: 'Ash', team: TEAM_STURDY });
    const joined = await sock.waitFor((m) => m.type === 'joined', { from: mark });
    expect(joined).toMatchObject({ seat: 'p1', you: 'Ash' });

    const guest = await joinRoom(baseUrl, code, { token: nextToken(), name: 'Gary', team: TEAM_FISH });
    expect(guest.joined).toBeTruthy();
    await sock.waitFor((m) => m.type === 'restart', { from: mark });
    const preview = await nextRequest(sock, mark, (r) => !!r.teamPreview);
    expect(preview.request.side.id).toBe('p1');
  });

  it('replaces the old socket when the same token connects twice while waiting', async () => {
    const code = nextRoom();
    const token = nextToken();
    const first = await joinRoom(baseUrl, code, { token, name: 'Ash', team: TEAM_STURDY });
    expect(first.joined!.seat).toBe('p1');

    const second = await joinRoom(baseUrl, code, { token, name: 'Ash Two', team: TEAM_FISH });
    expect(second.joined).toMatchObject({ seat: 'p1', you: 'Ash Two', started: false });
    const closed = await first.sock.waitClosed();
    expect(closed.code).toBe(4003);

    const guest = await joinRoom(baseUrl, code, { token: nextToken(), name: 'Gary', team: TEAM_FISH });
    expect(guest.joined!.seat).toBe('p2');
    await second.sock.waitFor((m) => m.type === 'restart');
    await guest.sock.waitFor((m) => m.type === 'restart');
    // The updated name/team from the replacement connection was used to start the battle.
    const preview = await nextRequest(second.sock, 0, (r) => !!r.teamPreview);
    const text = textSince(second.sock, 0);
    expect(text).toContain('|player|p1|Ash Two|');
    expect(preview.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Magikarp', 'Feebas']);
  });

  it('frees a waiting host seat when they leave, and lower-case room codes hit the same room', async () => {
    const code = nextRoom();
    const first = await joinRoom(baseUrl, code, { token: nextToken(), name: 'First', team: TEAM_STURDY });
    expect(first.joined!.seat).toBe('p1');
    await first.sock.closeAndWait();
    await sleep(150);

    const second = await joinRoom(baseUrl, code.toUpperCase(), { token: nextToken(), name: 'Second', team: TEAM_FISH });
    expect(second.joined).toMatchObject({ seat: 'p1', started: false, opponent: null });
    const third = await joinRoom(baseUrl, code.toLowerCase(), { token: nextToken(), name: 'Third', team: TEAM_STURDY });
    expect(third.joined).toMatchObject({ seat: 'p2', opponent: 'Second' });
    await second.sock.waitFor((m) => m.type === 'restart');
    await third.sock.waitFor((m) => m.type === 'restart');
    const req = await nextRequest(third.sock, 0, (r) => !!r.teamPreview);
    expect(req.request.side.id).toBe('p2');
  });

  it('sanitizes trainer names and truncates them to 20 characters', async () => {
    const code = nextRoom();
    const host = await joinRoom(baseUrl, code, {
      token: nextToken(),
      name: '  As|h\u0000\u0007  ',
      team: TEAM_STURDY,
    });
    expect(host.joined!.you).toBe('As h');
    const longName = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const guest = await joinRoom(baseUrl, code, { token: nextToken(), name: longName, team: TEAM_FISH });
    expect(guest.joined!).toMatchObject({ you: 'ABCDEFGHIJKLMNOPQRST', opponent: 'As h' });
    await host.sock.waitFor((m) => m.type === 'restart');
    await nextRequest(host.sock, 0, (r) => !!r.teamPreview);
    const text = textSince(host.sock, 0);
    expect(text).toContain('|player|p1|As h|');
    expect(text).toContain('|player|p2|ABCDEFGHIJKLMNOPQRST|');
  });
});

describe('battle flow: preview, turns, moves and state sync', () => {
  it('honours lead order, then resolves a turn with PP usage, logs and live client state', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_TWO_A },
      { name: 'Gary', team: TEAM_TWO_B },
    );

    // Pick the second Pokémon as lead for both players.
    const afterLeads = await chooseLeads(battle, 1, 1);
    const hostReq = afterLeads.host.request;
    const guestReq = afterLeads.guest.request;
    expect(hostReq.active[0].moves.map((m: any) => m.id)).toEqual(['earthquake', 'outrage', 'stoneedge', 'firefang']);
    expect(hostReq.side.pokemon.map((p: any) => [p.ident, p.active])).toEqual([
      ['p1: Garchomp', true],
      ['p1: Pikachu', false],
    ]);
    expect(guestReq.active[0].moves.map((m: any) => m.id)).toEqual(['gigadrain', 'sludgebomb', 'sleeppowder', 'synthesis']);
    expect(guestReq.side.pokemon.map((p: any) => [p.ident, p.active])).toEqual([
      ['p2: Venusaur', true],
      ['p2: Charizard', false],
    ]);
    expect(hostReq.active[0].canTerastallize).toBe('Ground');
    expect(guestReq.active[0].canTerastallize).toBe('Grass');

    const hostText = textSince(battle.hostSock, 0);
    const guestText = textSince(battle.guestSock, 0);
    for (const text of [hostText, guestText]) {
      expect(text).toContain('|switch|p1a: Garchomp|Garchomp, M|357/357');
      expect(text).toContain('|switch|p2a: Venusaur|Venusaur, F|364/364');
      expect(text).toContain('|turn|1');
    }

    const next = await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0), (r) => !!r.active);
    const hostTurn2 = next.host.request;
    const guestTurn2 = next.guest.request;
    expect(hostTurn2.active[0].moves[0]).toMatchObject({ id: 'earthquake', pp: hostReq.active[0].moves[0].pp - 1 });
    expect(guestTurn2.active[0].moves[0]).toMatchObject({ id: 'gigadrain', pp: guestReq.active[0].moves[0].pp - 1 });
    expect(hostTurn2.side.pokemon[0].moves[0].pp).toBe(hostReq.side.pokemon[0].moves[0].pp);

    for (const sock of [battle.hostSock, battle.guestSock]) {
      const text = textSince(sock, 0);
      expect(text).toContain('|move|p1a: Garchomp|Earthquake|p2a: Venusaur');
      expect(text).toContain('|move|p2a: Venusaur|Giga Drain|p1a: Garchomp');
      expect(text).toContain('|turn|2');
      expect(text).not.toContain('|error|');
    }

    const hostState = parseAll(battle.hostSock, 'p1');
    expect(hostState).toMatchObject({
      mySide: 'p1',
      turn: 2,
      finished: false,
      error: null,
      playerNames: { p1: 'Ash', p2: 'Gary' },
    });
    expect(hostState.sides.p1.mons.map((m) => [m.name, m.active])).toEqual([
      ['Garchomp', true],
      ['Pikachu', false],
    ]);
    // On the host's client, the opponent's roster keeps poke-line order until their own request syncs it.
    expect(hostState.sides.p2.mons.map((m) => [m.name, m.active])).toEqual([
      ['Charizard', false],
      ['Venusaur', true],
    ]);
    const hostGarchomp = hostState.sides.p1.mons[0];
    const hostVenusaur = hostState.sides.p2.mons[1];
    expect(hostGarchomp.hp).toBeLessThan(hostGarchomp.maxhp);
    expect(hostGarchomp.hp).toBeGreaterThan(0);
    expect(hostVenusaur.hp).toBeLessThan(hostVenusaur.maxhp);
    expect(hostVenusaur.hp).toBeGreaterThan(0);
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'You: Garchomp was sent out!',
        'Foe: Venusaur was sent out!',
        'Turn 1',
        'You: Garchomp used Earthquake!',
        'Foe: Venusaur used Giga Drain!',
        'Turn 2',
      ]),
    );
    expect(hostState.request?.active?.[0].moves[0].id).toBe('earthquake');

    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState.mySide).toBe('p2');
    expect(guestState.turn).toBe(2);
    // The guest's own roster follows their latest request order (active first).
    expect(guestState.sides.p2.mons.map((m) => [m.name, m.active])).toEqual([
      ['Venusaur', true],
      ['Charizard', false],
    ]);
    expect(guestState.sides.p1.mons[1].name).toBe('Garchomp');
    expect(guestState.sides.p1.mons[1].hp).toBe(hostGarchomp.hp);
    expect(guestState.sides.p2.mons[0].hp).toBe(hostVenusaur.hp);
    expect(guestState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['Foe: Garchomp used Earthquake!', 'You: Venusaur used Giga Drain!']),
    );
    expect(guestState.request?.active?.[0].moves[0].pp).toBe(guestTurn2.active[0].moves[0].pp);
    // Both clients received the same public protocol lines (ignoring requests).
    const publicHost = linesSince(battle.hostSock).filter((l) => l.startsWith('|') && !l.startsWith('|request|'));
    const publicGuest = linesSince(battle.guestSock).filter((l) => l.startsWith('|') && !l.startsWith('|request|'));
    expect(publicHost).toEqual(publicGuest);
  });

  it('supports voluntary switching and choice-locked moves (Outrage)', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_TWO_A },
      { name: 'Gary', team: TEAM_STURDY },
    );
    const started = await chooseLeads(battle, 0, 0); // Pikachu vs Lugia
    expect(started.host.request.side.pokemon.find((p: any) => p.active).ident).toBe('p1: Pikachu');

    // Turn 1: host voluntarily switches to Garchomp while Lugia Calm Minds.
    const afterSwitch = await chooseBoth(
      battle.hostSock,
      battle.guestSock,
      buildSwitchChoice(1),
      buildMoveChoice(0),
    );
    expect(afterSwitch.host.request.active[0].moves.map((m: any) => m.id)).toEqual([
      'earthquake',
      'outrage',
      'stoneedge',
      'firefang',
    ]);
    expect(afterSwitch.host.request.side.pokemon.find((p: any) => p.active)).toMatchObject({
      ident: 'p1: Garchomp',
      condition: '357/357',
    });
    expect(afterSwitch.guest.request.side.pokemon.find((p: any) => p.active)).toMatchObject({
      ident: 'p2: Lugia',
    });
    for (const sock of [battle.hostSock, battle.guestSock]) {
      const text = textSince(sock, 0);
      expect(text).toContain('|switch|p1a: Garchomp|Garchomp, M|357/357');
      expect(text).toContain('|move|p2a: Lugia|Calm Mind|p2a: Lugia');
    }

    // Turn 2: Garchomp locks itself into Outrage.
    const afterOutrage = await chooseBoth(
      battle.hostSock,
      battle.guestSock,
      buildMoveChoice(1),
      buildMoveChoice(0),
    );
    const hostReq = afterOutrage.host.request;
    expect(hostReq.active[0].moves.map((m: any) => m.id)).toEqual(['outrage']);

    const hostState = parseAll(battle.hostSock, 'p1');
    // Own roster is synced from the latest request, which lists the active mon first.
    expect(hostState.sides.p1.mons.map((m) => [m.name, m.active, m.fainted])).toEqual([
      ['Garchomp', true, false],
      ['Pikachu', false, false],
    ]);
    expect(hostState.sides.p1.mons[0].hp).toBe(357);
    // The opponent's roster keeps poke-line order on our client (Lugia bid, Ceruledge bench).
    expect(hostState.sides.p2.mons.map((m) => [m.name, m.active])).toEqual([
      ['Lugia', true],
      ['Ceruledge', false],
    ]);
    expect(hostState.sides.p2.mons[0].hp).toBeLessThan(hostState.sides.p2.mons[0].maxhp);
    expect(hostState.sides.p2.mons[0].hp).toBeGreaterThan(0);
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'You: Pikachu was sent out!',
        'Foe: Lugia was sent out!',
        'You: Garchomp was sent out!',
        'You: Garchomp used Outrage!',
        'Foe: Lugia’s Sp. Atk rose!',
        'Foe: Lugia’s Sp. Def rose!',
      ]),
    );
  });

  it('terastallizes once, logs it for both players, and updates both clients', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    expect(leads.host.request.active[0].canTerastallize).toBe('Psychic');
    expect(leads.guest.request.active[0].moves[0]).toMatchObject({ id: 'splash' });

    const hostFrom = battle.hostSock.mark();
    const guestFrom = battle.guestSock.mark();
    const next = await chooseBoth(
      battle.hostSock,
      battle.guestSock,
      buildMoveChoice(0, true), // Calm Mind + terastallize
      buildMoveChoice(0),
      (r) => !!r.active,
    );
    expect(next.host.request.active[0].canTerastallize).toBeUndefined();
    expect(next.host.request.side.pokemon[0].terastallized).toBe('Psychic');
    expect(next.guest.request.side.pokemon[0].condition).toMatch(/\/\d+/);

    for (const sock of [battle.hostSock, battle.guestSock]) {
      const text = textSince(sock, 0);
      expect(text).toContain('|-terastallize|p1a: Lugia|Psychic');
      expect(text).toContain('|turn|2');
    }
    expect(textSince(battle.hostSock, hostFrom)).toContain('|move|p1a: Lugia|Calm Mind');
    expect(textSince(battle.guestSock, guestFrom)).toContain('|move|p2a: Magikarp|Splash');

    const hostState = parseAll(battle.hostSock, 'p1');
    expect(hostState.sides.p1.mons[0]).toMatchObject({ name: 'Lugia', terastallized: 'Psychic', active: true });
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'You: Lugia terastallized into the Psychic type!',
        'Foe: Magikarp used Splash!',
        'You: Lugia’s Sp. Atk rose!',
        'You: Lugia’s Sp. Def rose!',
        'Turn 2',
      ]),
    );
    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState.sides.p1.mons[0].terastallized).toBe('Psychic');
    expect(guestState.log.map((l) => l.text)).toContain('Foe: Lugia terastallized into the Psychic type!');

    // Tera is a one-time resource: the host's next request no longer offers it (keep Magikarp alive).
    const next2 = await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0));
    expect(next2.host.request.active[0].canTerastallize).toBeUndefined();
    expect(next2.guest.request.active[0].canTerastallize).toBe('Water');
  });

  it('sets snow/weather and Aurora Veil for both clients with correct side wording', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_ABOMASNOW },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    const leadsHostAuroraPp = leads.host.request.active[0].moves[0].pp;
    expect(leads.host.request.active[0].moves[0].id).toBe('auroraveil');
    // Snow Warning fires as soon as Abomasnow is chosen as the lead.
    for (const [sock, seat] of [
      [battle.hostSock, 'p1'],
      [battle.guestSock, 'p2'],
    ] as const) {
      const st = parseAll(sock, seat);
      expect(st.log.map((l) => l.text)).toContain('It started to snow!');
      expect(st.log.map((l) => l.text)).toContain(
        seat === 'p1' ? 'You: Abomasnow was sent out!' : 'Foe: Abomasnow was sent out!',
      );
      expect(textSince(sock, 0)).toContain('|-weather|Snowscape');
    }

    const next = await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0));
    expect(next.host.request.active[0].moves[0].id).toBe('auroraveil');
    expect(next.host.request.active[0].moves[0].pp).toBe(leadsHostAuroraPp - 1);
    expect(textSince(battle.hostSock, 0)).toContain('|-sidestart|p1: Ash|move: Aurora Veil');
    expect(textSince(battle.guestSock, 0)).toContain('|-sidestart|p1: Ash|move: Aurora Veil');

    const hostState = parseAll(battle.hostSock, 'p1');
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'You: Abomasnow used Aurora Veil!',
        'Aurora Veil was set up on your side!',
        'Turn 2',
      ]),
    );
    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'Foe: Abomasnow used Aurora Veil!',
        "Aurora Veil was set up on the foe's side!",
        'Turn 2',
      ]),
    );
    expect(hostState.sides.p1.mons[0]).toMatchObject({ name: 'Abomasnow', hp: 384, maxhp: 384 });
  });

  it('applies paralysis (status + request condition) from Thunder Wave', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_JOLTEON },
      { name: 'Gary', team: TEAM_FISH },
    );
    await chooseLeads(battle, 0, 0);
    const hostReqBefore = parseAll(battle.hostSock, 'p1').request;
    const next = await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0));
    expect(next.host.request.active[0].moves[0].pp).toBe(hostReqBefore!.active![0].moves[0].pp - 1);
    const guestActive = next.guest.request.side.pokemon.find((p: any) => p.active);
    expect(guestActive.condition).toMatch(/ par$/);

    expect(textSince(battle.hostSock, 0)).toContain('|-status|p2a: Magikarp|par');
    const hostState = parseAll(battle.hostSock, 'p1');
    const foe = hostState.sides.p2.mons.find((m) => m.active);
    expect(foe).toMatchObject({ name: 'Magikarp', status: 'par', fainted: false });
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['You: Jolteon used Thunder Wave!', 'Foe: Magikarp is paralyzed! It may be unable to move!']),
    );
    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState.sides.p2.mons[0].status).toBe('par');
    expect(guestState.log.map((l) => l.text)).toContain('You: Magikarp is paralyzed! It may be unable to move!');
  });

  it('handles fainting, wait + forced switch requests, the second faint, win control and post-game choices', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_MEWTWO },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    expect(leads.host.request.active[0].moves[0]).toMatchObject({ id: 'psychic' });
    expect(leads.guest.request.side.pokemon.map((p: any) => p.ident)).toEqual(['p2: Magikarp', 'p2: Feebas']);

    // Turn 1: Magikarp faints. Host gets a wait request, guest gets forceSwitch.
    const hostFrom = battle.hostSock.mark();
    const guestFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const guestForce = await nextRequest(battle.guestSock, guestFrom, (r) => !!r.forceSwitch?.[0], {
      label: 'guest forced switch',
    });
    expect(guestForce.request.forceSwitch).toEqual([true]);
    expect(guestForce.request.side.pokemon[0].condition).toBe('0 fnt');
    expect(guestForce.request.side.pokemon[1].condition).not.toMatch(/^0\b/);

    const hostWait = await battle.hostSock.waitFor(
      (m) =>
        m.type === 'chunk' &&
        chunkLines(m).some((line) => {
          if (!line.startsWith('|request|')) return false;
          try {
            return JSON.parse(line.slice('|request|'.length)).wait === true;
          } catch {
            return false;
          }
        }),
      { from: hostFrom, label: 'host wait request' },
    );
    expect(hostWait).toBeTruthy();
    expect(textSince(battle.guestSock, guestFrom)).toContain('|faint|p2a: Magikarp');

    // Guest switches in Feebas; both players get turn 2.
    const g2From = battle.guestSock.mark();
    const h2From = battle.hostSock.mark();
    battle.guestSock.send({ type: 'choice', choice: buildSwitchChoice(1) });
    const [h2, g2] = await Promise.all([
      nextRequest(battle.hostSock, h2From, (r) => !!r.active, { label: 'host turn 2' }),
      nextRequest(battle.guestSock, g2From, (r) => !!r.active, { label: 'guest turn 2' }),
    ]);
    expect(h2.request.active[0].moves[0].id).toBe('psychic');
    expect(g2.request.side.pokemon.find((p: any) => p.active).ident).toBe('p2: Feebas');
    expect(g2.request.side.pokemon.find((p: any) => p.ident === 'p2: Magikarp').condition).toBe('0 fnt');
    expect(textSince(battle.hostSock, h2From)).toContain('|switch|p2a: Feebas|Feebas, L1, F|');

    // Turn 2: Feebas faints too, ending the battle with host as winner.
    const h3From = battle.hostSock.mark();
    const g3From = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const [overHost, overGuest] = await Promise.all([
      waitForControl(battle.hostSock, 'over', h3From, { label: 'host over' }),
      waitForControl(battle.guestSock, 'over', g3From, { label: 'guest over' }),
    ]);
    expect(overHost.result).toEqual({ winnerSeat: 'p1', reason: 'battle' });
    expect(overGuest.result).toEqual({ winnerSeat: 'p1', reason: 'battle' });

    // Win chunk arrives before the over control on every socket.
    const hostOverIndex = battle.hostSock.messages.indexOf(overHost);
    const guestOverIndex = battle.guestSock.messages.indexOf(overGuest);
    expect(battle.hostSock.messages.slice(0, hostOverIndex).some((m) => chunkLines(m).some((l) => l.startsWith('|win|')))).toBe(true);
    expect(battle.guestSock.messages.slice(0, guestOverIndex).some((m) => chunkLines(m).some((l) => l === '|tie' || l.startsWith('|win|')))).toBe(true);

    const hostState = parseAll(battle.hostSock, 'p1');
    expect(hostState).toMatchObject({
      finished: true,
      finishedReason: 'battle',
      winnerSeat: 'p1',
      turn: 2,
      request: null,
      error: null,
      mySide: 'p1',
    });
    expect(battleOutcome(hostState)).toBe('win');
    expect(hostState.sides.p2.mons.every((m) => m.fainted)).toBe(true);
    expect(hostState.sides.p1.mons[0].hp).toBeGreaterThan(0);
    expect(hostState.log.at(-1)).toMatchObject({ kind: 'win', text: '🏆 Ash wins!' });
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining([
        'You: Mewtwo used Psychic!',
        'Foe: Magikarp fainted!',
        'Foe: Feebas was sent out!',
        'Foe: Feebas fainted!',
      ]),
    );

    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState).toMatchObject({ finished: true, finishedReason: 'battle', winnerSeat: 'p1' });
    expect(battleOutcome(guestState)).toBe('lose');
    expect(guestState.log.at(-1)).toMatchObject({ kind: 'win', text: '🏆 Ash wins!' });
    expect(guestState.sides.p2.mons.every((m) => m.fainted)).toBe(true);

    // Choices after the battle ended do nothing.
    const afterOver = [battle.hostSock.mark(), battle.guestSock.mark()];
    battle.hostSock.send({ type: 'choice', choice: 'move 1' });
    battle.guestSock.send({ type: 'choice', choice: 'move 1' });
    await sleep(200);
    expect(battle.hostSock.messages.slice(afterOver[0])).toEqual([]);
    expect(battle.guestSock.messages.slice(afterOver[1])).toEqual([]);
  });

  it('rejects invalid choice strings and sends actionable engine errors for impossible moves', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    const hostPp = leads.host.request.active[0].moves[0].pp;
    const guestPp = leads.guest.request.active[0].moves[0].pp;

    // Control-level validation (does not reach the engine or consume the request).
    for (const badChoice of ['move 9', 'switch 0', 'switch 7', 'team ', 'team 1234567', 'teleport', '']) {
      const from = battle.hostSock.mark();
      battle.hostSock.send({ type: 'choice', choice: badChoice });
      const err = await battle.hostSock.waitFor((m) => m.type === 'error', { from, label: `control error for ${badChoice}` });
      expect(err.message).toBe('Invalid choice.');
    }
    // Raw non-JSON and unknown message types are silently ignored.
    const garbageFrom = battle.guestSock.mark();
    battle.guestSock.sendRaw('not json');
    battle.guestSock.send({ type: 'sing', song: 'x' });
    await sleep(120);
    expect(battle.guestSock.messages.slice(garbageFrom)).toEqual([]);

    // Engine-level error: guest only has one move, so "move 4" passes the regex but is invalid.
    const guestFrom = battle.guestSock.mark();
    const hostFrom = battle.hostSock.mark();
    battle.guestSock.send({ type: 'choice', choice: 'move 4' });
    const guestError = await waitForLine(battle.guestSock, (l) => l.startsWith('|error|'), guestFrom, {
      label: 'guest engine error',
    });
    expect(guestError.line).toContain('Invalid choice');
    await sleep(120);
    expect(textSince(battle.hostSock, hostFrom)).not.toContain('|error|');

    // The error did not consume the guest's turn: valid choices still resolve turn 1.
    const host2From = battle.hostSock.mark();
    const guest2From = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const [h2, g2] = await Promise.all([
      nextRequest(battle.hostSock, host2From, (r) => !!r.active),
      nextRequest(battle.guestSock, guest2From, (r) => !!r.active),
    ]);
    expect(h2.request.active[0].moves[0].pp).toBe(hostPp - 1);
    expect(g2.request.active[0].moves[0].pp).toBe(guestPp - 1);
    expect(textSince(battle.hostSock, 0)).toContain('|turn|2');

    // Forfeiting through a choice string also works.
    const h3From = battle.hostSock.mark();
    const g3From = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: 'forfeit' });
    const [oh, og] = await Promise.all([
      waitForControl(battle.hostSock, 'over', h3From),
      waitForControl(battle.guestSock, 'over', g3From),
    ]);
    expect(oh.result).toEqual({ winnerSeat: 'p2', reason: 'forfeit', forfeitedBy: 'p1' });
    expect(og.result).toEqual(oh.result);
  });

  it('renames duplicate trainer names so |win| maps to the right seat', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Trainer', team: TEAM_FISH_ONE },
      { name: 'Trainer', team: TEAM_MEWTWO },
    );
    await chooseLeads(battle, 0, 0);
    for (const sock of [battle.hostSock, battle.guestSock]) {
      const text = textSince(sock, 0);
      expect(text).toContain('|player|p1|Trainer|');
      expect(text).toContain('|player|p2|Trainer (2)|');
    }
    const hFrom = battle.hostSock.mark();
    const gFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const [oh, og] = await Promise.all([
      waitForControl(battle.hostSock, 'over', hFrom),
      waitForControl(battle.guestSock, 'over', gFrom),
    ]);
    expect(oh.result).toEqual({ winnerSeat: 'p2', reason: 'battle' });
    expect(og.result).toEqual(oh.result);
    expect(textSince(battle.guestSock, 0)).toContain('|win|Trainer (2)');
    const guestState = parseAll(battle.guestSock, 'p2');
    expect(guestState).toMatchObject({ finished: true, winnerSeat: 'p2' });
    expect(battleOutcome(guestState)).toBe('win');
    expect(battleOutcome(parseAll(battle.hostSock, 'p1'))).toBe('lose');
  });
});

describe('forfeit, rematch and reset', () => {
  it('forfeits from either side, broadcasts the same result, and allows rematch voting', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    await chooseLeads(battle, 0, 0);
    const hFrom = battle.hostSock.mark();
    const gFrom = battle.guestSock.mark();
    battle.guestSock.send({ type: 'forfeit' });
    const [oh, og] = await Promise.all([
      waitForControl(battle.hostSock, 'over', hFrom),
      waitForControl(battle.guestSock, 'over', gFrom),
    ]);
    expect(oh.result).toEqual({ winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    expect(og.result).toEqual(oh.result);

    const hostState = applyOver(parseAll(battle.hostSock, 'p1'), oh.result);
    const guestState = applyOver(parseAll(battle.guestSock, 'p2'), og.result);
    expect(hostState).toMatchObject({ finished: true, finishedReason: 'forfeit', winnerSeat: 'p1', forfeitedBy: 'p2' });
    expect(battleOutcome(hostState)).toBe('win');
    expect(hostState.log.at(-1)?.text).toBe('Your opponent forfeited the battle.');
    expect(battleOutcome(guestState)).toBe('lose');
    expect(guestState.log.at(-1)?.text).toBe('You forfeited the battle.');

    // One rematch vote (and duplicates) waits; both votes restart a fresh battle.
    const hostFrom = battle.hostSock.mark();
    const guestFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'rematch' });
    battle.hostSock.send({ type: 'rematch' });
    const waiting = await battle.hostSock.waitFor((m) => m.type === 'rematch-waiting', { from: hostFrom });
    expect(waiting.votes).toEqual(['p1']);
    const waitingGuest = await battle.guestSock.waitFor((m) => m.type === 'rematch-waiting', { from: guestFrom });
    expect(waitingGuest.votes).toEqual(['p1']);
    await sleep(150);
    expect(battle.hostSock.messages.slice(hostFrom).some((m) => m.type === 'restart')).toBe(false);

    const restartFromHost = battle.hostSock.mark();
    const restartFromGuest = battle.guestSock.mark();
    battle.guestSock.send({ type: 'rematch' });
    await battle.hostSock.waitFor((m) => m.type === 'restart', { from: restartFromHost });
    await battle.guestSock.waitFor((m) => m.type === 'restart', { from: restartFromGuest });

    const freshHost = resetForRematch(hostState);
    const freshGuest = resetForRematch(guestState);
    const hostPreview = await nextRequest(battle.hostSock, restartFromHost, (r) => !!r.teamPreview);
    const guestPreview = await nextRequest(battle.guestSock, restartFromGuest, (r) => !!r.teamPreview);
    expect(hostPreview.request.side.pokemon).toHaveLength(2);
    expect(guestPreview.request.side.pokemon).toHaveLength(2);
    expect(hostPreview.request.side.pokemon.every((p: any) => !p.condition.startsWith('0'))).toBe(true);

    // Rematch is a completely fresh battle: pick leads again and reach turn 1.
    const hLeads = await chooseLeads(
      {
        hostSock: battle.hostSock,
        guestSock: battle.guestSock,
        hostReq: { ...hostPreview, index: battle.hostSock.messages.indexOf(hostPreview.message) },
        guestReq: { ...guestPreview, index: battle.guestSock.messages.indexOf(guestPreview.message) },
      },
      0,
      0,
    );
    expect(hLeads.host.request.active[0].moves[0].id).toBe('calmmind');
    expect(hLeads.guest.request.active[0].moves[0].id).toBe('splash');
    const hostAfter = parseFrom(battle.hostSock, restartFromHost, 'p1', freshHost);
    expect(hostAfter).toMatchObject({ finished: false, winnerSeat: null, turn: 1, finishedReason: null });
    expect(hostAfter.log.map((l) => l.text)).toEqual(expect.arrayContaining(['Turn 1']));
    expect(hostAfter.log.some((l) => l.text.includes('forfeited'))).toBe(false);
    const guestAfter = parseFrom(battle.guestSock, restartFromGuest, 'p2', freshGuest);
    expect(guestAfter).toMatchObject({ finished: false, turn: 1 });
    expect(guestAfter.log.some((l) => l.text.includes('forfeited'))).toBe(false);
  });

  it('keeps the room usable after a normal win and resets it once both players have left', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_MEWTWO },
      { name: 'Gary', team: TEAM_FISH },
    );
    await chooseLeads(battle, 0, 0);
    // Turn 1: Magikarp faints; guest must switch, host waits.
    const hFrom = battle.hostSock.mark();
    const gFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const gForce = await nextRequest(battle.guestSock, gFrom, (r) => !!r.forceSwitch?.[0]);
    expect(gForce.request.forceSwitch).toEqual([true]);
    const hWait = await battle.hostSock.waitFor(
      (m) =>
        m.type === 'chunk' &&
        chunkLines(m).some((line) => {
          if (!line.startsWith('|request|')) return false;
          try {
            return JSON.parse(line.slice('|request|'.length)).wait === true;
          } catch {
            return false;
          }
        }),
      { from: hFrom, label: 'host wait request after first faint' },
    );
    expect(hWait).toBeTruthy();
    // Guest switches in Feebas; both get turn 2.
    const gSwitchFrom = battle.guestSock.mark();
    battle.guestSock.send({ type: 'choice', choice: buildSwitchChoice(1) });
    await Promise.all([
      nextRequest(battle.hostSock, hFrom, (r) => !!r.active, { label: 'host turn 2' }),
      nextRequest(battle.guestSock, gSwitchFrom, (r) => !!r.active, { label: 'guest turn 2' }),
    ]);
    // Turn 2: Feebas faints too; battle ends with host winning.
    const hWinFrom = battle.hostSock.mark();
    const gWinFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const oh = await waitForControl(battle.hostSock, 'over', hWinFrom);
    const og = await waitForControl(battle.guestSock, 'over', gWinFrom);
    expect(oh.result).toEqual({ winnerSeat: 'p1', reason: 'battle' });
    expect(og.result).toEqual(oh.result);

    // Both leave after the battle; the room should now be reusable by brand-new players.
    await battle.hostSock.closeAndWait();
    await battle.guestSock.closeAndWait();
    await sleep(300);

    let newHost: Awaited<ReturnType<typeof joinRoom>> | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const attemptJoin = await joinRoom(baseUrl, code, { name: 'NewAsh', team: TEAM_FISH });
      if (attemptJoin.joined) {
        newHost = attemptJoin;
        break;
      }
      await attemptJoin.sock.closeAndWait();
      await sleep(150);
    }
    expect(newHost, 'room should reset after both finished players disconnect').not.toBeNull();
    expect(newHost!.joined).toMatchObject({ seat: 'p1', started: false, opponent: null });
    const newGuest = await joinRoom(baseUrl, code, { name: 'NewGary', team: TEAM_STURDY });
    expect(newGuest.joined).toMatchObject({ seat: 'p2', started: false, opponent: 'NewAsh' });
    await newHost!.sock.waitFor((m) => m.type === 'restart');
    await newGuest.sock.waitFor((m) => m.type === 'restart');
    const preview = await nextRequest(newGuest.sock, 0, (r) => !!r.teamPreview);
    expect(preview.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Lugia', 'Ceruledge']);
    expect(textSince(newHost!.sock, 0)).toContain('|player|p1|NewAsh|');
  });
});

describe('reconnects and resync transcripts', () => {
  it('reconnects mid-battle before choosing: full transcript, awaiting=true, and play continues', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    const hostPp = leads.host.request.active[0].moves[0].pp;
    const guestPp = leads.guest.request.active[0].moves[0].pp;
    const hostFrom = battle.hostSock.mark();
    const guestToken = battle.guest.token;

    await battle.guestSock.closeAndWait();
    const left = await battle.hostSock.waitFor((m) => m.type === 'opponent-left', { from: hostFrom });
    expect(left).toMatchObject({ type: 'opponent-left' });
    expect(battle.hostSock.isOpen).toBe(true);

    const guestBack = await joinRoom(baseUrl, code, {
      token: guestToken,
      name: 'Gary',
      team: TEAM_FISH,
    });
    const gj = guestBack.joined!;
    expect(gj).toMatchObject({
      type: 'joined',
      seat: 'p2',
      started: true,
      finished: false,
      awaiting: true,
      opponent: 'Ash',
      opponentConnected: true,
      result: null,
    });
    expect(gj.transcript).toContain('|player|p1|Ash|');
    expect(gj.transcript).toContain('|player|p2|Gary|');
    expect(gj.transcript).toContain('|switch|p1a: Lugia');
    expect(gj.transcript).toContain('|switch|p2a: Magikarp');
    expect(gj.transcript).toContain('|turn|1');
    expect(gj.transcript).toContain('|request|');

    const rejoined = await battle.hostSock.waitFor((m) => m.type === 'opponent-joined', { from: hostFrom });
    expect(rejoined).toMatchObject({ name: 'Gary', reconnected: true });

    // Replaying the transcript rebuilds the exact live request on the client.
    const rebuilt = applyChunk(initialBattleState('p2'), gj.transcript);
    expect(rebuilt).toMatchObject({ mySide: 'p2', turn: 1, finished: false });
    expect(rebuilt.request?.teamPreview).toBeUndefined();
    expect(rebuilt.request?.active?.[0].moves[0].id).toBe('splash');
    expect(rebuilt.sides.p2.mons[0]).toMatchObject({ name: 'Magikarp', active: true });
    expect(rebuilt.sides.p1.mons[0]).toMatchObject({ name: 'Lugia', active: true });
    expect(rebuilt.playerNames).toEqual({ p1: 'Ash', p2: 'Gary' });
    expect(rebuilt.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['Foe: Lugia was sent out!', 'You: Magikarp was sent out!', 'Turn 1']),
    );

    // The reconnected socket can finish the turn normally.
    const afterJoin = guestBack.sock.mark();
    const hostChoiceFrom = battle.hostSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    guestBack.sock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const [h2, g2] = await Promise.all([
      nextRequest(battle.hostSock, hostChoiceFrom, (r) => !!r.active),
      nextRequest(guestBack.sock, afterJoin, (r) => !!r.active),
    ]);
    expect(h2.request.active[0].moves[0]).toMatchObject({ id: 'calmmind', pp: hostPp - 1 });
    expect(g2.request.active[0].moves[0]).toMatchObject({ id: 'splash', pp: guestPp - 1 });
    const finalGuest = parseFrom(guestBack.sock, afterJoin, 'p2', rebuilt);
    expect(finalGuest.turn).toBe(2);
    expect(finalGuest.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['Foe: Lugia used Calm Mind!', 'You: Magikarp used Splash!', 'Turn 2']),
    );
  });

  it('reconnects after already choosing: awaiting=false so clients can show the wait state', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const leads = await chooseLeads(battle, 0, 0);
    const hostPp = leads.host.request.active[0].moves[0].pp;
    const guestPp = leads.guest.request.active[0].moves[0].pp;
    const hostToken = battle.host.token;
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    await sleep(200);

    const guestFrom = battle.guestSock.mark();
    await battle.hostSock.closeAndWait();
    await battle.guestSock.waitFor((m) => m.type === 'opponent-left', { from: guestFrom });

    const hostBack = await joinRoom(baseUrl, code, { token: hostToken, name: 'Ash', team: TEAM_STURDY });
    const hj = hostBack.joined!;
    expect(hj).toMatchObject({
      seat: 'p1',
      started: true,
      finished: false,
      awaiting: false,
      opponent: 'Gary',
      opponentConnected: true,
    });
    expect(hj.transcript).toContain('|turn|1');
    expect(hj.transcript).not.toContain('|turn|2');
    const rejoined = await battle.guestSock.waitFor((m) => m.type === 'opponent-joined', { from: guestFrom });
    expect(rejoined).toMatchObject({ name: 'Ash', reconnected: true });

    // The client would show "waiting for opponent" when awaiting is false.
    let hostState = applyChunk(initialBattleState('p1'), hj.transcript);
    expect(hostState.turn).toBe(1);
    expect(hostState.request).not.toBeNull(); // transcript ends with the old request
    hostState = applyChunk(hostState, '|request|{"wait":true}');
    expect(hostState.request).toBeNull();

    // Guest now chooses; the reconnected host receives the turn 2 chunk.
    const hostMark = hostBack.sock.mark();
    const guestMark = battle.guestSock.mark();
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const [h2, g2] = await Promise.all([
      nextRequest(hostBack.sock, hostMark, (r) => !!r.active),
      nextRequest(battle.guestSock, guestMark, (r) => !!r.active),
    ]);
    expect(h2.request.active[0].moves[0]).toMatchObject({ id: 'calmmind', pp: hostPp - 1 });
    expect(g2.request.active[0].moves[0]).toMatchObject({ id: 'splash', pp: guestPp - 1 });
    hostState = parseFrom(hostBack.sock, hostMark, 'p1', hostState);
    expect(hostState).toMatchObject({ turn: 2, finished: false });
    expect(hostState.request?.active?.[0].moves[0].id).toBe('calmmind');
    expect(hostState.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['You: Lugia used Calm Mind!', 'Foe: Magikarp used Splash!', 'Turn 2']),
    );
  });

  it('reconnects after the battle ends: finished result, transcript and pending rematch vote persist', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_FISH_ONE },
      { name: 'Gary', team: TEAM_MEWTWO },
    );
    await chooseLeads(battle, 0, 0);
    const hFrom = battle.hostSock.mark();
    const gFrom = battle.guestSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battle.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const guestOver = await waitForControl(battle.guestSock, 'over', gFrom);
    expect(guestOver.result).toEqual({ winnerSeat: 'p2', reason: 'battle' });
    void hFrom;

    // Winner votes for a rematch before loser reconnects.
    const voteFrom = battle.guestSock.mark();
    battle.guestSock.send({ type: 'rematch' });
    const waiting = await battle.guestSock.waitFor((m) => m.type === 'rematch-waiting', { from: voteFrom });
    expect(waiting.votes).toEqual(['p2']);

    const guestWatch = battle.guestSock.mark();
    const hostToken = battle.host.token;
    await battle.hostSock.closeAndWait();
    await battle.guestSock.waitFor((m) => m.type === 'opponent-left', { from: guestWatch });

    const hostBack = await joinRoom(baseUrl, code, { token: hostToken, name: 'Ash', team: TEAM_FISH_ONE });
    const hj = hostBack.joined!;
    expect(hj).toMatchObject({
      seat: 'p1',
      started: true,
      finished: true,
      awaiting: false,
      result: { winnerSeat: 'p2', reason: 'battle' },
      rematchVotes: ['p2'],
    });
    expect(hj.transcript).toContain('|win|Gary');
    const rebuilt = applyOver(applyChunk(initialBattleState('p1'), hj.transcript), hj.result);
    expect(rebuilt).toMatchObject({ finished: true, finishedReason: 'battle', winnerSeat: 'p2' });
    expect(battleOutcome(rebuilt)).toBe('lose');
    expect(rebuilt.log.at(-1)?.text).toBe('🏆 Gary wins!');
    const rejoined = await battle.guestSock.waitFor((m) => m.type === 'opponent-joined', { from: guestWatch });
    expect(rejoined).toMatchObject({ name: 'Ash', reconnected: true });

    // Reconnected loser accepts the rematch; both get a clean restart.
    const hostRestartFrom = hostBack.sock.mark();
    const guestRestartFrom = battle.guestSock.mark();
    hostBack.sock.send({ type: 'rematch' });
    await hostBack.sock.waitFor((m) => m.type === 'restart', { from: hostRestartFrom });
    await battle.guestSock.waitFor((m) => m.type === 'restart', { from: guestRestartFrom });
    const hp = await nextRequest(hostBack.sock, hostRestartFrom, (r) => !!r.teamPreview);
    const gp = await nextRequest(battle.guestSock, guestRestartFrom, (r) => !!r.teamPreview);
    expect(hp.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Magikarp']);
    expect(gp.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Mewtwo']);
    expect(textSince(hostBack.sock, hostRestartFrom)).toContain('|player|p1|Ash|');
    expect(textSince(hostBack.sock, hostRestartFrom)).not.toContain('|win|Gary');
  });

  it('reconnecting while still waiting pre-battle works and old sockets are ignored after replacement', async () => {
    const code = nextRoom();
    const token = nextToken();
    const first = await joinRoom(baseUrl, code, { token, name: 'Ash', team: TEAM_STURDY });
    expect(first.joined!.seat).toBe('p1');
    await first.sock.closeAndWait();
    await sleep(150);

    const second = await joinRoom(baseUrl, code, { token, name: 'Ash Back', team: TEAM_TWO_A });
    expect(second.joined).toMatchObject({ seat: 'p1', started: false, finished: false, awaiting: false, opponent: null });
    expect(second.joined!.transcript).toBe('');

    const guest = await joinRoom(baseUrl, code, { token: nextToken(), name: 'Gary', team: TEAM_FISH });
    expect(guest.joined).toMatchObject({ seat: 'p2', opponent: 'Ash Back' });
    await second.sock.waitFor((m) => m.type === 'restart');
    const preview = await nextRequest(second.sock, 0, (r) => !!r.teamPreview);
    expect(preview.request.side.pokemon.map((p: any) => p.details.split(',')[0])).toEqual(['Pikachu', 'Garchomp']);
  });
});

describe('multiple concurrent players and room isolation', () => {
  it('auto-plays four simultaneous 6v6 random-team battles to completion', async () => {
    const rooms = Array.from({ length: 4 }, (_, i) => ({
      code: nextRoom(),
      hostTeam: exportTeam(randomTeam({ seed: 7000 + i * 2 })),
      guestTeam: exportTeam(randomTeam({ seed: 7001 + i * 2 })),
      hostName: `Red${i}`,
      guestName: `Blue${i}`,
    }));

    const finished = await Promise.all(
      rooms.map(async (room, i) => {
        const battle = await joinAndStart(
          baseUrl,
          room.code,
          { name: room.hostName, team: room.hostTeam },
          { name: room.guestName, team: room.guestTeam },
        );
        const hostAuto = startAutoPlayer(battle.hostSock);
        const guestAuto = startAutoPlayer(battle.guestSock);
        try {
          const [hostOver, guestOver] = await Promise.all([
            waitForControl(battle.hostSock, 'over', 0, { timeout: 90000, label: `room ${i} host over` }),
            waitForControl(battle.guestSock, 'over', 0, { timeout: 90000, label: `room ${i} guest over` }),
          ]);
          return { room, battle, hostOver, guestOver };
        } finally {
          hostAuto.stop();
          guestAuto.stop();
        }
      }),
    );

    for (const { room, battle, hostOver, guestOver } of finished) {
      expect(hostOver.result).toEqual(guestOver.result);
      const result = hostOver.result;
      expect(result.reason).toBe('battle');
      expect(['p1', 'p2', null]).toContain(result.winnerSeat);

      const hostText = textSince(battle.hostSock, 0);
      const guestText = textSince(battle.guestSock, 0);
      for (const text of [hostText, guestText]) {
        expect(text).not.toContain('|error|');
        expect(text).toContain(`|player|p1|${room.hostName}|`);
        expect(text).toContain(`|player|p2|${room.guestName}|`);
        expect(text).toContain('|teampreview');
        expect(text).toMatch(/\|turn\|\d+/);
        expect(text).toContain('|request|');
        expect(text).toContain('|win|');
      }

      const hostState = parseAll(battle.hostSock, 'p1');
      const guestState = parseAll(battle.guestSock, 'p2');
      expect(hostState.finished).toBe(true);
      expect(guestState.finished).toBe(true);
      expect(hostState.finishedReason).toBe('battle');
      expect(guestState.finishedReason).toBe('battle');
      expect(hostState.winnerSeat).toBe(result.winnerSeat);
      expect(guestState.winnerSeat).toBe(result.winnerSeat);
      expect(hostState.turn).toBeGreaterThanOrEqual(1);
      expect(hostState.playerNames).toEqual({ p1: room.hostName, p2: room.guestName });
      expect(hostState.sides.p1.mons).toHaveLength(6);
      expect(hostState.sides.p2.mons).toHaveLength(6);
      expect(hostState.log.some((l) => l.kind === 'win')).toBe(true);
      expect(hostState.log.filter((l) => l.kind === 'turn').length).toBeGreaterThanOrEqual(1);
      expect(hostState.log.some((l) => l.kind === 'move')).toBe(true);

      const hostOutcome = battleOutcome(hostState);
      const guestOutcome = battleOutcome(guestState);
      if (result.winnerSeat === 'p1') {
        expect(hostOutcome).toBe('win');
        expect(guestOutcome).toBe('lose');
      } else if (result.winnerSeat === 'p2') {
        expect(hostOutcome).toBe('lose');
        expect(guestOutcome).toBe('win');
      } else {
        expect(hostOutcome).toBe('tie');
        expect(guestOutcome).toBe('tie');
      }
    }
  }, 150000);

  it('isolates independent rooms from each other', async () => {
    const codeA = nextRoom();
    const codeB = nextRoom();
    const [battleA, battleB] = await Promise.all([
      joinAndStart(baseUrl, codeA, { name: 'AshA', team: TEAM_STURDY }, { name: 'GaryA', team: TEAM_FISH }),
      joinAndStart(baseUrl, codeB, { name: 'AshB', team: TEAM_MEWTWO }, { name: 'GaryB', team: TEAM_FISH }),
    ]);
    await Promise.all([chooseLeads(battleA, 0, 0), chooseLeads(battleB, 0, 0)]);

    // Forfeit room A only.
    const aFrom = battleA.guestSock.mark();
    const bFrom = battleB.guestSock.mark();
    battleA.guestSock.send({ type: 'forfeit' });
    const overA = await waitForControl(battleA.guestSock, 'over', aFrom);
    expect(overA.result).toEqual({ winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    await sleep(200);
    expect(battleB.guestSock.messages.slice(bFrom).some((m) => m.type === 'over')).toBe(false);
    expect(battleB.hostSock.isOpen).toBe(true);
    expect(battleB.guestSock.isOpen).toBe(true);

    // Room B is still on turn 1 and finishes normally.
    const hostB = parseAll(battleB.hostSock, 'p1');
    expect(hostB).toMatchObject({ finished: false, turn: 1 });
    expect(hostB.request?.active?.[0].moves[0].id).toBe('psychic');
    expect(textSince(battleB.hostSock, 0)).not.toContain('AshA');
    expect(textSince(battleB.hostSock, 0)).not.toContain('GaryA');
    expect(textSince(battleA.hostSock, 0)).not.toContain('AshB');
    expect(textSince(battleA.hostSock, 0)).not.toContain('GaryB');

    const bhFrom = battleB.hostSock.mark();
    const bgFrom = battleB.guestSock.mark();
    battleB.hostSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    battleB.guestSock.send({ type: 'choice', choice: buildMoveChoice(0) });
    const guestForce = await nextRequest(battleB.guestSock, bgFrom, (r) => !!r.forceSwitch?.[0]);
    expect(guestForce.request.forceSwitch).toEqual([true]);
    const hostWait = await battleB.hostSock.waitFor(
      (m) =>
        m.type === 'chunk' &&
        chunkLines(m).some((line) => {
          if (!line.startsWith('|request|')) return false;
          try {
            return JSON.parse(line.slice('|request|'.length)).wait === true;
          } catch {
            return false;
          }
        }),
      { from: bhFrom },
    );
    expect(hostWait).toBeTruthy();
  });
});

describe('live directory, spectating and room chat', () => {
  it('lists active battles, updates turn and watcher counts, and removes finished rooms', async () => {
    const waitingCode = nextRoom();
    const waitingHost = await joinRoom(baseUrl, waitingCode, { name: 'Solo', team: TEAM_STURDY });
    expect(waitingHost.joined?.seat).toBe('p1');
    await sleep(200);
    expect((await listLiveRooms()).some((room) => room.code === waitingCode)).toBe(false);

    const forbidden = await fetch(`${baseUrl}/api/rooms`, { method: 'POST' });
    expect(forbidden.status).toBe(405);

    // Private rooms (created by link/code) are watchable by link but never listed publicly.
    const privateCode = nextRoom();
    await joinAndStart(
      baseUrl,
      privateCode,
      { name: 'Priv', team: TEAM_STURDY },
      { name: 'Ate', team: TEAM_FISH },
    );
    await sleep(300);
    expect((await listLiveRooms()).some((room) => room.code === privateCode)).toBe(false);

    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY, public: true },
      { name: 'Gary', team: TEAM_FISH, public: true },
    );
    const preview = await waitForLiveRoom(code);
    expect(preview).toMatchObject({ code, p1: 'Ash', p2: 'Gary', turn: 0, phase: 'preview', spectators: 0 });

    await chooseLeads(battle, 0, 0);
    const turnOne = await waitForLiveRoom(code, (room) => room.phase === 'battle' && room.turn === 1);
    expect(turnOne).toMatchObject({ p1: 'Ash', p2: 'Gary', turn: 1, phase: 'battle' });

    const watcher = await joinSpectator(baseUrl, code, { name: 'Misty' });
    expect(watcher.joined?.spectating).toBe(true);
    const watched = await waitForLiveRoom(code, (room) => room.spectators === 1);
    expect(watched.spectators).toBe(1);
    await watcher.sock.closeAndWait();
    const unwatched = await waitForLiveRoom(code, (room) => room.spectators === 0);
    expect(unwatched.spectators).toBe(0);

    const gFrom = battle.guestSock.mark();
    battle.guestSock.send({ type: 'forfeit' });
    const over = await waitForControl(battle.guestSock, 'over', gFrom);
    expect(over.result).toEqual({ winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    await waitForRoomUnlisted(code);
  });

  it('lets a spectator watch live, read public state, chat and see the result', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    await chooseLeads(battle, 0, 0);
    const hostMark = battle.hostSock.mark();
    const guestMark = battle.guestSock.mark();

    const watcher = await joinSpectator(baseUrl, code, { name: 'Misty' });
    const wj = watcher.joined!;
    expect(wj).toMatchObject({
      type: 'joined',
      spectating: true,
      code,
      seat: null,
      started: true,
      finished: false,
      awaiting: false,
      result: null,
      rematchVotes: [],
      players: { p1: 'Ash', p2: 'Gary' },
      spectators: 1,
      chat: [],
    });
    expect(wj.transcript).toContain('|player|p1|Ash|');
    expect(wj.transcript).toContain('|player|p2|Gary|');
    expect(wj.transcript).toContain('|switch|p1a: Lugia');
    expect(wj.transcript).toContain('|switch|p2a: Magikarp');
    expect(wj.transcript).toContain('|turn|1');
    expect(wj.transcript).not.toContain('|request|');
    expect(wj.transcript).not.toContain('|error|');

    const countMsg = await battle.hostSock.waitFor((m) => m.type === 'spectators', { from: hostMark });
    expect(countMsg.count).toBe(1);
    await battle.guestSock.waitFor((m) => m.type === 'spectators' && m.count === 1, { from: guestMark });
    await watcher.sock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    await sleep(80);

    // A spectator has no seat: choices, forfeits, rematches and timers are ignored.
    const wMark = watcher.sock.mark();
    watcher.sock.send({ type: 'choice', choice: 'move 1' });
    watcher.sock.send({ type: 'choice', choice: 'forfeit' });
    watcher.sock.send({ type: 'forfeit' });
    watcher.sock.send({ type: 'rematch' });
    watcher.sock.send({ type: 'timer' });
    await sleep(180);
    expect(watcher.sock.messages.slice(wMark)).toEqual([]);

    // Spectator chat is sanitized, broadcast to both players and stored in room history.
    watcher.sock.send({ type: 'chat', message: '  go\u0007 Ash!\n' });
    const specChat = await battle.hostSock.waitFor(
      (m) => m.type === 'chat' && m.message === 'go Ash!',
      { from: hostMark, label: 'host sees spectator chat' },
    );
    expect(specChat).toMatchObject({ name: 'Misty', seat: null, spectator: true, message: 'go Ash!' });
    await battle.guestSock.waitFor((m) => m.type === 'chat' && m.id === specChat.id, { from: guestMark });
    await watcher.sock.waitFor((m) => m.type === 'chat' && m.id === specChat.id, { from: wMark });

    battle.hostSock.send({ type: 'chat', message: 'Good luck!' });
    const hostChat = await watcher.sock.waitFor(
      (m) => m.type === 'chat' && m.message === 'Good luck!',
      { from: wMark, label: 'spectator sees player chat' },
    );
    expect(hostChat).toMatchObject({ name: 'Ash', seat: 'p1', spectator: false });

    // Blank / non-string chat is ignored.
    const badChatMark = battle.hostSock.mark();
    watcher.sock.send({ type: 'chat', message: '   ' });
    watcher.sock.send({ type: 'chat', message: 42 });
    await sleep(150);
    expect(battle.hostSock.messages.slice(badChatMark).filter((m) => m.type === 'chat')).toEqual([]);

    // A sender is rate limited: rapid messages only deliver the first one.
    await sleep(450);
    const spamMark = battle.hostSock.mark();
    watcher.sock.send({ type: 'chat', message: 'first' });
    watcher.sock.send({ type: 'chat', message: 'second' });
    await sleep(300);
    const spam = battle.hostSock.messages.slice(spamMark).filter((m) => m.type === 'chat');
    expect(spam.map((m) => m.message)).toEqual(['first']);

    // Live turn: the spectator receives the public chunk only, never requests/errors.
    const turnMark = watcher.sock.mark();
    await chooseBoth(battle.hostSock, battle.guestSock, buildMoveChoice(0), buildMoveChoice(0));
    const turnTwo = await watcher.sock.waitFor(
      (m) => m.type === 'chunk' && chunkLines(m).some((line) => line === '|turn|2'),
      { from: turnMark, label: 'spectator public turn 2' },
    );
    expect(chunkLines(turnTwo).some((line) => line.startsWith('|request|'))).toBe(false);
    const streamed = watcher.sock.messages
      .slice(turnMark)
      .filter((m) => m.type === 'chunk')
      .map((m) => m.data)
      .join('\n');
    expect(streamed).toContain('|move|p1a: Lugia|Calm Mind');
    expect(streamed).toContain('|move|p2a: Magikarp|Splash');
    expect(streamed).not.toContain('|request|');
    expect(streamed).not.toContain('|error|');

    const spectating = parsePublic(watcher.sock, wj.transcript);
    expect(spectating).toMatchObject({ mySide: null, turn: 2, finished: false, error: null });
    expect(spectating.playerNames).toEqual({ p1: 'Ash', p2: 'Gary' });
    expect(spectating.log.map((l) => l.text)).toEqual(
      expect.arrayContaining(['Ash: Lugia used Calm Mind!', 'Gary: Magikarp used Splash!', 'Turn 2']),
    );
    expect(spectating.log.some((l) => l.text.startsWith('You:') || l.text.startsWith('Foe:'))).toBe(false);
    expect(spectating.sides.p1.mons[0]).toMatchObject({ name: 'Lugia', active: true });
    expect(spectating.sides.p2.mons[0]).toMatchObject({ name: 'Magikarp', active: true });

    // Finish by forfeit: result reaches players and spectators; spectator state words it neutrally.
    const specOverFrom = watcher.sock.mark();
    const hOverFrom = battle.hostSock.mark();
    battle.guestSock.send({ type: 'forfeit' });
    const [hOver, sOver] = await Promise.all([
      waitForControl(battle.hostSock, 'over', hOverFrom),
      watcher.sock.waitFor((m) => m.type === 'over', { from: specOverFrom, label: 'spectator over' }),
    ]);
    expect(hOver.result).toEqual({ winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    expect(sOver.result).toEqual(hOver.result);
    const ended = applyOver(spectating, sOver.result);
    expect(ended).toMatchObject({ finished: true, finishedReason: 'forfeit', winnerSeat: 'p1', forfeitedBy: 'p2' });
    expect(ended.log.at(-1)?.text).toBe('Gary forfeited the battle.');
    expect(battleOutcome(ended)).toBe('win');

    // Reconnecting the spectator token after the battle restores result, public transcript and chat.
    await watcher.sock.closeAndWait();
    const watcherBack = await joinSpectator(baseUrl, code, { token: watcher.token, name: watcher.name });
    expect(watcherBack.joined).toMatchObject({
      spectating: true,
      started: true,
      finished: true,
      result: hOver.result,
      spectators: 1,
    });
    expect(watcherBack.joined!.transcript).toContain('|move|p1a: Lugia|Calm Mind');
    expect(watcherBack.joined!.transcript).not.toContain('|request|');
    const history = (watcherBack.joined!.chat as { name: string; message: string }[]).map((c) => [
      c.name,
      c.message,
    ]);
    expect(history).toEqual(
      expect.arrayContaining([
        ['Misty', 'go Ash!'],
        ['Ash', 'Good luck!'],
        ['Misty', 'first'],
      ]),
    );
    expect(history.some(([, text]) => text === 'second')).toBe(false);
  });

  it('follows a waiting room into the battle and replaces a reconnecting spectator socket', async () => {
    const code = nextRoom();
    const host = await joinRoom(baseUrl, code, { name: 'Ash', team: TEAM_STURDY });
    expect(host.joined?.seat).toBe('p1');
    const watcher = await joinSpectator(baseUrl, code, { name: 'Brock' });
    expect(watcher.joined).toMatchObject({
      spectating: true,
      started: false,
      finished: false,
      awaiting: false,
      players: { p1: 'Ash', p2: null },
      spectators: 1,
      transcript: '',
    });
    const mark = watcher.sock.mark();
    const guest = await joinRoom(baseUrl, code, { name: 'Gary', team: TEAM_FISH });
    expect(guest.joined?.seat).toBe('p2');

    const playersMsg = await watcher.sock.waitFor(
      (m) => m.type === 'players' && m.players?.p2 === 'Gary',
      { from: mark, label: 'spectator players update' },
    );
    expect(playersMsg.players).toEqual({ p1: 'Ash', p2: 'Gary' });
    await watcher.sock.waitFor((m) => m.type === 'restart', { from: mark, label: 'spectator restart' });
    const line = await waitForLine(watcher.sock, (l) => l.startsWith('|player|p1|Ash|'), mark, {
      label: 'spectator follows public chunks',
    });
    expect(line.line).toContain('Ash');
    expect(linesSince(watcher.sock).some((l) => l.startsWith('|request|'))).toBe(false);

    const watcher2 = await joinSpectator(baseUrl, code, { token: watcher.token, name: watcher.name });
    expect(watcher2.joined).toMatchObject({ spectating: true, started: true, spectators: 1 });
    expect((await watcher.sock.waitClosed()).code).toBe(4003);

    const badSock = await openSocket(wsUrl(baseUrl, `/api/room?code=${code}`));
    const badMark = badSock.mark();
    badSock.send({ type: 'join', token: 'short', name: 'Nope', spectate: true });
    const badErr = await badSock.waitFor((m) => m.type === 'error', { from: badMark });
    expect(badErr).toMatchObject({ fatal: true, message: 'Invalid spectator token.' });
    expect((await badSock.waitClosed()).code).toBe(4001);
  });
});

describe('battle timer', () => {
  it('starts from a player request, ticks while choosing, settles on a choice and grants turn bonuses', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const watcher = await joinSpectator(baseUrl, code, { name: 'Misty' });
    await battle.hostSock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    await battle.guestSock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    await watcher.sock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    const hostMark = battle.hostSock.mark();
    const guestMark = battle.guestSock.mark();
    const watcherMark = watcher.sock.mark();

    // Spectators cannot start the timer.
    watcher.sock.send({ type: 'timer' });
    await sleep(200);
    expect(watcher.sock.messages.slice(watcherMark).filter((m) => m.type === 'timer')).toEqual([]);

    battle.hostSock.send({ type: 'timer' });
    const [tHost, tGuest, tSpec] = await Promise.all([
      battle.hostSock.waitFor((m) => m.type === 'timer' && m.enabled === true, {
        from: hostMark,
        label: 'host timer enabled',
      }),
      battle.guestSock.waitFor((m) => m.type === 'timer' && m.enabled === true, {
        from: guestMark,
        label: 'guest timer enabled',
      }),
      watcher.sock.waitFor((m) => m.type === 'timer' && m.enabled === true, {
        from: watcherMark,
        label: 'spectator timer enabled',
      }),
    ]);
    expect(tHost).toEqual(tGuest);
    expect(tHost).toEqual(tSpec);
    expect(tHost).toMatchObject({
      enabled: true,
      running: { p1: true, p2: true },
      baseMs: 5000,
      bonusMs: 1000,
    });
    expect(tHost.remaining.p1).toBeGreaterThan(4000);
    expect(tHost.remaining.p1).toBeLessThanOrEqual(5000);

    const ticked = await battle.hostSock.waitFor(
      (m) =>
        m.type === 'timer' &&
        m.remaining.p1 < tHost.remaining.p1 - 700 &&
        m.remaining.p2 < tHost.remaining.p2 - 700,
      { from: hostMark, timeout: 3500, label: 'timer ticked down' },
    );
    expect(ticked.running).toEqual({ p1: true, p2: true });

    // Host picks a lead: host's clock settles, guest's keeps running.
    const afterChoice = battle.hostSock.mark();
    battle.hostSock.send({ type: 'choice', choice: buildTeamChoice(0, 2) });
    const stopped = await battle.hostSock.waitFor(
      (m) => m.type === 'timer' && m.enabled === true && m.running.p1 === false,
      { from: afterChoice, timeout: 2500, label: 'host clock settled' },
    );
    expect(stopped.running.p2).toBe(true);
    const hostRemaining = stopped.remaining.p1;
    expect(hostRemaining).toBeGreaterThan(0);
    const guestStillTicking = await battle.hostSock.waitFor(
      (m) =>
        m.type === 'timer' &&
        m.remaining.p1 === hostRemaining &&
        m.running.p1 === false &&
        m.running.p2 === true &&
        m.remaining.p2 < stopped.remaining.p2 - 300,
      { from: afterChoice, timeout: 3000, label: 'guest clock keeps ticking' },
    );
    expect(guestStillTicking.running).toEqual({ p1: false, p2: true });

    // Guest picks a lead too: the turn 1 requests grant both clocks a bonus and resume ticking.
    const resumedFrom = battle.hostSock.mark();
    battle.guestSock.send({ type: 'choice', choice: buildTeamChoice(0, 2) });
    const resumed = await battle.hostSock.waitFor(
      (m) =>
        m.type === 'timer' &&
        m.enabled === true &&
        m.running.p1 === true &&
        m.running.p2 === true &&
        m.remaining.p1 > hostRemaining + 500,
      { from: resumedFrom, timeout: 3500, label: 'timer resumed with bonus' },
    );
    expect(resumed.remaining.p2).toBeGreaterThan(0);

    // Finishing the battle stops the timer.
    const overFrom = battle.guestSock.mark();
    battle.guestSock.send({ type: 'forfeit' });
    const over = await waitForControl(battle.guestSock, 'over', overFrom);
    expect(over.result).toEqual({ winnerSeat: 'p1', reason: 'forfeit', forfeitedBy: 'p2' });
    const endMark = battle.hostSock.mark();
    await sleep(700);
    expect(battle.hostSock.messages.slice(endMark).filter((m) => m.type === 'timer')).toEqual([]);
  });

  it('forfeits a player who runs out of time and reports the timeout everywhere', async () => {
    const code = nextRoom();
    const battle = await joinAndStart(
      baseUrl,
      code,
      { name: 'Ash', team: TEAM_STURDY },
      { name: 'Gary', team: TEAM_FISH },
    );
    const watcher = await joinSpectator(baseUrl, code, { name: 'Misty' });
    await battle.hostSock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    await watcher.sock.waitFor((m) => m.type === 'spectators' && m.count === 1);
    const hostFrom = battle.hostSock.mark();
    const guestFrom = battle.guestSock.mark();
    const specFrom = watcher.sock.mark();

    battle.hostSock.send({ type: 'timer' });
    await battle.hostSock.waitFor((m) => m.type === 'timer' && m.enabled === true, { from: hostFrom });
    // Host commits their lead; only the idle guest's clock keeps running.
    battle.hostSock.send({ type: 'choice', choice: buildTeamChoice(0, 2) });
    await battle.hostSock.waitFor(
      (m) => m.type === 'timer' && m.enabled === true && m.running.p1 === false && m.running.p2 === true,
      { from: hostFrom, timeout: 2500, label: 'only guest clock running' },
    );
    const counted = await battle.hostSock.waitFor(
      (m) => m.type === 'timer' && m.enabled === true && m.remaining.p2 < 4600,
      { from: hostFrom, timeout: 2500, label: 'guest timer counting down' },
    );
    expect(counted.running.p2).toBe(true);

    const [hOver, gOver, sOver] = await Promise.all([
      waitForControl(battle.hostSock, 'over', hostFrom, { timeout: 12000, label: 'host timeout over' }),
      waitForControl(battle.guestSock, 'over', guestFrom, { timeout: 12000, label: 'guest timeout over' }),
      watcher.sock.waitFor((m) => m.type === 'over', {
        from: specFrom,
        timeout: 12000,
        label: 'spectator timeout over',
      }),
    ]);
    expect(hOver.result).toEqual({ winnerSeat: 'p1', reason: 'timeout', timedOutBy: 'p2' });
    expect(gOver.result).toEqual(hOver.result);
    expect(sOver.result).toEqual(hOver.result);

    const stopMark = battle.hostSock.mark();
    await sleep(700);
    expect(battle.hostSock.messages.slice(stopMark).filter((m) => m.type === 'timer')).toEqual([]);

    const hostState = applyOver(parseAll(battle.hostSock, 'p1'), hOver.result);
    const guestState = applyOver(parseAll(battle.guestSock, 'p2'), gOver.result);
    expect(hostState).toMatchObject({ finished: true, finishedReason: 'timeout', timedOutBy: 'p2' });
    expect(battleOutcome(hostState)).toBe('win');
    expect(battleOutcome(guestState)).toBe('lose');
    expect(hostState.log.at(-1)?.text).toBe('Your opponent ran out of time.');
    expect(guestState.log.at(-1)?.text).toBe('You ran out of time.');

    const specState = applyOver(parsePublic(watcher.sock, watcher.joined?.transcript ?? ''), sOver.result);
    expect(specState).toMatchObject({ finished: true, finishedReason: 'timeout', timedOutBy: 'p2' });
    expect(specState.playerNames).toEqual({ p1: 'Ash', p2: 'Gary' });
    expect(specState.log.at(-1)?.text).toBe('Gary ran out of time.');
    expect(battleOutcome(specState)).toBe('win');
  });
});
