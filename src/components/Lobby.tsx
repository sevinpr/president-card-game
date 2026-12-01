import { useState } from 'react';
import type { RoomView } from '../online/types.js';
import { RuleToggles } from './Home';

interface Props {
  view: RoomView;
  send: (action: string, extra?: Record<string, unknown>) => Promise<string | null>;
  onLeave: () => void;
  onRules: () => void;
  netError: string | null;
}

export function Lobby({ view, send, onLeave, onRules, netError }: Props) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = view.me === view.hostSeat;
  const link = `${location.origin}/?room=${view.code}`;
  const full = view.seats.length >= 7;

  const act = async (action: string, extra?: Record<string, unknown>) => {
    setError(await send(action, extra));
  };

  const copy = async () => {
    try {
      if (navigator.share && /Mobi/.test(navigator.userAgent)) {
        await navigator.share({ title: 'Play President with me', url: link });
      } else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="setup">
      <h1>
        <span className="suit red">♥</span> President <span className="suit">♠</span>
      </h1>
      <div className="panel">
        <div className="room-code">
          <span className="muted small">Room code</span>
          <strong>{view.code}</strong>
          <button className="btn small" onClick={copy}>
            {copied ? 'Copied!' : 'Copy invite link'}
          </button>
          <code className="link">{link}</code>
        </div>

        <div className="field">
          <span>
            Players ({view.seats.length}/7)
          </span>
          <ul className="seats">
            {view.seats.map((s, i) => (
              <li key={i} className={i === view.me ? 'me' : ''}>
                <span className={`dot ${s.online ? 'on' : 'off'}`} />
                <span className="seat-name">{s.name}</span>
                {i === view.hostSeat && <span className="chip host">Host</span>}
                {s.kind === 'bot' && <span className="chip bot">Bot</span>}
                {i === view.me && <span className="chip self">You</span>}
                {isHost && i !== view.me && (
                  <button className="btn tiny ghost" onClick={() => act('removeSeat', { seat: i })} aria-label={`Remove ${s.name}`}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          {isHost && (
            <button className="btn small" disabled={full} onClick={() => act('addBot')}>
              + Add bot
            </button>
          )}
        </div>

        <RuleToggles rules={view.rules} onChange={isHost ? (rules) => act('setRules', { rules }) : undefined} />

        {(error || netError) && <div className="form-error">{error ?? netError}</div>}

        <div className="actions">
          <button className="btn ghost" onClick={onRules}>
            How to play
          </button>
          <button className="btn ghost" onClick={onLeave}>
            Leave
          </button>
          {isHost ? (
            <button className="btn primary" disabled={view.seats.length < 3} onClick={() => act('start')}>
              {view.seats.length < 3 ? 'Need 3+ players' : 'Start game'}
            </button>
          ) : (
            <span className="muted">Waiting for {view.seats[view.hostSeat]?.name ?? 'the host'} to start…</span>
          )}
        </div>
      </div>
    </div>
  );
}
