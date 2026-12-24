import { BattleStreams, Dex, Teams } from '@pkmn/sim';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CHOICE_RE = /^(move [1-4]( terastallize)?|switch [1-6]|team [1-6]{1,6}|forfeit)$/;

const dex = Dex.forFormat('gen9customgame');

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function roomCode() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ROOM_ALPHABET[b % ROOM_ALPHABET.length];
  return out;
}

function cleanName(value) {
  const name = String(value ?? '')
    .replace(/[|\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  return name || 'Trainer';
}

function cleanToken(value) {
  const token = String(value ?? '');
  return /^[A-Za-z0-9_-]{8,80}$/.test(token) ? token : null;
}

/** Validate a Showdown paste and turn it into the packed team the engine expects. */
function prepareTeam(paste) {
  if (typeof paste !== 'string' || paste.length > 12000) return { error: 'Team paste is too large.' };
  let sets;
  try {
    sets = Teams.import(paste);
  } catch {
    sets = null;
  }
  if (!Array.isArray(sets) || sets.length === 0) return { error: 'That paste did not contain a team.' };
  if (sets.length > 6) return { error: 'A team can have at most six Pokémon.' };
  for (const set of sets) {
    const species = dex.species.get(set.species || '');
    if (!species || !species.exists) return { error: `Unknown Pokémon "${set.species || '?'}".` };
    if (!Array.isArray(set.moves) || set.moves.length === 0) return { error: `${species.name} has no moves.` };
    if (set.moves.length > 4) return { error: `${species.name} has more than four moves.` };
    for (const move of set.moves) {
      const m = dex.moves.get(move);
      if (!m || !m.exists) return { error: `Unknown move "${move}" on ${species.name}.` };
    }
    if (set.item) {
      const item = dex.items.get(set.item);
      if (!item || !item.exists) return { error: `Unknown item "${set.item}" on ${species.name}.` };
    }
    if (set.ability) {
      const ability = dex.abilities.get(set.ability);
      if (!ability || !ability.exists) return { error: `Unknown ability "${set.ability}" on ${species.name}.` };
    }
    if (set.nature) {
      const nature = dex.natures.get(set.nature);
      if (!nature || !nature.exists) return { error: `Unknown nature "${set.nature}" on ${species.name}.` };
    }
  }
  try {
    return { packed: Teams.pack(sets) };
  } catch {
    return { error: 'That team could not be packed for battle.' };
  }
}

function sendJson(ws, payload) {
  if (!ws) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function acceptWebSocket(request) {
  const upgrade = request.headers.get('Upgrade');
  if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
    return { error: new Response('Expected a WebSocket upgrade.', { status: 426 }) };
  }
  const pair = new WebSocketPair();
  const [client, server] = Object.values(pair);
  server.accept();
  return { client, server };
}

// ---------------------------------------------------------------------------
// Matchmaking: queues players by mode and pairs them into a room code.
// ---------------------------------------------------------------------------

export class Matchmaker {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.queue = { random: [], team: [] };
    this.queued = new Map();
    this.rooms = new Map();
  }

  pruneRooms() {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [code, room] of this.rooms) {
      if (!room || room.finished || !room.started || (room.updatedAt ?? 0) < cutoff) this.rooms.delete(code);
    }
  }

  async handleRoomUpdate(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON.' }, 400);
    }
    const room = body && typeof body.room === 'object' && body.room ? body.room : null;
    const code = typeof room?.code === 'string' ? room.code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) : '';
    if (!code) return jsonResponse({ error: 'Missing room code.' }, 400);
    if (body.action === 'remove' || !room.started || room.finished || room.public !== true) {
      this.rooms.delete(code);
    } else {
      this.rooms.set(code, {
        code,
        p1: typeof room.p1 === 'string' && room.p1 ? room.p1.slice(0, 20) : 'Player 1',
        p2: typeof room.p2 === 'string' && room.p2 ? room.p2.slice(0, 20) : 'Player 2',
        turn: Number.isFinite(Number(room.turn)) ? Math.max(0, Number(room.turn)) : 0,
        phase: room.phase === 'battle' ? 'battle' : 'preview',
        started: true,
        finished: false,
        spectators: Number.isFinite(Number(room.spectators)) ? Math.max(0, Number(room.spectators)) : 0,
        startedAt: Number.isFinite(Number(room.startedAt)) ? Number(room.startedAt) : Date.now(),
        updatedAt: Date.now(),
      });
    }
    this.pruneRooms();
    return jsonResponse({ ok: true });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__rooms' && request.method === 'POST') {
      return await this.handleRoomUpdate(request);
    }
    if (url.pathname === '/api/rooms' && request.method === 'GET') {
      this.pruneRooms();
      const rooms = [...this.rooms.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 40)
        .map(({ updatedAt: _updatedAt, started: _started, finished: _finished, ...room }) => room);
      return jsonResponse({ rooms });
    }
    const ws = acceptWebSocket(request);
    if (ws.error) return ws.error;
    const { client, server } = ws;

    const remove = () => {
      const entry = this.queued.get(server);
      if (!entry) return;
      this.queued.delete(server);
      const bucket = this.queue[entry.mode];
      const i = bucket.indexOf(server);
      if (i >= 0) bucket.splice(i, 1);
    };

    server.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : '');
      } catch {
        return;
      }
      if (!msg || msg.type !== 'queue') return;
      if (this.queued.has(server)) return;
      const mode = msg.mode === 'random' ? 'random' : 'team';
      const bucket = this.queue[mode];
      // Drop sockets that already closed before matching them.
      while (bucket.length && !this.queued.has(bucket[0])) bucket.shift();
      const opponent = bucket.shift();
      if (opponent) {
        this.queued.delete(opponent);
        const code = roomCode();
        sendJson(opponent, { type: 'matched', code });
        sendJson(server, { type: 'matched', code });
      } else {
        bucket.push(server);
        this.queued.set(server, { mode });
      }
    });

    server.addEventListener('close', remove);
    server.addEventListener('error', remove);

    return new Response(null, { status: 101, webSocket: client });
  }
}

