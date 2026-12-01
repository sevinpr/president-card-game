export const SUITS = ['C', 'D', 'H', 'S'] as const;
export type Suit = (typeof SUITS)[number];

/** rank: 3..14 = 3..Ace, 15 = 2 (highest in normal play) */
export interface Card {
  id: string;
  rank: number;
  suit: Suit;
}

export const RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

const LABELS: Record<number, string> = {
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
};

export const SUIT_SYMBOL: Record<Suit, string> = { C: '♣', D: '♦', H: '♥', S: '♠' };

export function rankLabel(rank: number): string {
  return LABELS[rank] ?? String(rank);
}

export function cardLabel(c: Card): string {
  return rankLabel(c.rank) + SUIT_SYMBOL[c.suit];
}

export function cardsLabel(cards: Card[]): string {
  return cards.map(cardLabel).join(' ');
}

export function isRed(c: Card): boolean {
  return c.suit === 'H' || c.suit === 'D';
}

export function makeDeck(): Card[] {
  const deck: Card[] = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) deck.push({ id: `${rankLabel(rank)}${suit}`, rank, suit });
  }
  return deck;
}

export function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Higher = stronger under the current ordering. */
export function strength(rank: number, revolution: boolean): number {
  return revolution ? -rank : rank;
}

export function sortCards(cards: Card[], revolution: boolean): Card[] {
  const suitOrder = (s: Suit) => SUITS.indexOf(s);
  return cards
    .slice()
    .sort(
      (a, b) =>
        strength(a.rank, revolution) - strength(b.rank, revolution) || suitOrder(a.suit) - suitOrder(b.suit),
    );
}

export const THREE_OF_CLUBS = '3C';
