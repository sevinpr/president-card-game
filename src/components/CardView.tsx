import { type Card, isRed, rankLabel, SUIT_SYMBOL } from '../game/cards';

interface Props {
  card: Card;
  selected?: boolean;
  disabled?: boolean;
  small?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
}

export function CardView({ card, selected, disabled, small, onClick, onDoubleClick }: Props) {
  const cls = ['card', isRed(card) ? 'red' : 'black', selected && 'selected', small && 'small', onClick && 'clickable', disabled && 'disabled']
    .filter(Boolean)
    .join(' ');
  const label = rankLabel(card.rank);
  const sym = SUIT_SYMBOL[card.suit];
  return (
    <button type="button" className={cls} onClick={onClick} onDoubleClick={onDoubleClick} disabled={!onClick} aria-pressed={selected} aria-label={`${label} of ${card.suit}`}>
      <span className="corner tl">
        {label}
        <br />
        {sym}
      </span>
      <span className="pip">{sym}</span>
      <span className="corner br">
        {label}
        <br />
        {sym}
      </span>
    </button>
  );
}

export function CardBacks({ count }: { count: number }) {
  const shown = Math.min(count, 8);
  return (
    <div className="backs" aria-label={`${count} cards`}>
      {Array.from({ length: shown }, (_, i) => (
        <span key={i} className="back" />
      ))}
      <span className="count">{count}</span>
    </div>
  );
}
