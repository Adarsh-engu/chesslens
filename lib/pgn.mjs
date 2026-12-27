// Turn a chess.com PGN into a list of positions and moves.
import { Chess } from '../vendor/chess.js';

export function splitGames(text) {
  const chunks = text.split(/\n\s*\n(?=\[Event )/);
  return chunks.map((c) => c.trim()).filter((c) => c.includes('[Event'));
}

export function parseHeaders(pgn) {
  const headers = {};
  const re = /^\[(\w+)\s+"([^"]*)"\]\s*$/gm;
  let m;
  while ((m = re.exec(pgn))) headers[m[1]] = m[2];
  return headers;
}

// Scan movetext into san tokens plus the clock attached to each.
function scanMovetext(text) {
  const tokens = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{') {
      const end = text.indexOf('}', i);
      const body = text.slice(i + 1, end === -1 ? text.length : end);
      tokens.push({ comment: body });
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === '(') {
      let depth = 1;
      let j = i + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '(') depth++;
        else if (text[j] === ')') depth--;
        j++;
      }
      i = j;
      continue;
    }
    if (ch === ';') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    let j = i;
    while (j < text.length && !/[\s{(;]/.test(text[j])) j++;
    tokens.push({ san: text.slice(i, j) });
    i = j;
  }
  return tokens;
}

function clockSeconds(comment) {
  const m = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(comment || '');
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/**
 * Replay one game. Returns headers plus one entry per ply:
 * { ply, moveNumber, color, san, uci, fenBefore, fenAfter, clock, piece, captured, isCheck }
 */
export function parseGame(pgn) {
  const headers = parseHeaders(pgn);
  const body = pgn.replace(/^\[[^\]]*\]\s*$/gm, '');
  const tokens = scanMovetext(body);

  const startFen = headers.SetUp === '1' && headers.FEN ? headers.FEN : undefined;
  const chess = startFen ? new Chess(startFen) : new Chess();
  const plies = [];

  for (const token of tokens) {
    if (token.comment !== undefined) {
      // a clock comment belongs to the move it follows
      if (plies.length) plies[plies.length - 1].clock = clockSeconds(token.comment);
      continue;
    }
    const san = token.san;
    if (!san) continue;
    if (/^\d+\.+$/.test(san)) continue;
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(san)) break;
    if (/^\$\d+$/.test(san)) continue;

    const before = chess.fen();
    let move;
    try {
      move = chess.move(san, { strict: false });
    } catch {
      move = null;
    }
    if (!move) {
      // some chess.com pgns carry unicode or trailing annotations
      const cleaned = san.replace(/[!?]+$/, '');
      move = chess.move(cleaned, { strict: false });
    }
    if (!move) throw new Error(`could not play ${san} in ${headers.Link || headers.Date}`);

    const parts = before.split(' ');
    plies.push({
      ply: plies.length + 1,
      moveNumber: Number(parts[5]),
      color: move.color,
      san: move.san,
      uci: move.from + move.to + (move.promotion || ''),
      fenBefore: before,
      fenAfter: chess.fen(),
      piece: move.piece,
      captured: move.captured || null,
      isCheck: /[+#]/.test(move.san),
      clock: null,
    });
  }

  return { headers, plies, startFen };
}
