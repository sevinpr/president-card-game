import {
  type Card,
  cardsLabel,
  makeDeck,
  rankLabel,
  shuffle,
  sortCards,
  strength,
  THREE_OF_CLUBS,
} from './cards.js';

export interface Rules {
  /** Playing the top rank (2s, or 3s during a revolution) ends the trick immediately. */
  topCardClears: boolean;
  /** Playing four of a kind reverses the card order until the next one. */
  revolution: boolean;
  /** Matching the rank of the previous play skips the next player. */
  skipOnMatch: boolean;
}

export const DEFAULT_RULES: Rules = { topCardClears: true, revolution: true, skipOnMatch: false };

export type Title = 'President' | 'Vice-President' | 'Citizen' | 'Vice-Scum' | 'Scum';

export interface Player {
  id: number;
  name: string;
  isHuman: boolean;
  hand: Card[];
  /** Finishing position this round (1-based), null while still playing. */
  place: number | null;
  /** Title earned last round. */
  title: Title | null;
  score: number;
  /** Set in per-player views, where other players' hands are hidden. */
  handCount?: number;
}

export interface Play {
  playerId: number;
  cards: Card[];
}

export interface PendingGive {
  from: number;
  to: number;
  count: number;
}

export type Phase = 'exchange' | 'playing' | 'roundOver';

export interface GameState {
  players: Player[];
  rules: Rules;
  round: number;
  phase: Phase;
  /** Plays in the current trick, oldest first. */
  pile: Play[];
  current: number;
  lastPlayer: number | null;
  /** Players who passed since the last play. */
  passed: number[];
  finishOrder: number[];
  revolution: boolean;
  /** Card id that must be part of the next play (3♣ on the very first lead). */
  mustInclude: string | null;
  pendingGives: PendingGive[];
  /** Last completed trick, for display. */
  lastTrick: Play | null;
  /** Human-readable exchange summary for the current round. */
  exchangeNotes: string[];
  log: string[];
}

export interface PlayerSetup {
  name: string;
  isHuman: boolean;
}

// ---------- helpers ----------

const clone = <T>(x: T): T => structuredClone(x);

export function isActive(p: Player): boolean {
  return p.place === null;
}

export function activePlayers(s: GameState): Player[] {
  return s.players.filter(isActive);
}

export function nextActive(s: GameState, fromId: number): number {
  const n = s.players.length;
  for (let k = 1; k <= n; k++) {
    const id = (fromId + k) % n;
    if (isActive(s.players[id])) return id;
  }
  return -1;
}

export function topPlay(s: GameState): Play | null {
  return s.pile.length ? s.pile[s.pile.length - 1] : null;
}

export function beats(rank: number, other: number, revolution: boolean): boolean {
  return strength(rank, revolution) > strength(other, revolution);
}

export function topRank(revolution: boolean): number {
  return revolution ? 3 : 15;
}

export function titlesFor(n: number): Title[] {
  if (n <= 3) {
    return ['President', ...Array<Title>(Math.max(0, n - 2)).fill('Citizen'), 'Scum'];
  }
  return ['President', 'Vice-President', ...Array<Title>(n - 4).fill('Citizen'), 'Vice-Scum', 'Scum'];
}

function name(s: GameState, id: number) {
  return s.players[id].name;
}

function log(s: GameState, msg: string) {
  s.log.push(msg);
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
}

// ---------- setup ----------

export function newGame(setup: PlayerSetup[], rules: Rules, rng: () => number = Math.random): GameState {
  if (setup.length < 3 || setup.length > 7) throw new Error('President needs 3–7 players');
  const s: GameState = {
    players: setup.map((p, id) => ({ id, name: p.name, isHuman: p.isHuman, hand: [], place: null, title: null, score: 0 })),
    rules,
    round: 0,
    phase: 'playing',
    pile: [],
    current: 0,
    lastPlayer: null,
    passed: [],
    finishOrder: [],
    revolution: false,
    mustInclude: null,
    pendingGives: [],
    lastTrick: null,
    exchangeNotes: [],
    log: [],
  };
  return startRound(s, rng);
}

