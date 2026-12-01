# President — Card Game

Play **President** (a.k.a. Scum / Asshole) online with friends, or against bots. React + TypeScript + Vite on the front end; one Vercel function + Upstash Redis for online rooms.

## Online play

- **Create a room** → share the invite link (`/?room=CODE`) or the 5-letter code.
- Friends enter their name and join. The host can add bots to fill seats (3–7 players), set house rules, and start.
- The server is authoritative: every player only ever receives their own hand.
- Clients poll about once a second (slower when the tab is hidden); bots move server-side as turns come due.
- Reloading or closing the tab is fine — your seat is remembered in the browser and you rejoin with the same link.
- If someone drops out mid-game, their seat shows offline and the host can **Replace with bot**.
- Rooms expire after 12 hours of inactivity.

## Rules implemented

- 52-card deck, all cards dealt. Order: 3 (low) … K, A, 2 (high). Suits don't matter.
- Lead a single, pair, triple or four of a kind; others must play the same count at a higher rank, or pass.
- Passing doesn't lock you out of the trick. When everyone else passes, the last player clears the pile and leads.
- Round 1: holder of 3♣ leads and must include it.
- Titles by finishing order: President, Vice-President, Citizens, Vice-Scum, Scum.
- From round 2: Scum gives the President their 2 best cards and gets any 2 back; Vice-Scum ↔ Vice-President swap 1. Scum leads.
- Scoring: last place 0, each place above +1.

House rules (toggle on the start screen):

| Rule | Default | Effect |
| --- | --- | --- |
| 2s clear the pile | on | The top rank ends the trick; the player leads again |
| Revolution | on | Four of a kind reverses the card order |
| Skip on match | off | Matching the pile's rank is legal and skips the next player |

## Develop

```bash
npm install
npm run dev      # http://localhost:5173 — online rooms work locally (in-memory store)
npm test         # rules engine tests (incl. thousands of simulated bot games)
npm run build    # production build into dist/
```

## Project layout

```
src/game/engine.ts   pure, immutable rules engine (deal, exchange, plays, tricks, scoring)
src/game/bot.ts      heuristic bot (also powers the Hint button)
src/game/cards.ts    deck, ranks, ordering
src/App.tsx          screens: home, local game, online game
src/components/      table, lobby, home, cards, rules modal
src/online/          polling client + shared view types
server/rooms.ts      room API: lobby, actions, hidden hands, server-side bots
server/store.ts      Upstash Redis store (compare-and-swap writes) + in-memory store for dev/tests
api/room.ts          Vercel function entry (GET = poll, POST = action)
```

## Deploy on Vercel

1. Import this repo at <https://vercel.com/new> and deploy (Vite is auto-detected).
2. In the project: **Storage → Create Database → Upstash for Redis** (free plan) → connect it to the project for all environments.
   This adds `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) env vars.
3. **Deployments → ⋯ → Redeploy** so the function picks up the env vars.

Single-player works without step 2; online rooms show a clear error until Redis is connected.

Usage: a 3–4 player session uses roughly 10k Redis commands per hour of play, well inside Upstash's free monthly allowance for casual games.
