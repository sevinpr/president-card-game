import { useEffect, useState } from 'react';
import { botMove } from './game/bot.js';
import { applyGive, applyPass, applyPlay, DEFAULT_RULES, type GameState, newGame, startRound } from './game/engine.js';
import { Home, type Settings } from './components/Home';
import { Lobby } from './components/Lobby';
import { RulesModal } from './components/RulesModal';
import { Table } from './components/Table';
import { forgetSession, loadSession, post, saveSession, type Session, useRoom } from './online/client.js';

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
    /* storage unavailable */
  }
}

function roomFromUrl(): string | null {
  const c = new URLSearchParams(location.search).get('room');
  return c && /^[A-Za-z0-9]{5}$/.test(c) ? c.toUpperCase() : null;
}

function setRoomInUrl(code: string | null) {
  history.replaceState(null, '', code ? `/?room=${code}` : '/');
}

type Mode = { kind: 'home'; notice?: string } | { kind: 'local' } | { kind: 'online'; session: Session };

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [showRules, setShowRules] = useState(false);
  const [mode, setMode] = useState<Mode>(() => {
    const code = roomFromUrl();
    const s = code ? loadSession(code) : null;
    return s ? { kind: 'online', session: s } : { kind: 'home' };
  });

  useEffect(() => saveSettings(settings), [settings]);

  const name = settings.name.trim() || 'You';
  const rulesModal = showRules ? <RulesModal onClose={() => setShowRules(false)} /> : null;
  const openRules = () => setShowRules(true);

  const enterRoom = (session: Session) => {
    saveSession(session);
    setRoomInUrl(session.code);
    setMode({ kind: 'online', session });
  };

  const exitToHome = (notice?: string) => {
    setRoomInUrl(null);
    setMode({ kind: 'home', notice });
  };

  if (mode.kind === 'local') {
    return (
      <>
        <LocalGame settings={settings} playerName={name} onQuit={() => exitToHome()} onRules={openRules} />
        {rulesModal}
      </>
    );
  }

  if (mode.kind === 'online') {
    const code = mode.session.code;
    return (
      <>
        <OnlineGame
          key={code}
          session={mode.session}
          onRules={openRules}
          onExit={(notice, forget) => {
            if (forget) forgetSession(code);
            exitToHome(notice);
          }}
        />
        {rulesModal}
      </>
    );
  }

  return (
    <>
      <Home
        settings={settings}
        onChange={setSettings}
        initialCode={roomFromUrl() ?? undefined}
        notice={mode.notice}
        onRules={openRules}
        onStartLocal={() => setMode({ kind: 'local' })}
        onCreateRoom={async () => {
          const r = await post({ action: 'create', name, rules: settings.rules });
          if (r.error || !r.token || !r.view) return r.error ?? 'Could not create a room.';
          enterRoom({ code: r.view.code, token: r.token });
          return null;
        }}
        onJoinRoom={async (raw) => {
          const code = raw.toUpperCase();
          const existing = loadSession(code);
          if (existing) {
            enterRoom(existing);
            return null;
          }
          const r = await post({ action: 'join', code, name });
          if (r.error || !r.token) return r.error ?? 'Could not join.';
          enterRoom({ code, token: r.token });
          return null;
        }}
      />
      {rulesModal}
    </>
  );
}

// ---------- single player ----------

interface LocalProps {
  settings: Settings;
  playerName: string;
  onQuit: () => void;
  onRules: () => void;
}

function LocalGame({ settings, playerName, onQuit, onRules }: LocalProps) {
  const [game, setGame] = useState<GameState>(() =>
    newGame(
      [{ name: playerName, isHuman: true }, ...BOT_NAMES.slice(0, settings.opponents).map((n) => ({ name: n, isHuman: false }))],
      settings.rules,
    ),
  );

  useEffect(() => {
    if (game.phase !== 'playing') return;
    const cur = game.players[game.current];
    if (cur.isHuman) return;
    const humanOut = game.players[0].place !== null;
    const delay = DELAY[settings.speed] * (humanOut ? 0.4 : 1) * (game.pile.length === 0 ? 1.25 : 1);
    const t = setTimeout(() => {
      setGame((g) => {
        if (g.phase !== 'playing' || g.current !== cur.id) return g;
        const m = botMove(g, cur.id);
        return m.type === 'play' ? applyPlay(g, cur.id, m.ids) : applyPass(g, cur.id);
      });
    }, delay);
    return () => clearTimeout(t);
  }, [game, settings.speed]);

  const wrap = (fn: () => GameState) => {
    try {
      setGame(fn());
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };

  return (
    <Table
      game={game}
      me={0}
      isHost
      onPlay={(ids) => wrap(() => applyPlay(game, 0, ids))}
      onPass={() => wrap(() => applyPass(game, 0))}
      onGive={(ids) => wrap(() => applyGive(game, 0, ids))}
      onNextRound={() => wrap(() => startRound(game))}
      onQuit={onQuit}
      quitLabel="Quit"
      onRules={onRules}
    />
  );
}

// ---------- online ----------

interface OnlineProps {
  session: Session;
  onExit: (notice?: string, forget?: boolean) => void;
  onRules: () => void;
}

function OnlineGame({ session, onExit, onRules }: OnlineProps) {
  const { view, fatal, netError, send } = useRoom(session);

  useEffect(() => {
    if (fatal) onExit(fatal, true);
  }, [fatal, onExit]);

  if (!view) {
    return (
      <div className="setup">
        <p className="muted">{netError ?? `Connecting to room ${session.code}…`}</p>
        <button className="btn ghost" onClick={() => onExit()}>
          Cancel
        </button>
      </div>
    );
  }

  const isHost = view.me === view.hostSeat;

  if (!view.game) {
    return (
      <Lobby
        view={view}
        send={send}
        netError={netError}
        onRules={onRules}
        onLeave={async () => {
          if (!isHost) await send('leave');
          onExit(undefined, true);
        }}
      />
    );
  }

  return (
    <Table
      game={view.game}
      me={view.me}
      seats={view.seats}
      roomCode={view.code}
      isHost={isHost}
      hostName={view.seats[view.hostSeat]?.name}
      notice={netError}
      onPlay={(ids) => send('play', { ids })}
      onPass={() => send('pass')}
      onGive={(ids) => send('give', { ids })}
      onNextRound={() => send('nextRound')}
      onReplace={(seat) => {
        if (confirm(`Replace ${view.seats[seat].name} with a bot for the rest of the game?`)) send('replaceWithBot', { seat });
      }}
      onBackToLobby={isHost ? () => send('backToLobby') : undefined}
      onQuit={() => onExit(`You left room ${view.code}. Enter the code again to rejoin your seat.`)}
      quitLabel="Leave"
      onRules={onRules}
    />
  );
}
