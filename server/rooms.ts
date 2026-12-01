import { botMove } from '../src/game/bot.js';
import {
  applyGive,
  applyPass,
  applyPlay,
  DEFAULT_RULES,
  type GameState,
  makeBot,
  newGame,
  type Rules,
  startRound,
  viewFor,
} from '../src/game/engine.js';
import type { RoomView } from '../src/online/types.js';
import { type Store, versionOf } from './store.js';

export interface Seat {
  name: string;
  kind: 'human' | 'bot';
  /** Secret identifying a human seat; null for bots. */
  token: string | null;
}

export interface Room {
  code: string;
  hostToken: string;
  seats: Seat[];
  rules: Rules;
  game: GameState | null;
  lastActionAt: number;
  createdAt: number;
}

export interface ApiRequest {
  method: string;
  query: URLSearchParams;
  body: unknown;
}

export interface ApiResult {
  status: number;
  body: unknown;
}

export const MAX_SEATS = 7;
export const ONLINE_MS = 25_000;
const BOT_NAMES = ['Ada', 'Bruno', 'Chen', 'Dara', 'Emeka', 'Freya', 'Gus'];
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const fail = (status: number, msg: string): never => {
  throw new HttpError(status, msg);
};

function randomCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

function cleanName(raw: unknown): string {
  const n = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 16) : '';
  return n || fail(400, 'Enter a name.');
}

function cleanCode(raw: unknown): string {
  const c = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  return /^[A-Z0-9]{5}$/.test(c) ? c : fail(400, 'Room codes are 5 characters.');
}

function cleanIds(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length > 4 || !raw.every((x) => typeof x === 'string')) fail(400, 'Bad card selection.');
  return raw as string[];
}

function cleanRules(raw: unknown): Rules {
  const r = (raw ?? {}) as Partial<Record<keyof Rules, unknown>>;
  return {
    topCardClears: r.topCardClears === undefined ? DEFAULT_RULES.topCardClears : !!r.topCardClears,
    revolution: r.revolution === undefined ? DEFAULT_RULES.revolution : !!r.revolution,
    skipOnMatch: r.skipOnMatch === undefined ? DEFAULT_RULES.skipOnMatch : !!r.skipOnMatch,
  };
}

/** Delay before a bot acts, mirroring the single-player pacing. */
export function botDelay(g: GameState): number {
  return g.pile.length ? 900 : 1300;
}

function botDueAt(room: Room): number {
  const g = room.game;
  if (!g || g.phase !== 'playing' || g.players[g.current].isHuman) return 0;
  return room.lastActionAt + botDelay(g);
}

function meta(version: number, room: Room) {
  return `${version}|${botDueAt(room)}`;
}

/** Let bots catch up on every turn that has come due. */
function stepBots(room: Room, now: number): boolean {
  let moved = false;
  for (let i = 0; i < 80; i++) {
    const g = room.game;
    if (!g || g.phase !== 'playing') break;
    const cur = g.players[g.current];
    if (cur.isHuman) break;
    const due = room.lastActionAt + botDelay(g);
    if (due > now) break;
    const m = botMove(g, cur.id);
    room.game = m.type === 'play' ? applyPlay(g, cur.id, m.ids) : applyPass(g, cur.id);
    room.lastActionAt = due;
    moved = true;
  }
  return moved;
}

function seatOf(room: Room, token: unknown): number {
  const i = typeof token === 'string' ? room.seats.findIndex((s) => s.token === token) : -1;
  return i >= 0 ? i : fail(403, 'You are not seated in this room (you may have been replaced by a bot).');
}

function buildView(room: Room, me: number, version: number, seen: Record<string, number>, now: number): RoomView {
  return {
    code: room.code,
    version,
    me,
    hostSeat: room.seats.findIndex((s) => s.token === room.hostToken),
    seats: room.seats.map((s) => ({
      name: s.name,
      kind: s.kind,
      online: s.kind === 'bot' || (s.token !== null && now - (seen[s.token] ?? 0) < ONLINE_MS),
    })),
    rules: room.rules,
    game: room.game ? viewFor(room.game, me) : null,
  };
}

async function load(store: Store, code: string): Promise<{ room: Room; version: number }> {
  const r = await store.getRoom(code);
  if (!r) fail(404, 'Room not found — it may have expired.');
  return { room: JSON.parse(r!.json) as Room, version: versionOf(r!.meta) };
}

/** Load → mutate → compare-and-swap, retrying if someone else wrote first. */
async function mutate(store: Store, code: string, now: number, fn: (room: Room) => void): Promise<{ room: Room; version: number }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { room, version } = await load(store, code);
    stepBots(room, now);
    fn(room);
    room.lastActionAt = Math.max(room.lastActionAt, now);
    const next = version + 1;
    if (await store.cas(code, version, JSON.stringify(room), meta(next, room))) return { room, version: next };
  }
  return fail(409, 'The table is busy — try again.');
}

function requireHost(room: Room, me: number) {
  if (room.seats[me].token !== room.hostToken) fail(403, 'Only the host can do that.');
}

function requireLobby(room: Room) {
  if (room.game) fail(409, 'The game has already started.');
}

function requireGame(room: Room): GameState {
  return room.game ?? fail(409, 'The game has not started.');
}

function runEngine(fn: () => GameState): GameState {
  try {
    return fn();
  } catch (e) {
    return fail(400, (e as Error).message);
  }
}