// ---------------------------------------------------------------------------
// One battle room: two seats, one @pkmn/sim battle, WebSocket relay,
// spectators, room chat and an optional per-player battle timer.
// ---------------------------------------------------------------------------

const MAX_SPECTATORS = 20;
const MAX_CHAT = 120;
const CHAT_COOLDOWN_MS = 400;

function envMs(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

function cleanChat(value) {
  if (typeof value !== 'string') return '';
  let out = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : ch;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 300);
}

export class BattleRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.code = '';
    this.seats = { p1: null, p2: null };
    this.spectators = new Map();
    this.streams = null;
    this.battleGen = 0;
    this.transcripts = { p1: '', p2: '' };
    this.publicTranscript = '';
    this.battleNames = { p1: 'Player 1', p2: 'Player 2' };
    this.finished = false;
    this.result = null;
    this.rematchVotes = new Set();
    this.awaiting = { p1: false, p2: false };
    this.chat = [];
    this.chatSeq = 0;
    this.turn = 0;
    this.startedAt = null;
    this.isPublic = false;
    this.timerBaseMs = envMs(env?.TIMER_BASE_MS, 150000);
    this.timerBonusMs = envMs(env?.TIMER_BONUS_MS, 15000);
    this.timerMaxMs = Math.max(this.timerBaseMs, 300000);
    this.timer = {
      enabled: false,
      bank: { p1: this.timerBaseMs, p2: this.timerBaseMs },
      since: { p1: null, p2: null },
      interval: null,
      lastKey: '',
    };
  }

  other(seat) {
    return seat === 'p1' ? 'p2' : 'p1';
  }

  sendSeat(seat, payload) {
    const ws = this.seats[seat]?.ws;
    if (ws) sendJson(ws, payload);
  }

  broadcast(payload) {
    this.sendSeat('p1', payload);
    this.sendSeat('p2', payload);
  }

  sendSpectators(payload) {
    for (const spec of this.spectators.values()) sendJson(spec.ws, payload);
  }

  broadcastAll(payload) {
    this.broadcast(payload);
    this.sendSpectators(payload);
  }

  // --- room directory -------------------------------------------------------

  directoryRoom() {
    return {
      code: this.code,
      p1: this.battleNames.p1 || this.seats.p1?.name || 'Player 1',
      p2: this.battleNames.p2 || this.seats.p2?.name || 'Player 2',
      turn: this.turn,
      phase: this.turn > 0 ? 'battle' : 'preview',
      started: !!this.streams,
      finished: this.finished,
      public: this.isPublic,
      spectators: this.spectators.size,
      startedAt: this.startedAt ?? Date.now(),
    };
  }

  async notifyDirectory(action) {
    try {
      const id = this.env.MATCH.idFromName('lobby');
      await this.env.MATCH.get(id).fetch('https://directory.internal/__rooms', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, room: this.directoryRoom() }),
      });
    } catch {
      /* the live-battles list is best-effort and never blocks the battle */
    }
  }

  /** Keep directory updates alive after the current event handler returns. */
  queueDirectory(action) {
    const task = this.notifyDirectory(action);
    if (this.ctx && typeof this.ctx.waitUntil === 'function') {
      try {
        this.ctx.waitUntil(task);
        return;
      } catch {
        /* fall through */
      }
    }
    void task;
  }

  spectatorCountPayload() {
    return { type: 'spectators', count: this.spectators.size };
  }

  seatName(side) {
    if (this.streams) return this.battleNames[side] || null;
    return this.seats[side]?.name ?? null;
  }

  playersPayload() {
    return {
      type: 'players',
      players: { p1: this.seatName('p1'), p2: this.seatName('p2') },
    };
  }

  notifyWaitingSpectators() {
    if (!this.spectators.size) return;
    this.sendSpectators(this.playersPayload());
    this.sendSpectators(this.spectatorCountPayload());
  }

  // --- timer ----------------------------------------------------------------

  remainingFor(side, now = Date.now()) {
    const since = this.timer.since[side];
    const bank = this.timer.bank[side] - (since != null ? now - since : 0);
    return Math.max(0, bank);
  }

  timerSnapshot(now = Date.now()) {
    return {
      type: 'timer',
      enabled: this.timer.enabled,
      remaining: {
        p1: this.remainingFor('p1', now),
        p2: this.remainingFor('p2', now),
      },
      running: {
        p1: this.timer.since.p1 != null,
        p2: this.timer.since.p2 != null,
      },
      baseMs: this.timerBaseMs,
      bonusMs: this.timerBonusMs,
    };
  }

  broadcastTimer(force = false) {
    if (!this.timer.enabled) return;
    const now = Date.now();
    const snap = this.timerSnapshot(now);
    const key = `${Math.ceil(snap.remaining.p1 / 1000)}:${Math.ceil(snap.remaining.p2 / 1000)}:${snap.running.p1}:${snap.running.p2}`;
    if (!force && key === this.timer.lastKey) return;
    this.timer.lastKey = key;
    this.broadcastAll(snap);
  }

  timerSettle(side) {
    const since = this.timer.since[side];
    if (since == null) return;
    this.timer.bank[side] = Math.max(0, this.timer.bank[side] - (Date.now() - since));
    this.timer.since[side] = null;
  }

  timerStartSide(side) {
    if (!this.timer.enabled || this.finished || !this.streams || !this.awaiting[side]) return;
    if (this.timer.since[side] == null) this.timer.since[side] = Date.now();
  }

  resetTimer() {
    if (this.timer.interval != null) {
      clearInterval(this.timer.interval);
      this.timer.interval = null;
    }
    this.timer.enabled = false;
    this.timer.bank = { p1: this.timerBaseMs, p2: this.timerBaseMs };
    this.timer.since = { p1: null, p2: null };
    this.timer.lastKey = '';
  }

  stopTimer() {
    if (this.timer.interval != null) {
      clearInterval(this.timer.interval);
      this.timer.interval = null;
    }
    this.timer.enabled = false;
    this.timer.since = { p1: null, p2: null };
  }

  startTimer(ws) {
    if (!this.streams || this.finished || this.timer.enabled) return;
    let seat = null;
    for (const s of ['p1', 'p2']) {
      if (this.seats[s]?.ws === ws) seat = s;
    }
    if (!seat) return;
    this.timer.enabled = true;
    const now = Date.now();
    for (const side of ['p1', 'p2']) {
      if (this.awaiting[side]) this.timer.since[side] = now;
    }
    this.broadcastTimer(true);
    if (this.timer.interval == null) {
      this.timer.interval = setInterval(() => this.timerTick(), 250);
    }
  }

  timerTick() {
    if (!this.timer.enabled || this.finished) {
      if (this.timer.interval != null) {
        clearInterval(this.timer.interval);
        this.timer.interval = null;
      }
      return;
    }
    const now = Date.now();
    for (const side of ['p1', 'p2']) {
      if (this.timer.since[side] != null && this.remainingFor(side, now) <= 0) {
        this.forfeit(side, 'timeout');
        return;
      }
    }
    this.broadcastTimer();
  }

  // --- chat -----------------------------------------------------------------

  handleChat(ws, msg) {
    let sender = null;
    for (const seat of ['p1', 'p2']) {
      const seatInfo = this.seats[seat];
      if (seatInfo?.ws === ws) {
        sender = {
          seat,
          spectator: false,
          name: this.streams ? this.battleNames[seat] : seatInfo.name,
          holder: seatInfo,
        };
      }
    }
    if (!sender) {
      for (const spec of this.spectators.values()) {
        if (spec.ws === ws) {
          sender = { seat: null, spectator: true, name: spec.name, holder: spec };
          break;
        }
      }
    }
    if (!sender) return;
    const message = cleanChat(msg.message);
    if (!message) return;
    const now = Date.now();
    if (now - (sender.holder.lastChatAt ?? 0) < CHAT_COOLDOWN_MS) return;
    sender.holder.lastChatAt = now;
    const entry = {
      id: ++this.chatSeq,
      name: sender.name,
      seat: sender.seat,
      spectator: sender.spectator,
      message,
      ts: now,
    };
    this.chat.push(entry);
    if (this.chat.length > MAX_CHAT) this.chat.splice(0, this.chat.length - MAX_CHAT);
    this.broadcastAll({ type: 'chat', ...entry });
  }

  resetRoom() {
    this.seats = { p1: null, p2: null };
    this.streams = null;
    this.battleGen++;
    this.transcripts = { p1: '', p2: '' };
    this.publicTranscript = '';
    this.finished = false;
    this.result = null;
    this.rematchVotes.clear();
    this.awaiting = { p1: false, p2: false };
    this.turn = 0;
    this.startedAt = null;
    this.isPublic = false;
    this.spectatorOverSent = false;
    this.stopTimer();
    this.queueDirectory('remove');
    this.notifyWaitingSpectators();
  }

  joinInfo(seat) {
    const self = this.seats[seat];
    const oppSeat = this.other(seat);
    const opp = this.seats[oppSeat];
    return {
      type: 'joined',
      spectating: false,
      code: this.code,
      seat,
      you: (this.streams ? this.battleNames[seat] : null) ?? self?.name ?? '',
      opponent: opp ? (this.streams ? this.battleNames[oppSeat] : opp.name) : null,
      opponentConnected: !!opp?.ws,
      started: !!this.streams,
      finished: this.finished,
      result: this.result,
      transcript: this.streams ? this.transcripts[seat] : '',
      awaiting: this.streams ? !!this.awaiting[seat] : false,
      rematchVotes: [...this.rematchVotes],
      players: { p1: this.seatName('p1'), p2: this.seatName('p2') },
      chat: this.chat,
      spectators: this.spectators.size,
      timer: this.timerSnapshot(),
    };
  }

  spectatorJoinInfo(token) {
    const spec = this.spectators.get(token);
    return {
      type: 'joined',
      spectating: true,
      code: this.code,
      seat: null,
      name: spec?.name ?? 'Spectator',
      started: !!this.streams,
      finished: this.finished,
      result: this.result,
      transcript: this.publicTranscript,
      awaiting: false,
      rematchVotes: [...this.rematchVotes],
      players: { p1: this.seatName('p1'), p2: this.seatName('p2') },
      chat: this.chat,
      spectators: this.spectators.size,
      timer: this.timerSnapshot(),
    };
  }

  handleSpectatorJoin(ws, msg) {
    const token = cleanToken(msg.token);
    if (!token) {
      sendJson(ws, { type: 'error', fatal: true, message: 'Invalid spectator token.' });
      try { ws.close(4001, 'Invalid token'); } catch { /* ignore */ }
      return;
    }
    const name = cleanName(msg.name);
    const existing = this.spectators.get(token);
    if (!existing && this.spectators.size >= MAX_SPECTATORS) {
      sendJson(ws, { type: 'error', fatal: true, message: 'This room has too many spectators.' });
      try { ws.close(4005, 'Too many spectators'); } catch { /* ignore */ }
      return;
    }
    if (existing?.ws && existing.ws !== ws) {
      const previous = existing.ws;
      existing.ws = null;
      try { previous.close(4003, 'Replaced'); } catch { /* ignore */ }
    }
    this.spectators.set(token, { ws, token, name, lastChatAt: existing?.lastChatAt ?? 0 });
    sendJson(ws, this.spectatorJoinInfo(token));
    this.broadcastAll(this.spectatorCountPayload());
    if (this.streams && !this.finished) this.queueDirectory('upsert');
  }

  handleJoin(ws, msg) {
    if (msg.spectate === true) {
      this.handleSpectatorJoin(ws, msg);
      return;
    }
    const token = cleanToken(msg.token);
    if (!token) {
      sendJson(ws, { type: 'error', fatal: true, message: 'Invalid player token.' });
      try { ws.close(4001, 'Invalid token'); } catch { /* ignore */ }
      return;
    }
    const name = cleanName(msg.name);
    if (msg.public === true) this.isPublic = true;
    const prepared = prepareTeam(msg.team);
    if (prepared.error) {
      sendJson(ws, { type: 'error', fatal: true, message: prepared.error });
      try { ws.close(4002, 'Invalid team'); } catch { /* ignore */ }
      return;
    }

    // Reconnect to an existing seat?
    let seat = null;
    for (const s of ['p1', 'p2']) {
      if (this.seats[s]?.token === token) seat = s;
    }

    if (seat) {
      const old = this.seats[seat];
      if (old.ws && old.ws !== ws) {
        const previous = old.ws;
        old.ws = null;
        try { previous.close(4003, 'Replaced'); } catch { /* ignore */ }
      }
      old.ws = ws;
      old.connected = true;
      if (!this.streams && !this.finished) {
        // Before the battle starts the player may have picked a different team/name.
        old.name = name;
        old.team = msg.team;
        old.packed = prepared.packed;
      }
      sendJson(ws, this.joinInfo(seat));
      if (this.streams && !this.finished) this.queueDirectory('upsert');
      this.sendSpectators(this.playersPayload());
      const opp = this.seats[this.other(seat)];
      if (opp?.ws) {
        sendJson(opp.ws, { type: 'opponent-joined', name: old.name, reconnected: !!this.streams });
      }
    } else {
      if (!this.seats.p1) seat = 'p1';
      else if (!this.seats.p2) seat = 'p2';
      else {
        sendJson(ws, { type: 'error', fatal: true, message: 'That room is already full.' });
        try { ws.close(4004, 'Room full'); } catch { /* ignore */ }
        return;
      }
      const oppSeat = this.other(seat);
      if (!this.seats[oppSeat]) {
        // The opponent left before the battle started, so it's a fresh room.
        this.streams = null;
        this.finished = false;
        this.result = null;
        this.rematchVotes.clear();
        this.transcripts = { p1: '', p2: '' };
      }
      this.seats[seat] = {
        ws,
        token,
        name,
        team: msg.team,
        packed: prepared.packed,
        connected: true,
      };
      sendJson(ws, this.joinInfo(seat));
      this.sendSpectators(this.playersPayload());
      const opp = this.seats[oppSeat];
      if (opp?.ws) sendJson(opp.ws, { type: 'opponent-joined', name, reconnected: false });
    }

    if (!this.streams && !this.finished && this.seats.p1?.ws && this.seats.p2?.ws) {
      this.startBattle();
    }
  }

  startBattle() {
    const p1 = this.seats.p1;
    const p2 = this.seats.p2;
    if (!p1 || !p2) return;

    // Older consumers stop forwarding as soon as the generation changes.
    const oldStreams = this.streams;
    this.battleGen++;
    const gen = this.battleGen;
    this.finished = false;
    this.result = null;
    this.rematchVotes.clear();
    this.transcripts = { p1: '', p2: '' };
    this.publicTranscript = '';
    this.awaiting = { p1: false, p2: false };
    this.turn = 0;
    this.startedAt = Date.now();
    this.spectatorOverSent = false;
    this.resetTimer();

    let n1 = cleanName(p1.name);
    let n2 = cleanName(p2.name);
    if (n1.toLowerCase() === n2.toLowerCase()) n2 = `${n2} (2)`;
    n2 = n2.slice(0, 28);
    this.battleNames = { p1: n1, p2: n2 };

    try { oldStreams?.omniscient?.writeEnd?.(); } catch { /* ignore */ }

    this.broadcastAll({ type: 'restart' });
    this.sendSpectators(this.playersPayload());

    const streams = BattleStreams.getPlayerStreams(new BattleStreams.BattleStream());
    this.streams = streams;
    this.queueDirectory('upsert');

    for (const side of ['p1', 'p2']) {
      (async () => {
        try {
          for await (const chunk of streams[side]) {
            if (this.battleGen !== gen) return;
            const seat = this.seats[side];
            this.transcripts[side] += `${chunk}\n`;
            const ended = [];
            for (const line of chunk.split('\n')) {
              if (line.startsWith('|request|')) {
                try {
                  const req = JSON.parse(line.slice('|request|'.length));
                  if (!req.wait && !req.teamPreview && !this.awaiting[side] && this.timer.enabled) {
                    this.timer.bank[side] = Math.min(this.timerMaxMs, this.timer.bank[side] + this.timerBonusMs);
                  }
                  this.awaiting[side] = !req.wait;
                  if (this.awaiting[side]) this.timerStartSide(side);
                  else this.timerSettle(side);
                } catch { /* ignore */ }
              } else if (line.startsWith('|error|')) {
                if (!this.finished) {
                  this.awaiting[side] = true;
                  this.timerStartSide(side);
                }
              } else if (line.startsWith('|turn|')) {
                const turn = Number(line.slice(6));
                if (Number.isFinite(turn) && turn > 0) {
                  this.turn = turn;
                  if (side === 'p1') this.queueDirectory('upsert');
                }
              } else if (line.startsWith('|win|')) {
                ended.push(line.slice(5).trim());
              } else if (line === '|tie' || line.startsWith('|tie|')) {
                ended.push(null);
              }
            }
            if (ended.length && !this.finished) {
              const winnerName = ended[ended.length - 1];
              let winnerSeat = null;
              let reason = 'tie';
              if (winnerName != null) {
                reason = 'battle';
                if (winnerName === this.battleNames.p1 || winnerName === n1) winnerSeat = 'p1';
                else if (winnerName === this.battleNames.p2 || winnerName === n2) winnerSeat = 'p2';
              }
              this.finished = true;
              this.result = { winnerSeat, reason };
              this.awaiting = { p1: false, p2: false };
              this.stopTimer();
              this.queueDirectory('remove');
            }
            if (seat?.ws) sendJson(seat.ws, { type: 'chunk', data: chunk });
            if (side === 'p1') {
              const publicChunk = chunk
                .split('\n')
                .filter((line) => !line.startsWith('|request|') && !line.startsWith('|error|') && !line.startsWith('|t:|'))
                .join('\n');
              this.publicTranscript += `${publicChunk}\n`;
              if (this.spectators.size) this.sendSpectators({ type: 'chunk', data: publicChunk });
            }
            if (this.finished && this.result && ended.length) {
              if (seat?.ws) sendJson(seat.ws, { type: 'over', result: this.result });
              if (side === 'p1' && !this.spectatorOverSent) {
                this.spectatorOverSent = true;
                this.sendSpectators({ type: 'over', result: this.result });
              }
            }
          }
        } catch (err) {
          if (this.battleGen !== gen) return;
          const seat = this.seats[side];
          if (seat?.ws) sendJson(seat.ws, { type: 'error', message: 'The battle engine stopped unexpectedly.' });
          console.error('Battle stream error', err);
        }
      })();
    }

    const seed = [0, 0, 0, 0].map(() => Math.floor(Math.random() * 65536)).join(',');
    try {
      streams.omniscient.write(
        `>start ${JSON.stringify({ formatid: 'gen9customgame', seed })}\n` +
          `>player p1 ${JSON.stringify({ name: n1, team: p1.packed })}\n` +
          `>player p2 ${JSON.stringify({ name: n2, team: p2.packed })}`,
      );
    } catch (err) {
      console.error('Battle start error', err);
      this.finished = true;
      this.result = { winnerSeat: null, reason: 'error' };
      this.stopTimer();
      this.queueDirectory('remove');
      this.broadcastAll({ type: 'error', message: 'The battle could not be started with those teams.' });
      this.broadcastAll({ type: 'over', result: this.result });
    }
  }

  forfeit(seat, reason = 'forfeit') {
    if (this.finished || !this.streams) return;
    const winnerSeat = this.other(seat);
    this.finished = true;
    this.awaiting = { p1: false, p2: false };
    this.stopTimer();
    this.result =
      reason === 'timeout'
        ? { winnerSeat, reason: 'timeout', timedOutBy: seat }
        : { winnerSeat, reason: 'forfeit', forfeitedBy: seat };
    this.broadcastAll({ type: 'over', result: this.result });
    this.battleGen++;
    this.queueDirectory('remove');
    try {
      this.streams.omniscient.writeEnd();
    } catch { /* ignore */ }
  }

  handleClose(ws) {
    for (const [token, spec] of this.spectators) {
      if (spec.ws === ws) {
        this.spectators.delete(token);
        this.broadcastAll(this.spectatorCountPayload());
        if (this.streams && !this.finished) this.queueDirectory('upsert');
        return;
      }
    }
    for (const side of ['p1', 'p2']) {
      const seat = this.seats[side];
      if (!seat || seat.ws !== ws) continue;
      seat.ws = null;
      seat.connected = false;
      const oppSeat = this.other(side);
      const opp = this.seats[oppSeat];
      if (!this.streams && !this.finished) {
        // Waiting room: free the seat so someone else (or the same player) can join.
        this.seats[side] = null;
        if (opp?.ws) sendJson(opp.ws, { type: 'opponent-left' });
        this.notifyWaitingSpectators();
      } else {
        if (opp?.ws) sendJson(opp.ws, { type: 'opponent-left' });
        const bothGone = !this.seats.p1?.ws && !this.seats.p2?.ws;
        if (bothGone && this.finished) {
          this.resetRoom();
        } else if (bothGone && this.streams) {
          // Nobody is connected: stop the clock and hide the room until someone returns.
          this.stopTimer();
          this.queueDirectory('remove');
        }
      }
    }
  }

  handleChoice(ws, choice) {
    let seat = null;
    for (const s of ['p1', 'p2']) {
      if (this.seats[s]?.ws === ws) seat = s;
    }
    if (!seat || !this.streams || this.finished) return;
    const data = String(choice ?? '');
    if (!CHOICE_RE.test(data)) {
      sendJson(ws, { type: 'error', message: 'Invalid choice.' });
      return;
    }
    if (data === 'forfeit') {
      this.forfeit(seat);
      return;
    }
    try {
      this.awaiting[seat] = false;
      this.timerSettle(seat);
      this.broadcastTimer(true);
      this.streams[seat].write(data);
    } catch {
      sendJson(ws, { type: 'error', message: 'Could not send that choice.' });
    }
  }

  handleRematch(ws) {
    let seat = null;
    for (const s of ['p1', 'p2']) {
      if (this.seats[s]?.ws === ws) seat = s;
    }
    if (!seat || !this.finished) return;
    this.rematchVotes.add(seat);
    this.broadcast({ type: 'rematch-waiting', votes: [...this.rematchVotes] });
    if (this.rematchVotes.has('p1') && this.rematchVotes.has('p2') && this.seats.p1 && this.seats.p2) {
      this.startBattle();
    }
  }

  handleMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.type) {
      case 'join':
        this.handleJoin(ws, msg);
        break;
      case 'choice':
        this.handleChoice(ws, msg.choice);
        break;
      case 'forfeit': {
        let seat = null;
        for (const s of ['p1', 'p2']) if (this.seats[s]?.ws === ws) seat = s;
        if (seat) this.forfeit(seat);
        break;
      }
      case 'rematch':
        this.handleRematch(ws);
        break;
      case 'chat':
        this.handleChat(ws, msg);
        break;
      case 'timer':
        this.startTimer(ws);
        break;
      default:
        break;
    }
  }

  async fetch(request) {
    const url = new URL(request.url);
    this.code = (url.searchParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const ws = acceptWebSocket(request);
    if (ws.error) return ws.error;
    const { client, server } = ws;

    server.addEventListener('message', (event) => {
      if (typeof event.data !== 'string' || event.data.length > 20000) return;
      this.handleMessage(server, event.data);
    });
    server.addEventListener('close', () => this.handleClose(server));
    server.addEventListener('error', () => this.handleClose(server));

    return new Response(null, { status: 101, webSocket: client });
  }
}

// ---------------------------------------------------------------------------
// Worker entry: WebSocket API routes + static docs assets.
// ---------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/health') return jsonResponse({ ok: true });

    if (url.pathname === '/api/match') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return jsonResponse({ error: 'Expected a WebSocket upgrade.' }, 426);
      }
      const id = env.MATCH.idFromName('lobby');
      return env.MATCH.get(id).fetch(request);
    }

    if (url.pathname === '/api/rooms') {
      if (request.method !== 'GET') return jsonResponse({ error: 'Method not allowed.' }, 405);
      const id = env.MATCH.idFromName('lobby');
      return env.MATCH.get(id).fetch(request);
    }

    if (url.pathname === '/api/room') {
      const raw = url.searchParams.get('code') || '';
      const code = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (code.length < 4) return jsonResponse({ error: 'Missing or invalid room code.' }, 400);
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return jsonResponse({ error: 'Expected a WebSocket upgrade.' }, 426);
      }
      const id = env.ROOMS.idFromName(code);
      return env.ROOMS.get(id).fetch(request);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not found.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
