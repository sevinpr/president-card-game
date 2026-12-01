import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { botMove } from '../game/bot.js';
import { rankLabel, sortCards } from '../game/cards.js';
import { canPass, type GameState, handSize, type Player, titlesFor, validateGive, validatePlay } from '../game/engine.js';
import type { SeatView } from '../online/types.js';
import { CardBacks, CardView } from './CardView';

type Result = string | null | void;

export interface TableProps {
  game: GameState;
  me: number;
  /** Online only: connection info per seat. */
  seats?: SeatView[];
  roomCode?: string;
  isHost: boolean;
  hostName?: string;
  onPlay: (ids: string[]) => Promise<Result> | Result;
  onPass: () => Promise<Result> | Result;
  onGive: (ids: string[]) => Promise<Result> | Result;
  onNextRound: () => Promise<Result> | Result;
  onReplace?: (seat: number) => void;
  onQuit: () => void;
  quitLabel: string;
  onBackToLobby?: () => void;
  onRules: () => void;
  notice?: string | null;
}

export function Table(props: TableProps) {
  const { game, me: meId, seats, roomCode, isHost, onQuit, quitLabel, onRules, notice } = props;
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const [copied, setCopied] = useState(false);

  const me = game.players[meId];
  const opponents = [...game.players.slice(meId + 1), ...game.players.slice(0, meId)];
  const hand = useMemo(() => sortCards(me.hand, game.revolution), [me.hand, game.revolution]);
  const myGive = game.phase === 'exchange' ? game.pendingGives.find((g) => g.from === meId) : undefined;
  const myTurn = game.phase === 'playing' && game.current === meId;

  // Keep the selection in sync with the hand.
  const handKey = me.hand.map((c) => c.id).join(',');
  useEffect(() => {
    setSelected((sel) => sel.filter((id) => handKey.split(',').includes(id)));
  }, [handKey]);
  useEffect(() => setError(null), [selected, game.current, game.phase]);

  const run = async (fn: () => Promise<Result> | Result) => {
    if (busy) return;
    setBusy(true);
    try {
      const err = await fn();
      if (err) setError(err);
      else setSelected([]);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: string) => setSelected((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]));
  const selectRank = (rank: number) => setSelected(me.hand.filter((c) => c.rank === rank).map((c) => c.id));

  const play = () => {
    const err = validatePlay(game, meId, selected);
    if (err) return setError(err);
    run(() => props.onPlay(selected));
  };
  const pass = () => {
    if (!canPass(game, meId)) return setError('You are leading — you must play.');
    run(() => props.onPass());
  };
  const give = () => {
    const err = validateGive(game, meId, selected);
    if (err) return setError(err);
    run(() => props.onGive(selected));
  };
  const hint = () => {
    const m = botMove(game, meId);
    if (m.type === 'play') setSelected(m.ids);
    else setError('Hint: passing looks good here.');
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${location.origin}/?room=${roomCode}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const liveCheck = myTurn && selected.length ? validatePlay(game, meId, selected) : null;

  let prompt: string;
  if (myGive) {
    const to = game.players[myGive.to];
    prompt = `You're ${me.title}. Choose ${myGive.count} card${myGive.count > 1 ? 's' : ''} to give to ${to.name} (${to.title}).`;
  } else if (game.phase === 'exchange') {
    const waiting = game.pendingGives.map((g) => game.players[g.from].name).join(' & ');
    prompt = `Waiting for ${waiting} to give cards back…`;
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
          {roomCode && (
            <button className="badge code" onClick={copyLink} title="Copy invite link">
              {copied ? 'Link copied' : `Room ${roomCode}`}
            </button>
          )}
          <span>Round {game.round}</span>
          {game.revolution && <span className="badge rev">⚡ Revolution</span>}
        </div>
        <div className="top-actions">
          <button className="btn small ghost" onClick={() => setShowLog((v) => !v)}>
            {showLog ? 'Hide log' : 'Log'}
          </button>
          <button className="btn small ghost" onClick={onRules}>
            Rules
          </button>
          <button className="btn small ghost" onClick={onQuit}>
            {quitLabel}
          </button>
        </div>
      </header>
      {notice && <div className="notice">{notice}</div>}

      <div className="layout">
        <main className="felt">
          <section className="opponents">
            {opponents.map((p) => (
              <Seat
                key={p.id}
                player={p}
                game={game}
                seat={seats?.[p.id]}
                onReplace={isHost && props.onReplace && seats?.[p.id]?.kind === 'human' && !seats[p.id].online ? () => props.onReplace!(p.id) : undefined}
              />
            ))}
          </section>

          <section className="center">
            <Pile game={game} />
          </section>

          <section className={`you ${myTurn || myGive ? 'active' : ''}`}>
            <div className="you-head">
              <div className="you-name">
                <strong>{me.name}</strong>
                {me.title && <TitleBadge title={me.title} />}
                <span className="score">{me.score} pts</span>
                <Status player={me} game={game} />
              </div>
              <div className={`prompt ${error ? 'err' : ''}`} role="status">
                {error ?? liveCheck ?? prompt}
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
                <button className="btn primary" disabled={busy || selected.length !== myGive.count} onClick={give}>
                  Give {selected.length}/{myGive.count}
                </button>
              ) : (
                <>
                  <button className="btn ghost" disabled={!myTurn} onClick={hint}>
                    Hint
                  </button>
                  <button className="btn ghost" disabled={!selected.length} onClick={() => setSelected([])}>
                    Clear
                  </button>
                  <button className="btn" disabled={busy || !myTurn || !game.pile.length} onClick={pass}>
                    Pass
                  </button>
                  <button className="btn primary" disabled={busy || !myTurn || !selected.length || !!liveCheck} onClick={play}>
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

      {game.phase === 'roundOver' && (
        <RoundOver
          game={game}
          me={meId}
          canAdvance={isHost}
          hostName={props.hostName}
          onNext={() => run(() => props.onNextRound())}
          secondaryLabel={props.onBackToLobby ? 'Back to lobby' : quitLabel}
          onSecondary={props.onBackToLobby ?? onQuit}
        />
      )}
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

function Seat({ player, game, seat, onReplace }: { player: Player; game: GameState; seat?: SeatView; onReplace?: () => void }) {
  const active = game.phase === 'playing' && game.current === player.id;
  const offline = seat && seat.kind === 'human' && !seat.online;
  return (
    <div className={`seat ${active ? 'active' : ''} ${player.place !== null ? 'done' : ''}`}>
      <div className="seat-head">
        <strong>
          {seat && <span className={`dot ${offline ? 'off' : 'on'}`} title={offline ? 'Offline' : seat.kind === 'bot' ? 'Bot' : 'Online'} />}
          {player.name}
        </strong>
        <span className="score">{player.score} pts</span>
      </div>
      <div className="seat-badges">
        {!player.isHuman && seat && <span className="chip bot">Bot</span>}
        {player.title && <TitleBadge title={player.title} />}
        <Status player={player} game={game} />
      </div>
      <CardBacks count={handSize(player)} />
      {onReplace && (
        <button className="btn tiny" onClick={onReplace}>
          Replace with bot
        </button>
      )}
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

  if (game.lastTrick && game.phase === 'playing') {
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

  if (game.phase !== 'playing') return null;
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

interface RoundOverProps {
  game: GameState;
  me: number;
  canAdvance: boolean;
  hostName?: string;
  onNext: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
}

function RoundOver({ game, me, canAdvance, hostName, onNext, secondaryLabel, onSecondary }: RoundOverProps): ReactNode {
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
              <tr key={id} className={id === me ? 'me' : ''}>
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
            <li key={p.id} className={p.id === me ? 'me' : ''}>
              <span>{p.name}</span>
              <span>
                {p.score} {p.score === 1 ? 'pt' : 'pts'}
              </span>
            </li>
          ))}
        </ol>
        <p className="muted small note">
          Next round: Scum gives the President their 2 best cards{n >= 4 ? ', Vice-Scum gives the VP 1' : ''}.
        </p>
        <div className="actions">
          {(canAdvance || secondaryLabel !== 'Back to lobby') && (
            <button className="btn ghost" onClick={onSecondary}>
              {secondaryLabel}
            </button>
          )}
          {canAdvance ? (
            <button className="btn primary" onClick={onNext} autoFocus>
              Next round
            </button>
          ) : (
            <span className="muted">Waiting for {hostName ?? 'the host'} to deal the next round…</span>
          )}
        </div>
      </div>
    </div>
  );
}
