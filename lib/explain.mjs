// Turning the engine's line into a sentence. What the move he played did and what it
// cost, and what the better move would have done. Every word comes from the grade the
// report already made and the principal variation the engine already gave us: no model,
// no network, no extra search, so it works offline with the bundled engine.
import { Chess } from '../vendor/chess.js';
import { MATE, THRESHOLDS } from './grade.mjs';

const PIECE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** mate distance in moves, or null when the score is not a mate */
export function mateIn(cp) {
  return Math.abs(cp) >= MATE - 1000 ? Math.round((MATE - Math.abs(cp)) / 10) : null;
}

/** material on the board from white's side, in pawns */
export function balance(fen) {
  let white = 0;
  for (const ch of fen.split(' ')[0]) {
    const v = VALUE[ch.toLowerCase()];
    if (!v) continue;
    white += ch === ch.toUpperCase() ? v : -v;
  }
  return white;
}

const COUNT = { 1: 'a pawn', 2: 'two pawns', 3: 'a piece', 4: 'four pawns', 5: 'a rook', 6: 'six pawns', 7: 'seven pawns', 8: 'eight pawns', 9: 'a queen' };
const valueWord = (n) => COUNT[n] || `${n} pawns`;

/**
 * Walk a line of uci moves and record, for each one, what it touched. The position
 * before the move is read first, because that is where the piece and its victim live.
 */
export function looksFrom(fen, pv = [], count = 4) {
  let chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const out = [];
  for (const uci of pv.slice(0, count)) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const mover = chess.get(from);
    const target = chess.get(to);
    let move;
    try {
      move = chess.move({ from, to, promotion: uci[4] });
    } catch {
      break;
    }
    if (!move) break;
    const san = move.san;
    const mate = san.includes('#');
    const capture = san.includes('x');
    out.push({
      san,
      uci,
      from,
      to,
      piece: mover && mover.type ? mover.type : null,
      // a capture with nothing on the target square is en passant, and that is a pawn
      taken: target && target.type ? target.type : capture ? 'p' : null,
      capture,
      check: san.includes('+') || mate,
      mate,
      castle: san.startsWith('O-O'),
      promo: san.includes('=') ? san.slice(san.indexOf('=') + 1).toLowerCase() : null,
    });
  }
  return out;
}

/** how the move he played reads: "takes the knight on g4 with check" */
function playedVerb(m) {
  if (!m) return 'moves';
  const tail = m.mate ? ' and mates' : m.check ? ' with check' : '';
  if (m.castle) return m.san.startsWith('O-O-O') ? 'castles long' : 'castles short';
  if (m.promo) return `promotes to a ${PIECE[m.promo] || 'queen'}${tail}`;
  if (m.capture && m.taken) return `takes the ${PIECE[m.taken]} on ${m.to}${tail}`;
  if (m.mate) return 'mates';
  if (m.check) return 'checks the king';
  if (m.piece === 'p') return `pushes the pawn to ${m.to}`;
  if (m.piece === 'k') return `the king goes to ${m.to}`;
  return `puts the ${PIECE[m.piece] || 'piece'} on ${m.to}`;
}

/** how a later move in the line reads: "the queen checks on h2" */
function chainVerb(m) {
  const piece = PIECE[m.piece] || 'piece';
  if (m.castle) return m.san.startsWith('O-O-O') ? 'the king castles long' : 'the king castles short';
  if (m.capture) return `the ${piece} takes on ${m.to}${m.check ? ' with check' : ''}`;
  if (m.check) return `the ${piece} checks on ${m.to}`;
  return `the ${piece} goes to ${m.to}`;
}

/**
 * What the move cost. The engine's reply is the strongest evidence: it says what was
 * taken and whether anything could take back. The tags the report put on a puzzle say
 * the same thing when the reply is not carried along with it.
 */
