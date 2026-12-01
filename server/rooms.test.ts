import { describe, expect, it } from 'vitest';
import { botMove } from '../src/game/bot.js';
import { botGiveChoice } from '../src/game/engine.js';
import type { RoomView } from '../src/online/types.js';
import { handle } from './rooms.js';
import { MemoryStore } from './store.js';

type Body = { error?: string; token?: string; view?: RoomView; unchanged?: boolean } & Partial<RoomView>;

function client(store: MemoryStore, clock: { now: number }) {
  const post = async (body: Record<string, unknown>) => {
    const r = await handle(store, { method: 'POST', query: new URLSearchParams(), body }, clock.now);
    return { status: r.status, body: r.body as Body };
  };
  const get = async (params: Record<string, string>) => {
    const r = await handle(store, { method: 'GET', query: new URLSearchParams(params), body: null }, clock.now);
    return { status: r.status, body: r.body as Body };
  };
  return { post, get };
}

describe('rooms', () => {
  it('runs a full online game with 3 humans and a bot, hiding hands', async () => {
    const store = new MemoryStore();
    const clock = { now: 1_000_000 };
    const { post, get } = client(store, clock);

    const created = await post({ action: 'create', name: 'Sevin' });
    expect(created.status).toBe(200);
    const code = created.body.view!.code;
    const tokens = [created.body.token!];

    for (const name of ['Alice', 'Bob']) {
      const j = await post({ action: 'join', code, name });
      expect(j.status).toBe(200);
      tokens.push(j.body.token!);
    }
    expect((await post({ action: 'join', code, name: 'alice' })).status).toBe(409);
    expect((await post({ action: 'start', code, token: tokens[1] })).status).toBe(403);
    expect((await post({ action: 'addBot', code, token: tokens[0] })).status).toBe(200);
    const started = await post({ action: 'start', code, token: tokens[0] });
    expect(started.status).toBe(200);
    expect((await post({ action: 'join', code, name: 'Late' })).status).toBe(409);

    // Hands are hidden from other players.
    const v1 = (await get({ code, token: tokens[1] })).body as RoomView;
    expect(v1.game!.players[1].hand.length).toBe(13);
    expect(v1.game!.players[0].hand.length).toBe(0);
    expect(v1.game!.players[0].handCount).toBe(13);

    let rounds = 0;
    for (let step = 0; step < 5000 && rounds < 3; step++) {
      clock.now += 1000;
      for (let seat = 0; seat < 3; seat++) {
        const r = await get({ code, token: tokens[seat] });
        expect(r.status).toBe(200);
        const v = r.body as RoomView;
        const g = v.game!;
        if (g.phase === 'roundOver') {
          if (seat === 0) {
            rounds++;
            if (rounds < 3) expect((await post({ action: 'nextRound', code, token: tokens[0] })).status).toBe(200);
          }
          continue;
        }
        if (g.phase === 'exchange' && g.pendingGives.some((x) => x.from === seat)) {
          const pg = g.pendingGives.find((x) => x.from === seat)!;
          const r2 = await post({ action: 'give', code, token: tokens[seat], ids: botGiveChoice(g.players[seat].hand, pg.count) });
          expect(r2.status).toBe(200);
          continue;
        }
        if (g.phase === 'playing' && g.current === seat) {
          const m = botMove(g, seat);
          const r2 = await post(m.type === 'play' ? { action: 'play', code, token: tokens[seat], ids: m.ids } : { action: 'pass', code, token: tokens[seat] });
          expect(r2.body.error).toBeUndefined();
        }
      }
    }
    expect(rounds).toBe(3);
  });

  it('rejects out-of-turn plays and unknown tokens', async () => {
    const store = new MemoryStore();
    const clock = { now: 5_000 };
    const { post, get } = client(store, clock);
    const c = await post({ action: 'create', name: 'Host' });
    const code = c.body.view!.code;
    const j = await post({ action: 'join', code, name: 'Guest' });
    await post({ action: 'addBot', code, token: c.body.token });
    await post({ action: 'start', code, token: c.body.token });
    const v = (await get({ code, token: j.body.token! })).body as RoomView;
    const notMe = v.game!.current === 1 ? c.body.token : j.body.token;
    const r = await post({ action: 'pass', code, token: notMe });
    expect(r.status).toBe(400);
    expect((await get({ code, token: 'nope' })).status).toBe(403);
    expect((await get({ code: 'ZZZZZ', token: 'x' })).status).toBe(404);
  });

  it('answers unchanged polls cheaply and lets the host replace a player with a bot', async () => {
    const store = new MemoryStore();
    const clock = { now: 9_000 };
    const { post, get } = client(store, clock);
    const c = await post({ action: 'create', name: 'Host' });
    const code = c.body.view!.code;
    const j = await post({ action: 'join', code, name: 'Guest' });
    await post({ action: 'addBot', code, token: c.body.token });
    const s = await post({ action: 'start', code, token: c.body.token });
    const version = s.body.view!.version;
    const g = s.body.view!.game!;
    if (!g.players[g.current].isHuman) clock.now += 5000; // let the bot move
    const p = await get({ code, token: c.body.token!, v: String(version) });
    if (g.players[g.current].isHuman) expect(p.body.unchanged).toBe(true);

    const r = await post({ action: 'replaceWithBot', code, token: c.body.token, seat: 1 });
    expect(r.status).toBe(200);
    expect(r.body.view!.seats[1].kind).toBe('bot');
    expect((await get({ code, token: j.body.token! })).status).toBe(403);
  });
});
