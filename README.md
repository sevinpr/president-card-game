# President — Card Game

Play **President** (a.k.a. Scum / Asshole) against 2–5 bots in the browser. Built with React + TypeScript + Vite; no backend.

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
npm run dev      # http://localhost:5173
npm test         # rules engine tests (incl. thousands of simulated bot games)
npm run build    # production build into dist/
```

## Project layout

```
src/game/engine.ts   pure, immutable rules engine (deal, exchange, plays, tricks, scoring)
src/game/bot.ts      heuristic bot (also powers the Hint button)
src/game/cards.ts    deck, ranks, ordering
src/App.tsx          table UI and game loop
src/components/      cards, setup screen, rules modal
```

## Deploy on Vercel

1. Go to <https://vercel.com/new> and import this GitHub repo.
2. Vercel detects Vite automatically (build `npm run build`, output `dist`). Click **Deploy**.
3. Every push to `main` redeploys; pull requests get preview URLs.

Or from the CLI: `npm i -g vercel && vercel --prod`.
