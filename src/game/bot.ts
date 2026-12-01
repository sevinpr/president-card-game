import { type Card, strength } from './cards.js';
import { beats, type GameState, topPlay, topRank } from './engine.js';

export type Move = { type: 'play'; ids: string[] } | { type: 'pass' };

function groupByRank(hand: Card[]): Map<number, Card[]> {
  const m = new Map<number, Card[]>();
  for (const c of hand) {
    const g = m.get(c.rank) ?? [];
    g.push(c);
    m.set(c.rank, g);
  }
  return m;
}

/**
 * Simple heuristic bot:
 *  - Leading: dump the weakest rank (all copies). If the whole hand fits in one play, play it.
 *  - Following: play the weakest rank that beats the pile, preferring not to split sets.
 *  - Holds back the top rank (2s) early on unless the pile is already strong.
 */
export function botMove(s: GameState, playerId: number): Move {
  const p = s.players[playerId];
  const rev = s.revolution;
  const groups = groupByRank(p.hand);
  const ranks = [...groups.keys()].sort((a, b) => strength(a, rev) - strength(b, rev));
  const top = topPlay(s);

  if (!top) {
    if (s.mustInclude) {
      const must = p.hand.find((c) => c.id === s.mustInclude)!;
      return { type: 'play', ids: groups.get(must.rank)!.map((c) => c.id) };
    }
    if (ranks.length === 1) return { type: 'play', ids: p.hand.map((c) => c.id) };
    // With two groups left, lead the stronger one: it likely wins and lets us dump the other.
    if (ranks.length === 2) {
      const strong = ranks[1];
      return { type: 'play', ids: groups.get(strong)!.map((c) => c.id) };
    }
    return { type: 'play', ids: groups.get(ranks[0])!.map((c) => c.id) };
  }

  const need = top.cards.length;
  const pileRank = top.cards[0].rank;
  const candidates = ranks.filter(
    (r) =>
      groups.get(r)!.length >= need && (beats(r, pileRank, rev) || (s.rules.skipOnMatch && r === pileRank)),
  );
  if (!candidates.length) return { type: 'pass' };

  const exact = candidates.filter((r) => groups.get(r)!.length === need);
  const pool = exact.length ? exact : candidates;
  const choice = pool[0];

  // Finishing move: always take it.
  if (p.hand.length === need) return { type: 'play', ids: p.hand.map((c) => c.id) };

  const isTop = choice === topRank(rev);
  const pileIsStrong = strength(pileRank, rev) >= strength(rev ? 4 : 13, rev);
  if (isTop && p.hand.length > 5 && !pileIsStrong) return { type: 'pass' };

  // Don't break up a big set for a weak single unless we're getting low.
  if (!exact.length && groups.get(choice)!.length >= 3 && p.hand.length > 6 && strength(choice, rev) < strength(rev ? 6 : 12, rev)) {
    return { type: 'pass' };
  }

  return { type: 'play', ids: groups.get(choice)!.slice(0, need).map((c) => c.id) };
}
