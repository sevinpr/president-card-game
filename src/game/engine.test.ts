import { describe, expect, it } from 'vitest';
import { botMove } from './bot.js';
import type { Card } from './cards.js';
import {
  applyGive,
  botGiveChoice,
  applyPass,
  applyPlay,
  DEFAULT_RULES,
  type GameState,
  newGame,
  type Rules,
  startRound,
  validatePlay,
} from './engine.js';
import { mulberry32 } from './rng.js';

const bots = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Bot ${i}`, isHuman: false }));

function card(id: string): Card {
  const r = id.slice(0, -1);
  const map: Record<string, number> = { J: 11, Q: 12, K: 13, A: 14, '2': 15 };
  return { id, rank: map[r] ?? Number(r), suit: id.slice(-1) as Card['suit'] };
}

/** Build a tiny hand-crafted state for rule tests. */
function fixture(hands: string[][], rules: Partial<Rules> = {}): GameState {
  const s = newGame(bots(hands.length), { ...DEFAULT_RULES, ...rules }, mulberry32(1));
  s.players.forEach((p, i) => (p.hand = hands[i].map(card)));
  s.mustInclude = null;
  s.current = 0;
  s.phase = 'playing';
  return s;
}

function playRound(s: GameState, guard = 2000): GameState {
  let steps = 0;
  while (s.phase !== 'roundOver') {
    if (s.phase === 'exchange') {
      const g = s.pendingGives[0];
      s = applyGive(s, g.from, botGiveChoice(s.players[g.from].hand, g.count));
      continue;
    }
    const m = botMove(s, s.current);
    s = m.type === 'play' ? applyPlay(s, s.current, m.ids) : applyPass(s, s.current);
    if (++steps > guard) throw new Error('round did not terminate');
  }
  return s;
}

describe('deal', () => {
  it('deals all 52 cards and the 3♣ holder leads round 1', () => {
    const s = newGame(bots(4), DEFAULT_RULES, mulberry32(7));
    expect(s.players.reduce((n, p) => n + p.hand.length, 0)).toBe(52);
    expect(s.players[s.current].hand.some((c) => c.id === '3C')).toBe(true);
    expect(s.mustInclude).toBe('3C');
  });
});

describe('validation', () => {
  it('requires same count and higher rank', () => {
    let s = fixture([['5C', '5D', '9H'], ['6C', '6D', 'KH'], ['4C', '4D', '7S']]);
    s = applyPlay(s, 0, ['5C', '5D']);
    expect(validatePlay(s, 1, ['KH'])).toMatch(/pair/);
    expect(validatePlay(s, 1, ['6C', '6D'])).toBeNull();
    s = applyPlay(s, 1, ['6C', '6D']);
    expect(validatePlay(s, 2, ['4C', '4D'])).toMatch(/beat/);
  });

  it('rejects mixed ranks and enforces 3♣ on first lead', () => {
    const s = newGame(bots(4), DEFAULT_RULES, mulberry32(3));
    const leader = s.players[s.current];
    const other = leader.hand.find((c) => c.rank !== 3)!;
    expect(validatePlay(s, leader.id, [other.id])).toMatch(/3♣/);
    expect(validatePlay(s, leader.id, ['3C', other.id])).toMatch(/same rank/);
  });

  it('cannot pass when leading', () => {
    const s = fixture([['5C'], ['6C'], ['7C']]);
    expect(() => applyPass(s, 0)).toThrow();
  });
});

describe('tricks', () => {
  it('last player leads once everyone else passes', () => {
    let s = fixture([['5C', '9H'], ['6C', 'KH'], ['4C', '7S']]);
    s = applyPlay(s, 0, ['9H']);
    s = applyPass(s, 1);
    s = applyPass(s, 2);
    expect(s.pile).toHaveLength(0);
    expect(s.current).toBe(0);
  });

  it('a 2 clears the pile and the same player leads', () => {
    let s = fixture([['5C', '2H', '8D'], ['6C', 'KH'], ['4C', '7S']]);
    s = applyPlay(s, 0, ['2H']);
    expect(s.pile).toHaveLength(0);
    expect(s.current).toBe(0);
  });

  it('four of a kind starts a revolution', () => {
    let s = fixture([['5C', '5D', '5H', '5S', '9C'], ['4C', 'KH'], ['3C', '7S']]);
    s = applyPlay(s, 0, ['5C', '5D', '5H', '5S']);
    expect(s.revolution).toBe(true);
    s = applyPass(s, 1);
    s = applyPass(s, 2);
    s = applyPlay(s, 0, ['9C']);
    expect(s.players[0].place).toBe(1);
    expect(validatePlay(s, 1, ['KH'])).toMatch(/beat/);
    expect(validatePlay(s, 1, ['4C'])).toBeNull();
  });

  it('skip on match skips the next player', () => {
    let s = fixture([['5C', '9H'], ['5D', 'KH'], ['4C', '7S'], ['8C', '8D']], { skipOnMatch: true });
    s = applyPlay(s, 0, ['5C']);
    s = applyPlay(s, 1, ['5D']);
    expect(s.current).toBe(3);
  });

  it('trick ends correctly when the last player went out', () => {
    let s = fixture([['9H'], ['6C', 'KH'], ['4C', '7S']]);
    s = applyPlay(s, 0, ['9H']);
    expect(s.players[0].place).toBe(1);
    s = applyPass(s, 1);
    s = applyPass(s, 2);
    expect(s.pile).toHaveLength(0);
    expect(s.current).toBe(1);
  });
});

describe('full games', () => {
  for (const n of [3, 4, 5, 6, 7]) {
    for (const rules of [DEFAULT_RULES, { topCardClears: false, revolution: false, skipOnMatch: true }]) {
      it(`${n} bots play 5 rounds (${JSON.stringify(rules)})`, () => {
        for (let seed = 1; seed <= 20; seed++) {
          let s = newGame(bots(n), rules, mulberry32(seed));
          for (let r = 0; r < 5; r++) {
            if (r > 0) s = startRound(s, mulberry32(seed * 100 + r));
            const total = s.players.reduce((k, p) => k + p.hand.length, 0);
            expect(total).toBe(52);
            s = playRound(s);
            expect(new Set(s.finishOrder).size).toBe(n);
            expect(s.players.every((p) => p.hand.length === 0 || p.place === n)).toBe(true);
          }
          const scoreSum = s.players.reduce((k, p) => k + p.score, 0);
          expect(scoreSum).toBe((5 * n * (n - 1)) / 2);
        }
      });
    }
  }

  it('exchange: Scum hands over their best cards and President picks what to return', () => {
    let s = newGame([{ name: 'You', isHuman: true }, ...bots(3)], DEFAULT_RULES, mulberry32(11));
    // Let bots play the human's turns too.
    s = playRound(s);
    const [president, vp] = s.finishOrder;
    const scum = s.finishOrder[3];
    s = startRound(s, mulberry32(12));
    expect(s.current).toBe(scum);
    const humanGives = president === 0 || vp === 0;
    expect(s.phase).toBe(humanGives ? 'exchange' : 'playing');
    while (s.phase === 'exchange') {
      const g = s.pendingGives[0];
      s = applyGive(s, g.from, botGiveChoice(s.players[g.from].hand, g.count));
    }
    s.players.forEach((p) => expect(p.hand.length).toBe(13));
    expect(s.exchangeNotes.length).toBe(4);
  });
});
