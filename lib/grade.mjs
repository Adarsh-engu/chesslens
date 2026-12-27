// Turning raw engine output into the numbers the report talks about.
export const MATE = 10000;

/** engine score (side to move) -> centipawns, mate aware */
export function scoreToCp(line) {
  if (!line) return 0;
  if (line.mate !== null && line.mate !== undefined) {
    const sign = Math.sign(line.mate) || 1;
    return sign * (MATE - Math.abs(line.mate) * 10);
  }
  return line.cp ?? 0;
}

/** flip a score into the other side's point of view */
export const flip = (cp) => -cp;

/** lichess style win probability, 0..100 */
export function winPercent(cp) {
  if (Math.abs(cp) >= MATE - 1000) return cp > 0 ? 100 : 0;
  const capped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
}

/** per move accuracy from the win probability the move gave up */
export function moveAccuracy(winBefore, winAfter) {
  const drop = Math.max(0, winBefore - winAfter);
  const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

export const LABELS = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

/**
 * Grades are thresholds on the win probability the move gave up, not on raw
 * centipawns, so a slip in an already decided position is not called a blunder.
 * The cut offs follow the ones lichess uses for its move grades.
 */
export const THRESHOLDS = { best: 2, good: 5, inaccuracy: 10, mistake: 20 };

export function labelFor({ drop, isBest, onlyMove }) {
  if (onlyMove) return 'forced';
  if (isBest || drop <= THRESHOLDS.best) return 'best';
  if (drop <= THRESHOLDS.good) return 'good';
  if (drop <= THRESHOLDS.inaccuracy) return 'inaccuracy';
  if (drop <= THRESHOLDS.mistake) return 'mistake';
  return 'blunder';
}

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** material on the board, in pawns, ignoring pawns and kings */
export function nonPawnMaterial(fen) {
  const board = fen.split(' ')[0];
  let total = 0;
  for (const ch of board) {
    const v = PIECE_VALUE[ch.toLowerCase()];
    if (v && ch.toLowerCase() !== 'p') total += v;
  }
  return total;
}

/** opening / middlegame / endgame, by the rule stated in the readme */
export function phaseOf(fen, ply) {
  if (ply <= 20) return 'opening';
  if (nonPawnMaterial(fen) <= 13) return 'endgame';
  return 'middlegame';
}
