import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { botMove } from './game/bot';
import { rankLabel, sortCards } from './game/cards';
import {
  applyGive,
  applyPass,
  applyPlay,
  canPass,
  DEFAULT_RULES,
  type GameState,
  newGame,
  type Player,
  startRound,
  titlesFor,
  validateGive,
  validatePlay,
} from './game/engine';
import { CardBacks, CardView } from './components/CardView';
import { RulesModal } from './components/RulesModal';
import { type Settings, Setup } from './components/Setup';

const HUMAN = 0;
const BOT_NAMES = ['Ada', 'Bruno', 'Chen', 'Dara', 'Emeka', 'Freya'];
const DELAY = { slow: 1400, normal: 850, fast: 380 };
const STORAGE_KEY = 'president.settings.v1';

function loadSettings(): Settings {
  const fallback: Settings = { name: '', opponents: 3, speed: 'normal', rules: DEFAULT_RULES };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const s = JSON.parse(raw) as Partial<Settings>;
    return { ...fallback, ...s, rules: { ...DEFAULT_RULES, ...s.rules } };
  } catch {
    return fallback;
  }
}

function saveSettings(s: Settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable — ignore */
  }
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [game, setGame] = useState<GameState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showLog, setShowLog] = useState(false);

  useEffect(() => saveSettings(settings), [settings]);

  // Bots take their turns on a timer.
  useEffect(() => {
    if (!game || game.phase !== 'playing') return;
    const cur = game.players[game.current];
    if (cur.isHuman) return;
    const humanOut = game.players[HUMAN].place !== null;
    const delay = DELAY[settings.speed] * (humanOut ? 0.4 : 1) * (game.pile.length === 0 ? 1.25 : 1);
    const t = setTimeout(() => {
      setGame((g) => {
        if (!g || g.phase !== 'playing' || g.current !== cur.id) return g;
        const m = botMove(g, cur.id);
        return m.type === 'play' ? applyPlay(g, cur.id, m.ids) : applyPass(g, cur.id);
      });
    }, delay);
    return () => clearTimeout(t);
  }, [game, settings.speed]);

  // Drop selection whenever the hand changes under us.
  const handKey = game?.players[HUMAN].hand.map((c) => c.id).join(',');
  useEffect(() => {
    setSelected((sel) => sel.filter((id) => handKey?.split(',').includes(id)));
  }, [handKey]);

  useEffect(() => setError(null), [selected, game?.current, game?.phase]);

  const start = () => {
    const name = settings.name.trim() || 'You';
    const players = [{ name, isHuman: true }, ...BOT_NAMES.slice(0, settings.opponents).map((n) => ({ name: n, isHuman: false }))];
    setGame(newGame(players, settings.rules));
    setSelected([]);
  };

  if (!game) {
    return (
      <>
        <Setup settings={settings} onChange={setSettings} onStart={start} onRules={() => setShowRules(true)} />
        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </>
    );
  }

  return (
    <Table
      game={game}
      selected={selected}
      error={error}
      showLog={showLog}
      onToggleLog={() => setShowLog((v) => !v)}
      onSelect={setSelected}
      onError={setError}
      onUpdate={(g) => {
        setGame(g);
        setSelected([]);
      }}
      onNextRound={() => {
        setGame(startRound(game));
        setSelected([]);
      }}
      onQuit={() => setGame(null)}
      onRules={() => setShowRules(true)}
      rulesModal={showRules ? <RulesModal onClose={() => setShowRules(false)} /> : null}
    />
  );
}

interface TableProps {
  game: GameState;
  selected: string[];
  error: string | null;
  showLog: boolean;
  onToggleLog: () => void;
  onSelect: (ids: string[]) => void;
  onError: (e: string | null) => void;
  onUpdate: (g: GameState) => void;
  onNextRound: () => void;
  onQuit: () => void;
  onRules: () => void;
  rulesModal: ReactNode;
}