export async function handle(store: Store, req: ApiRequest, now = Date.now()): Promise<ApiResult> {
  try {
    if (req.method === 'GET') return await poll(store, req.query, now);
    if (req.method === 'POST') return await act(store, (req.body ?? {}) as Record<string, unknown>, now);
    return { status: 405, body: { error: 'Method not allowed' } };
  } catch (e) {
    if (e instanceof HttpError) return { status: e.status, body: { error: e.message } };
    console.error(e);
    return { status: 500, body: { error: 'Server error' } };
  }
}

async function poll(store: Store, q: URLSearchParams, now: number): Promise<ApiResult> {
  const code = cleanCode(q.get('code'));
  const token = q.get('token') ?? '';
  const since = Number(q.get('v') ?? -1);
  const ping = q.get('ping') === '1';

  const m = await store.getMeta(code);
  if (!m) fail(404, 'Room not found — it may have expired.');
  const [version, due] = m!.split('|').map(Number);
  if (ping) await store.touch(code, token, now);
  if (!ping && since === version && !(due && now >= due)) return { status: 200, body: { unchanged: true, version } };

  let { room, version: v } = await load(store, code);
  const me = seatOf(room, token);
  if (stepBots(room, now)) {
    const next = v + 1;
    if (await store.cas(code, v, JSON.stringify(room), meta(next, room))) v = next;
    else ({ room, version: v } = await load(store, code)); // someone else stepped them
  }
  const seen = await store.seen(code);
  return { status: 200, body: buildView(room, me, v, seen, now) };
}

async function act(store: Store, b: Record<string, unknown>, now: number): Promise<ApiResult> {
  const action = b.action;

  if (action === 'create') {
    const name = cleanName(b.name);
    const token = crypto.randomUUID();
    for (let i = 0; i < 10; i++) {
      const code = randomCode();
      const room: Room = {
        code,
        hostToken: token,
        seats: [{ name, kind: 'human', token }],
        rules: cleanRules(b.rules),
        game: null,
        lastActionAt: now,
        createdAt: now,
      };
      if (await store.create(code, JSON.stringify(room), meta(1, room))) {
        await store.touch(code, token, now);
        return { status: 200, body: { token, view: buildView(room, 0, 1, { [token]: now }, now) } };
      }
    }
    return fail(503, 'Could not allocate a room code.');
  }

  const code = cleanCode(b.code);

  if (action === 'join') {
    const name = cleanName(b.name);
    const token = crypto.randomUUID();
    let me = -1;
    const { room, version } = await mutate(store, code, now, (room) => {
      requireLobby(room);
      if (room.seats.length >= MAX_SEATS) fail(409, 'This room is full.');
      if (room.seats.some((s) => s.name.toLowerCase() === name.toLowerCase())) fail(409, 'That name is taken in this room.');
      room.seats.push({ name, kind: 'human', token });
      me = room.seats.length - 1;
    });
    await store.touch(code, token, now);
    const seen = await store.seen(code);
    return { status: 200, body: { token, view: buildView(room, me, version, seen, now) } };
  }

  let me = -1;
  const { room, version } = await mutate(store, code, now, (room) => {
    me = seatOf(room, b.token);
    switch (action) {
      case 'addBot': {
        requireHost(room, me);
        requireLobby(room);
        if (room.seats.length >= MAX_SEATS) fail(409, 'The table is full.');
        const used = new Set(room.seats.map((s) => s.name));
        const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${room.seats.length}`;
        room.seats.push({ name, kind: 'bot', token: null });
        break;
      }
      case 'removeSeat': {
        requireHost(room, me);
        requireLobby(room);
        const seat = Number(b.seat);
        if (!room.seats[seat] || seat === me) fail(400, 'Cannot remove that seat.');
        room.seats.splice(seat, 1);
        break;
      }
      case 'leave': {
        requireLobby(room);
        if (room.seats[me].token === room.hostToken) fail(400, 'The host cannot leave the lobby.');
        room.seats.splice(me, 1);
        break;
      }
      case 'setRules':
        requireHost(room, me);
        requireLobby(room);
        room.rules = cleanRules(b.rules);
        break;
      case 'start':
        requireHost(room, me);
        requireLobby(room);
        if (room.seats.length < 3) fail(409, 'You need at least 3 players (add bots to fill seats).');
        room.game = newGame(
          room.seats.map((s) => ({ name: s.name, isHuman: s.kind === 'human' })),
          room.rules,
        );
        break;
      case 'play': {
        const g = requireGame(room);
        const ids = cleanIds(b.ids);
        room.game = runEngine(() => applyPlay(g, me, ids));
        break;
      }
      case 'pass': {
        const g = requireGame(room);
        room.game = runEngine(() => applyPass(g, me));
        break;
      }
      case 'give': {
        const g = requireGame(room);
        const ids = cleanIds(b.ids);
        room.game = runEngine(() => applyGive(g, me, ids));
        break;
      }
      case 'nextRound': {
        requireHost(room, me);
        const g = requireGame(room);
        if (g.phase !== 'roundOver') fail(409, 'The round is still being played.');
        room.game = startRound(g);
        break;
      }
      case 'replaceWithBot': {
        requireHost(room, me);
        const g = requireGame(room);
        const seat = Number(b.seat);
        const s = room.seats[seat];
        if (!s || s.kind !== 'human' || seat === me) fail(400, 'Cannot replace that seat.');
        s.kind = 'bot';
        s.token = null;
        s.name = `${s.name} (bot)`;
        room.game = makeBot(g, seat, s.name);
        break;
      }
      case 'backToLobby':
        requireHost(room, me);
        room.game = null;
        break;
      default:
        fail(400, 'Unknown action.');
    }
  });
  const seen = await store.seen(code);
  return { status: 200, body: { view: buildView(room, me, version, seen, now) } };
}
