import { useState } from 'react';
import type { Rules } from '../game/engine.js';

export type Speed = 'slow' | 'normal' | 'fast';

export interface Settings {
  name: string;
  opponents: number;
  speed: Speed;
  rules: Rules;
}

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onStartLocal: () => void;
  onCreateRoom: () => Promise<string | null>;
  onJoinRoom: (code: string) => Promise<string | null>;
  onRules: () => void;
  initialCode?: string;
  notice?: string | null;
}

export const RULE_TEXT: { key: keyof Rules; label: string; help: string }[] = [
  { key: 'topCardClears', label: '2s clear the pile', help: 'Playing the top rank ends the trick; you lead again.' },
  { key: 'revolution', label: 'Revolution', help: 'Four of a kind reverses the card order (3s become highest).' },
  { key: 'skipOnMatch', label: 'Skip on match', help: 'Matching the previous rank is allowed and skips the next player.' },
];

export function RuleToggles({ rules, onChange }: { rules: Rules; onChange?: (r: Rules) => void }) {
  return (
    <fieldset className="rules" disabled={!onChange}>
      <legend>House rules</legend>
      {RULE_TEXT.map((r) => (
        <label key={r.key} className="toggle">
          <input type="checkbox" checked={rules[r.key]} onChange={(e) => onChange?.({ ...rules, [r.key]: e.target.checked })} />
          <span>
            <strong>{r.label}</strong>
            <small>{r.help}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function Home({ settings, onChange, onStartLocal, onCreateRoom, onJoinRoom, onRules, initialCode, notice }: Props) {
  const [tab, setTab] = useState<'online' | 'bots'>('online');
  const [code, setCode] = useState(initialCode ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const hasName = settings.name.trim().length > 0;

  const go = async (fn: () => Promise<string | null>) => {
    if (!hasName) return setError('Enter your name first.');
    setBusy(true);
    setError(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <div className="setup">
      <h1>
        <span className="suit red">♥</span> President <span className="suit">♠</span>
      </h1>
      <p className="tagline">Get rid of your cards first. Climb from Scum to President.</p>

      <div className="panel">
        {notice && <div className="notice inline">{notice}</div>}
        <label className="field">
          <span>Your name</span>
          <input value={settings.name} maxLength={16} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Sevin" autoFocus />
        </label>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'online'} className={tab === 'online' ? 'on' : ''} onClick={() => setTab('online')}>
            Play with friends
          </button>
          <button role="tab" aria-selected={tab === 'bots'} className={tab === 'bots' ? 'on' : ''} onClick={() => setTab('bots')}>
            Play vs bots
          </button>
        </div>

        {tab === 'online' ? (
          <div className="online-box">
            <form
              className="join-row"
              onSubmit={(e) => {
                e.preventDefault();
                go(() => onJoinRoom(code));
              }}
            >
              <input
                className="code-input"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))}
                placeholder="ROOM CODE"
                aria-label="Room code"
              />
              <button className="btn" type="submit" disabled={busy || code.length !== 5}>
                Join
              </button>
            </form>
            <div className="or">or</div>
            <button className="btn primary wide" disabled={busy} onClick={() => go(onCreateRoom)}>
              Create a room
            </button>
            <p className="muted small">Create a room, then send the invite link to your friends. Empty seats can be filled with bots.</p>
          </div>
        ) : (
          <>
            <label className="field">
              <span>Opponents</span>
              <div className="seg">
                {[2, 3, 4, 5].map((n) => (
                  <button type="button" key={n} className={settings.opponents === n ? 'on' : ''} onClick={() => set({ opponents: n })}>
                    {n}
                  </button>
                ))}
              </div>
            </label>
            <label className="field">
              <span>Bot speed</span>
              <div className="seg">
                {(['slow', 'normal', 'fast'] as const).map((sp) => (
                  <button type="button" key={sp} className={settings.speed === sp ? 'on' : ''} onClick={() => set({ speed: sp })}>
                    {sp}
                  </button>
                ))}
              </div>
            </label>
            <RuleToggles rules={settings.rules} onChange={(rules) => set({ rules })} />
            <button className="btn primary wide" onClick={onStartLocal}>
              Deal cards
            </button>
          </>
        )}

        {error && <div className="form-error">{error}</div>}
        <button type="button" className="btn ghost small center-btn" onClick={onRules}>
          How to play
        </button>
      </div>
    </div>
  );
}