export function startRound(prev: GameState, rng: () => number = Math.random): GameState {
  const s = clone(prev);
  const prevOrder = s.finishOrder;
  s.round += 1;
  s.pile = [];
  s.passed = [];
  s.lastPlayer = null;
  s.lastTrick = null;
  s.finishOrder = [];
  s.revolution = false;
  s.pendingGives = [];
  s.exchangeNotes = [];
  s.mustInclude = null;

  const n = s.players.length;
  s.players.forEach((p) => {
    p.hand = [];
    p.place = null;
  });
  const deck = shuffle(makeDeck(), rng);
  // Deal starting left of the previous Scum (or player 0), so extra cards rotate.
  const dealStart = prevOrder.length ? (prevOrder[prevOrder.length - 1] + 1) % n : 0;
  deck.forEach((card, i) => s.players[(dealStart + i) % n].hand.push(card));

  log(s, `— Round ${s.round} —`);

  if (s.round === 1 || prevOrder.length !== n) {
    const holder = s.players.find((p) => p.hand.some((c) => c.id === THREE_OF_CLUBS))!;
    s.current = holder.id;
    s.mustInclude = THREE_OF_CLUBS;
    log(s, `${holder.name} holds the 3♣ and leads.`);
    s.phase = 'playing';
    return s;
  }

  // Card exchange based on last round's finishing order.
  const president = prevOrder[0];
  const scum = prevOrder[n - 1];
  const exchanges: { high: number; low: number; count: number }[] = [{ high: president, low: scum, count: 2 }];
  if (n >= 4) exchanges.push({ high: prevOrder[1], low: prevOrder[n - 2], count: 1 });

  for (const { high, low, count } of exchanges) {
    const lowP = s.players[low];
    const best = sortCards(lowP.hand, false).slice(-count);
    lowP.hand = lowP.hand.filter((c) => !best.includes(c));
    s.players[high].hand.push(...best);
    const note = `${lowP.name} gave ${cardsLabel(best)} to ${name(s, high)}.`;
    s.exchangeNotes.push(note);
    log(s, note);
    s.pendingGives.push({ from: high, to: low, count });
  }

  // Bots give back immediately.
  for (const g of s.pendingGives.slice()) {
    if (!s.players[g.from].isHuman) {
      const ids = botGiveChoice(s.players[g.from].hand, g.count);
      giveCards(s, g, ids);
    }
  }

  s.current = scum;
  s.phase = s.pendingGives.length ? 'exchange' : 'playing';
  if (s.phase === 'playing') log(s, `${name(s, scum)} (Scum) leads.`);
  return s;
}

function giveCards(s: GameState, g: PendingGive, ids: string[]) {
  const from = s.players[g.from];
  const cards = from.hand.filter((c) => ids.includes(c.id));
  from.hand = from.hand.filter((c) => !ids.includes(c.id));
  s.players[g.to].hand.push(...cards);
  s.pendingGives = s.pendingGives.filter((x) => x !== g);
  const note = `${from.name} gave ${cardsLabel(cards)} to ${name(s, g.to)}.`;
  s.exchangeNotes.push(note);
  log(s, note);
}

export function botGiveChoice(hand: Card[], count: number): string[] {
  return sortCards(hand, false)
    .slice(0, count)
    .map((c) => c.id);
}

export function validateGive(s: GameState, from: number, ids: string[]): string | null {
  const g = s.pendingGives.find((x) => x.from === from);
  if (s.phase !== 'exchange' || !g) return 'Nothing to give right now.';
  if (ids.length !== g.count) return `Pick exactly ${g.count} card${g.count > 1 ? 's' : ''} to give.`;
  const hand = s.players[from].hand;
  if (!ids.every((id) => hand.some((c) => c.id === id))) return 'Those cards are not in your hand.';
  return null;
}

export function applyGive(prev: GameState, from: number, ids: string[]): GameState {
  const err = validateGive(prev, from, ids);
  if (err) throw new Error(err);
  const s = clone(prev);
  const g = s.pendingGives.find((x) => x.from === from)!;
  giveCards(s, g, ids);
  if (!s.pendingGives.length) {
    s.phase = 'playing';
    log(s, `${name(s, s.current)} (Scum) leads.`);
  }
  return s;
}

// ---------- play ----------

export function validatePlay(s: GameState, playerId: number, ids: string[]): string | null {
  if (s.phase !== 'playing') return 'Not in the playing phase.';
  if (s.current !== playerId) return 'Not your turn.';
  if (!ids.length) return 'Select one or more cards of the same rank.';
  const hand = s.players[playerId].hand;
  const cards = ids.map((id) => hand.find((c) => c.id === id));
  if (cards.some((c) => !c)) return 'Those cards are not in your hand.';
  const rank = cards[0]!.rank;
  if (!cards.every((c) => c!.rank === rank)) return 'All cards must be the same rank.';
  if (s.mustInclude && !ids.includes(s.mustInclude)) return 'The first lead must include the 3♣.';
  const top = topPlay(s);
  if (top) {
    const need = top.cards.length;
    if (ids.length !== need) return `You must play ${need} card${need > 1 ? 's' : ''} (${countWord(need)}).`;
    const matches = s.rules.skipOnMatch && rank === top.cards[0].rank;
    if (!matches && !beats(rank, top.cards[0].rank, s.revolution))
      return `Must beat ${rankLabel(top.cards[0].rank)}${s.rules.skipOnMatch ? ' or match' : ''}${s.revolution ? ' (revolution: lower wins)' : ''}.`;
  }
  return null;
}

function countWord(n: number) {
  return ['', 'a single', 'a pair', 'three of a kind', 'four of a kind'][n] ?? `${n} cards`;
}

