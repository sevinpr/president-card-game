export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal rules-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to play">
        <h2>How to play</h2>
        <p>
          <strong>Goal:</strong> be the first to get rid of all your cards. Your finishing place gives you a title for the next round.
        </p>
        <p>
          <strong>Card order:</strong> 3 (low) · 4 · 5 · 6 · 7 · 8 · 9 · 10 · J · Q · K · A · 2 (high). Suits don't matter.
        </p>
        <h3>A trick</h3>
        <ul>
          <li>The leader plays a single, pair, three or four of a kind.</li>
          <li>Each next player must play the <em>same number</em> of cards of a <em>higher</em> rank, or pass.</li>
          <li>Passing doesn't lock you out — you can play again if the turn comes back.</li>
          <li>When everyone else passes, the last player to play clears the pile and leads anything.</li>
          <li>Round 1 starts with whoever holds the 3♣, and it must be in the first play.</li>
        </ul>
        <h3>Titles &amp; card exchange</h3>
        <ul>
          <li>1st: President · 2nd: Vice-President · middle: Citizens · 2nd-last: Vice-Scum · last: Scum.</li>
          <li>Next round, Scum hands the President their 2 best cards and gets back any 2. Vice-Scum and Vice-President swap 1.</li>
          <li>Scum leads the next round.</li>
          <li>Points per round: last place 0, each place above +1.</li>
        </ul>
        <h3>House rules (toggle on the start screen)</h3>
        <ul>
          <li><strong>2s clear the pile</strong> — the trick ends at once and you lead again.</li>
          <li><strong>Revolution</strong> — four of a kind flips the order until the next one.</li>
          <li><strong>Skip on match</strong> — playing the same rank as the pile skips the next player.</li>
        </ul>
        <p className="tip">Tip: double-click a card to select every card of that rank.</p>
        <button className="btn primary" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}