function costOf({ reply, evalAfter, drop, winBefore, winAfter, tags = [] }, fen, played) {
  const chess = new Chess(fen);
  const colour = chess.turn();
  const before = balance(fen);
  chess.move({ from: played.from, to: played.to, promotion: played.uci[4] });
  const afterHis = chess.fen();

  // a cost that is the opponent's own move reads with "but"; a state reads with "and"
  if (evalAfter !== undefined && evalAfter !== null && evalAfter <= -(MATE - 1000)) return { text: 'he gets mated', kind: 'state' };

  if (reply && reply.uci) {
    const [their] = looksFrom(afterHis, [reply.uci], 1);
    if (their && their.mate) return { text: 'he gets mated', kind: 'reply' };
    if (their && their.capture && their.taken) {
      // count the whole exchange, so a capture that wins a piece and gives a pawn back
      // is not called a loss
      const replyBoard = new Chess(afterHis);
      replyBoard.move({ from: their.from, to: their.to, promotion: their.uci[4] });
      const net = (balance(replyBoard.fen()) - before) * (colour === 'w' ? 1 : -1);
      if (net <= -1) {
        const defended = chess.attackers(their.to, colour).length > 0;
        if (!defended && net === -VALUE[their.taken]) return { text: `${their.san} wins the ${PIECE[their.taken]}`, kind: 'reply' };
        return { text: `he is ${valueWord(-net)} down`, kind: 'state' };
      }
    }
  }

  if (tags.includes('walked into mate')) return { text: 'he gets mated', kind: 'state' };
  if (tags.includes('hanging piece')) {
    const loose = loosee(afterHis, colour);
    if (loose) {
      const where = loose.square === played.to ? `his own ${PIECE[loose.type]}` : `his ${PIECE[loose.type]} on ${loose.square}`;
      return { text: `${where} is lost`, kind: 'state' };
    }
    return { text: 'a piece is lost', kind: 'state' };
  }
  if (tags.includes('dropped a pawn')) return { text: 'it drops a pawn', kind: 'state' };

  if (winBefore >= 60 && winAfter <= 40) return { text: 'the win is gone', kind: 'state' };
  if (winAfter <= 8 && drop >= 20) return { text: 'the game is lost', kind: 'state' };
  if (winAfter <= 20 && drop >= 20) return { text: 'he is losing', kind: 'state' };
  return null;
}

/** his least defended piece that is attacked for free: the same thing the report tags */
function loosee(fen, colour) {
  const chess = new Chess(fen);
  const enemy = colour === 'w' ? 'b' : 'w';
  let worst = null;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq || sq.color !== colour || sq.type === 'k' || VALUE[sq.type] < 3) continue;
      if (!chess.attackers(sq.square, enemy).length) continue;
      if (chess.attackers(sq.square, colour).length) continue;
      if (!worst || VALUE[sq.type] > VALUE[worst.type]) worst = { type: sq.type, square: sq.square };
    }
  }
  return worst;
}

/** the engine's move and the first few plies after it, in words */
function bestText(fen, best) {
  const pv = Array.isArray(best.pv) ? best.pv : [];
  const line = looksFrom(fen, pv[0] === best.uci ? pv : [best.uci, ...pv], 3);
  if (!line.length) return null;
  const first = line[0];
  let text = `${first.san} ${playedVerb(first)}`;
  if (first.mate) return text;
  if (line[1] && line[2] && !line[1].mate) text += `; after ${line[1].san} ${chainVerb(line[2])}`;
  const mate = best.cp > 0 ? mateIn(best.cp) : null;
  if (mate !== null && mate <= 6) text += ` and mate in ${mate}`;
  else if (mate !== null) text += ' and mate follows';
  return text;
}

/** just the engine's move in words, for a puzzle he solved */
export function explainBest(record) {
  const fen = record.fenBefore || record.fen;
  if (!fen || !record.best || !record.best.uci) return null;
  const text = bestText(fen, record.best);
  return text ? `${text}.` : null;
}

/**
 * One record in, one sentence out. Works for a graded move from the analysis and for a
 * puzzle from the report: both carry the position, the move played and the engine's pick.
 */
export function explainMove(record) {
  const fen = record.fenBefore || record.fen;
  const playedUci = record.uci || record.played?.uci;
  if (!fen || !playedUci) return null;
  const [played] = looksFrom(fen, [playedUci], 1);
  if (!played) return null;

  const best = record.best && record.best.uci ? record.best : null;
  // only blame the move when it was actually worse than the engine's pick: the cost of
  // a good move is nothing, and a cost on the engine's own move reads as a contradiction
  const worse = record.label ? ['inaccuracy', 'mistake', 'blunder'].includes(record.label) : (record.drop ?? 0) > THRESHOLDS.good;
  const cost = worse ? costOf(record, fen, played) : null;
  const playedText = `${played.san} ${playedVerb(played)}${cost ? (cost.kind === 'reply' ? `, but ${cost.text}` : ` and ${cost.text}`) : ''}`;

  if (!worse) {
    const line = best && best.uci === playedUci ? bestText(fen, best) : null;
    const tail = record.label === 'forced' ? '; it was the only move' : record.label === 'good' ? '; the engine is happy with it' : '';
    return { played: playedText, better: null, text: `${line || playedText}${line ? '' : tail}.` };
  }

  const better = best ? bestText(fen, best) : null;
  return {
    played: playedText,
    better,
    text: `${playedText}.${better ? ` Instead, ${better}.` : ''}`,
  };
}