export function applyPlay(prev: GameState, playerId: number, ids: string[]): GameState {
  const err = validatePlay(prev, playerId, ids);
  if (err) throw new Error(err);
  const s = clone(prev);
  const p = s.players[playerId];
  const cards = p.hand.filter((c) => ids.includes(c.id));
  p.hand = p.hand.filter((c) => !ids.includes(c.id));
  const rank = cards[0].rank;
  const prevTop = topPlay(s);
  const wasRevolution = s.revolution;

  s.pile.push({ playerId, cards });
  s.lastPlayer = playerId;
  s.passed = [];
  s.mustInclude = null;
  log(s, `${p.name} plays ${cardsLabel(cards)}.`);

  if (s.rules.revolution && cards.length === 4) {
    s.revolution = !s.revolution;
    log(s, s.revolution ? '⚡ Revolution! Card order is reversed — 3s are now highest.' : '⚡ Counter-revolution! Normal order restored.');
  }

  if (!p.hand.length) {
    s.finishOrder.push(playerId);
    p.place = s.finishOrder.length;
    log(s, `${p.name} is out in place #${p.place}!`);
    if (activePlayers(s).length <= 1) {
      endRound(s);
      return s;
    }
  }

  if (s.rules.topCardClears && rank === topRank(wasRevolution)) {
    log(s, `${rankLabel(rank)} clears the pile.`);
    clearTrick(s, isActive(p) ? playerId : nextActive(s, playerId));
    return s;
  }

  if (s.rules.skipOnMatch && prevTop && prevTop.cards[0].rank === rank) {
    const skipped = nextActive(s, playerId);
    if (skipped !== playerId) {
      log(s, `${name(s, skipped)} is skipped.`);
      advance(s, skipped);
      return s;
    }
  }

  advance(s, playerId);
  return s;
}

export function canPass(s: GameState, playerId: number): boolean {
  return s.phase === 'playing' && s.current === playerId && s.pile.length > 0;
}

export function applyPass(prev: GameState, playerId: number): GameState {
  if (!canPass(prev, playerId)) throw new Error(prev.pile.length ? 'Not your turn.' : 'You must lead — you cannot pass.');
  const s = clone(prev);
  s.passed.push(playerId);
  log(s, `${name(s, playerId)} passes.`);
  advance(s, playerId);
  return s;
}

/** Move the turn on from `fromId`, ending the trick if everyone else has passed. */
function advance(s: GameState, fromId: number) {
  const next = nextActive(s, fromId);
  if (s.lastPlayer !== null) {
    const last = s.players[s.lastPlayer];
    if (isActive(last)) {
      if (next === s.lastPlayer) {
        clearTrick(s, s.lastPlayer);
        return;
      }
    } else if (activePlayers(s).every((p) => s.passed.includes(p.id))) {
      clearTrick(s, nextActive(s, s.lastPlayer));
      return;
    }
  }
  s.current = next;
}

function clearTrick(s: GameState, leader: number) {
  const top = topPlay(s);
  s.lastTrick = top;
  if (top) log(s, `${name(s, top.playerId)} wins the trick.`);
  s.pile = [];
  s.passed = [];
  s.lastPlayer = null;
  s.current = leader;
  log(s, `${name(s, leader)} leads.`);
}

function endRound(s: GameState) {
  const remaining = activePlayers(s);
  for (const p of remaining) {
    s.finishOrder.push(p.id);
    p.place = s.finishOrder.length;
  }
  const n = s.players.length;
  const titles = titlesFor(n);
  s.finishOrder.forEach((id, i) => {
    const p = s.players[id];
    p.title = titles[i];
    p.score += n - 1 - i;
  });
  s.phase = 'roundOver';
  s.lastTrick = topPlay(s) ?? s.lastTrick;
  s.pile = [];
  s.passed = [];
  s.lastPlayer = null;
  log(s, `Round ${s.round} over. President: ${name(s, s.finishOrder[0])}. Scum: ${name(s, s.finishOrder[n - 1])}.`);
}

/** Points awarded per finishing place (index 0 = President). */
export function pointsFor(n: number, placeIndex: number) {
  return n - 1 - placeIndex;
}

// ---------- online helpers ----------

export function handSize(p: Player): number {
  return p.handCount ?? p.hand.length;
}

/** Copy of the state as seen by `viewer`: every other hand is hidden. */
export function viewFor(s: GameState, viewer: number): GameState {
  const v = clone(s);
  v.players.forEach((p) => {
    p.handCount = p.hand.length;
    if (p.id !== viewer) p.hand = [];
  });
  return v;
}

/** Hand a seat over to the bot (e.g. a player who dropped out). */
export function makeBot(prev: GameState, playerId: number, botName?: string): GameState {
  const s = clone(prev);
  const p = s.players[playerId];
  p.isHuman = false;
  if (botName) p.name = botName;
  log(s, `${p.name} is now played by a bot.`);
  const g = s.pendingGives.find((x) => x.from === playerId);
  if (g && s.phase === 'exchange') {
    giveCards(s, g, botGiveChoice(p.hand, g.count));
    if (!s.pendingGives.length) {
      s.phase = 'playing';
      log(s, `${name(s, s.current)} (Scum) leads.`);
    }
  }
  return s;
}