function Table({ game, selected, error, showLog, onToggleLog, onSelect, onError, onUpdate, onNextRound, onQuit, onRules, rulesModal }: TableProps) {
  const me = game.players[HUMAN];
  const opponents = game.players.filter((p) => p.id !== HUMAN);
  const hand = useMemo(() => sortCards(me.hand, game.revolution), [me.hand, game.revolution]);
  const myGive = game.phase === 'exchange' ? game.pendingGives.find((g) => g.from === HUMAN) : undefined;
  const myTurn = game.phase === 'playing' && game.current === HUMAN;

  const toggle = (id: string) => onSelect(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const selectRank = (rank: number) => onSelect(me.hand.filter((c) => c.rank === rank).map((c) => c.id));

  const play = () => {
    const err = validatePlay(game, HUMAN, selected);
    if (err) return onError(err);
    onUpdate(applyPlay(game, HUMAN, selected));
  };
  const pass = () => {
    if (!canPass(game, HUMAN)) return onError('You are leading — you must play.');
    onUpdate(applyPass(game, HUMAN));
  };
  const give = () => {
    const err = validateGive(game, HUMAN, selected);
    if (err) return onError(err);
    onUpdate(applyGive(game, HUMAN, selected));
  };
  const hint = () => {
    const m = botMove(game, HUMAN);
    if (m.type === 'play') onSelect(m.ids);
    else onError('Hint: passing looks good here.');
  };

  const liveCheck = myTurn && selected.length ? validatePlay(game, HUMAN, selected) : null;

  let prompt: string;
  if (myGive) {
    const to = game.players[myGive.to];
    prompt = `You're ${me.title}. Choose ${myGive.count} card${myGive.count > 1 ? 's' : ''} to give to ${to.name} (${to.title}).`;
  } else if (game.phase === 'exchange') {
    prompt = 'Waiting for the card exchange…';
  } else if (me.place !== null && game.phase === 'playing') {
    prompt = `You finished #${me.place}. Watching the others…`;
  } else if (myTurn) {
    prompt = game.pile.length ? 'Your turn — beat the pile or pass.' : game.mustInclude ? 'You lead — your play must include the 3♣.' : 'Your lead — play anything.';
  } else if (game.phase === 'playing') {
    prompt = `${game.players[game.current].name} is thinking…`;
  } else {
    prompt = 'Round over.';
  }

  return (
    <div className="game">
      <header className="topbar">
        <div className="brand">
          <span className="suit red">♥</span> President
        </div>
        <div className="meta">
          <span>Round {game.round}</span>
          {game.revolution && <span className="badge rev">⚡ Revolution</span>}
        </div>
        <div className="top-actions">
          <button className="btn small ghost" onClick={onToggleLog}>
            {showLog ? 'Hide log' : 'Log'}
          </button>
          <button className="btn small ghost" onClick={onRules}>
            Rules
          </button>
          <button className="btn small ghost" onClick={onQuit}>
            Quit
          </button>
        </div>
      </header>

      <div className="layout">
        <main className="felt">
          <section className="opponents">
            {opponents.map((p) => (
              <Seat key={p.id} player={p} game={game} />
            ))}
          </section>

          <section className="center">
            <Pile game={game} />
          </section>

          <section className={`you ${myTurn ? 'active' : ''}`}>
            <div className="you-head">
              <div className="you-name">
                <strong>{me.name}</strong>
                {me.title && <TitleBadge title={me.title} />}
                <span className="score">{me.score} pts</span>
                <Status player={me} game={game} />
              </div>
              <div className="prompt" role="status">
                {error ?? (liveCheck ? liveCheck : prompt)}
              </div>
            </div>

            <div className="hand">
              {hand.map((c) => (
                <CardView
                  key={c.id}
                  card={c}
                  selected={selected.includes(c.id)}
                  onClick={myTurn || myGive ? () => toggle(c.id) : undefined}
                  onDoubleClick={myTurn ? () => selectRank(c.rank) : undefined}
                />
              ))}
              {!hand.length && <div className="empty-hand">No cards left</div>}
            </div>

            <div className="action-bar">
              {myGive ? (
                <button className="btn primary" disabled={selected.length !== myGive.count} onClick={give}>
                  Give {selected.length}/{myGive.count}
                </button>
              ) : (
                <>
                  <button className="btn ghost" disabled={!myTurn} onClick={hint}>
                    Hint
                  </button>
                  <button className="btn ghost" disabled={!selected.length} onClick={() => onSelect([])}>
                    Clear
                  </button>
                  <button className="btn" disabled={!myTurn || !game.pile.length} onClick={pass}>
                    Pass
                  </button>
                  <button className="btn primary" disabled={!myTurn || !selected.length || !!liveCheck} onClick={play}>
                    Play{selected.length ? ` ${selected.length}` : ''}
                  </button>
                </>
              )}
            </div>
          </section>
        </main>

        {showLog && (
          <aside className="log">
            <h3>Game log</h3>
            <ol>
              {game.log
                .slice()
                .reverse()
                .slice(0, 80)
                .map((l, i) => (
                  <li key={game.log.length - i} className={l.startsWith('—') ? 'round' : ''}>
                    {l}
                  </li>
                ))}
            </ol>
          </aside>
        )}
      </div>

      {game.phase === 'roundOver' && <RoundOver game={game} onNext={onNextRound} onQuit={onQuit} />}
      {rulesModal}
    </div>
  );
}

function TitleBadge({ title }: { title: string }) {
  return <span className={`badge title-${title.toLowerCase().replace(/[^a-z]/g, '')}`}>{title}</span>;
}

function Status({ player, game }: { player: Player; game: GameState }) {
  if (player.place !== null) return <span className="chip out">Out #{player.place}</span>;
  if (game.phase === 'playing' && game.current === player.id) return <span className="chip turn">Turn</span>;
  if (game.passed.includes(player.id)) return <span className="chip passed">Passed</span>;
  return null;
}

function Seat({ player, game }: { player: Player; game: GameState }) {
  const active = game.phase === 'playing' && game.current === player.id;
  return (
    <div className={`seat ${active ? 'active' : ''} ${player.place !== null ? 'done' : ''}`}>
      <div className="seat-head">
        <strong>{player.name}</strong>
        <span className="score">{player.score} pts</span>
      </div>
      <div className="seat-badges">
        {player.title && <TitleBadge title={player.title} />}
        <Status player={player} game={game} />
      </div>
      <CardBacks count={player.hand.length} />
    </div>
  );
}

function Pile({ game }: { game: GameState }) {
  const name = (id: number) => game.players[id].name;
  if (game.pile.length) {
    const plays = game.pile.slice(-3);
    const top = plays[plays.length - 1];
    return (
      <div className="pile">
        <div className="pile-stack">
          {plays.map((pl, i) => (
            <div key={game.pile.length - plays.length + i} className={`pile-play ${pl === top ? 'top' : 'under'}`} style={{ zIndex: i }}>
              {pl.cards.map((c) => (
                <CardView key={c.id} card={c} small={pl !== top} />
              ))}
            </div>
          ))}
        </div>
        <div className="pile-caption">
          <strong>{name(top.playerId)}</strong> played {describe(top.cards.length, top.cards[0].rank)}
        </div>
      </div>
    );
  }

  if (game.phase === 'exchange' || (game.exchangeNotes.length && !game.lastTrick)) {
    return (
      <div className="pile empty">
        <h3>Card exchange</h3>
        <ul className="notes">
          {game.exchangeNotes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
        {game.phase === 'playing' && <p className="muted">{name(game.current)} leads.</p>}
      </div>
    );
  }

  if (game.lastTrick) {
    return (
      <div className="pile empty">
        <div className="pile-play faded">
          {game.lastTrick.cards.map((c) => (
            <CardView key={c.id} card={c} small />
          ))}
        </div>
        <p className="muted">
          {name(game.lastTrick.playerId)} took the trick · <strong>{name(game.current)}</strong> leads
        </p>
      </div>
    );
  }

  return (
    <div className="pile empty">
      <p className="muted">
        <strong>{name(game.current)}</strong> leads{game.mustInclude ? ' with the 3♣' : ''}.
      </p>
    </div>
  );
}

function describe(n: number, rank: number) {
  const r = rankLabel(rank);
  return ['', `a ${r}`, `a pair of ${r}s`, `three ${r}s`, `four ${r}s`][n] ?? `${n} × ${r}`;
}

function RoundOver({ game, onNext, onQuit }: { game: GameState; onNext: () => void; onQuit: () => void }) {
  const n = game.players.length;
  const titles = titlesFor(n);
  const ranking = game.players.slice().sort((a, b) => b.score - a.score);
  return (
    <div className="overlay">
      <div className="modal" role="dialog" aria-label="Round results">
        <h2>Round {game.round} results</h2>
        <table className="results">
          <thead>
            <tr>
              <th>#</th>
              <th>Player</th>
              <th>Title</th>
              <th>Pts</th>
            </tr>
          </thead>
          <tbody>
            {game.finishOrder.map((id, i) => (
              <tr key={id} className={id === HUMAN ? 'me' : ''}>
                <td>{i + 1}</td>
                <td>{game.players[id].name}</td>
                <td>
                  <TitleBadge title={titles[i]} />
                </td>
                <td>+{n - 1 - i}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Standings</h3>
        <ol className="standings">
          {ranking.map((p) => (
            <li key={p.id} className={p.id === HUMAN ? 'me' : ''}>
              <span>{p.name}</span>
              <span>{p.score} {p.score === 1 ? 'pt' : 'pts'}</span>
            </li>
          ))}
        </ol>
        <p className="muted small note">Next round: Scum gives the President their 2 best cards{n >= 4 ? ', Vice-Scum gives the VP 1' : ''}.</p>
        <div className="actions">
          <button className="btn ghost" onClick={onQuit}>
            New game
          </button>
          <button className="btn primary" onClick={onNext} autoFocus>
            Next round
          </button>
        </div>
      </div>
    </div>
  );
}
