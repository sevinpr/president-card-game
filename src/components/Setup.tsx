import type { Rules } from '../game/engine';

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
  onStart: () => void;
  onRules: () => void;
}

const RULE_TEXT: { key: keyof Rules; label: string; help: string }[] = [
  { key: 'topCardClears', label: '2s clear the pile', help: 'Playing the top rank ends the trick; you lead again.' },
  { key: 'revolution', label: 'Revolution', help: 'Four of a kind reverses the card order (3s become highest).' },
  { key: 'skipOnMatch', label: 'Skip on match', help: 'Matching the previous rank is allowed and skips the next player.' },
];

export function Setup({ settings, onChange, onStart, onRules }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  return (
    <div className="setup">
      <h1>
        <span className="suit red">♥</span> President <span className="suit">♠</span>
      </h1>
      <p className="tagline">Get rid of your cards first. Climb from Scum to President.</p>

      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          onStart();
        }}
      >
        <label className="field">
          <span>Your name</span>
          <input value={settings.name} maxLength={16} onChange={(e) => set({ name: e.target.value })} placeholder="You" />
        </label>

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

        <fieldset className="rules">
          <legend>House rules</legend>
          {RULE_TEXT.map((r) => (
            <label key={r.key} className="toggle">
              <input type="checkbox" checked={settings.rules[r.key]} onChange={(e) => set({ rules: { ...settings.rules, [r.key]: e.target.checked } })} />
              <span>
                <strong>{r.label}</strong>
                <small>{r.help}</small>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="actions">
          <button type="button" className="btn ghost" onClick={onRules}>
            How to play
          </button>
          <button type="submit" className="btn primary">
            Deal cards
          </button>
        </div>
      </form>
    </div>
  );
}
