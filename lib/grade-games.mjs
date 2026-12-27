// Stage three: turn raw evals into graded moves and a game level summary.
import { readFile, writeFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { winPercent, moveAccuracy, labelFor, phaseOf, scoreToCp, THRESHOLDS } from './grade.mjs';

const key = (fen) => fen.split(' ').slice(0, 4).join(' ');
const clamp = (cp) => Math.max(-1500, Math.min(1500, cp));

export function evalOf(g, fen) {
  const k = key(fen);
  return g.deep?.[k] || g.positions[k] || null;
}

export function gradeGame(game, evals, me) {
  const myColor = game.white.username.toLowerCase() === me.toLowerCase() ? 'w' : 'b';
  const mine = myColor === 'w' ? game.white : game.black;
  const opponent = myColor === 'w' ? game.black : game.white;

  const moves = [];
  for (const ply of evals.plies) {
    const before = evalOf(evals, ply.fenBefore);
    const after = evalOf(evals, ply.fenAfter);
    if (!before || !after) continue;
    const evalBefore = before.cp;
    const evalAfter = -after.cp;
    const cpLoss = Math.max(0, clamp(evalBefore) - clamp(evalAfter));
    const isBest = before.best === ply.uci;
    let legalCount = 0;
    try {
      legalCount = new Chess(ply.fenBefore).moves().length;
    } catch {}
    const winBefore = winPercent(evalBefore);
    const winAfter = winPercent(evalAfter);
    const drop = Math.max(0, winBefore - winAfter);
    const label = labelFor({ drop, isBest, onlyMove: legalCount === 1 });

    const record = {
      ply: ply.ply,
      moveNumber: ply.moveNumber,
      color: ply.color,
      san: ply.san,
      uci: ply.uci,
      fenBefore: ply.fenBefore,
      fenAfter: ply.fenAfter,
      evalBefore,
      evalAfter,
      evalWhite: ply.color === 'w' ? evalAfter : -evalAfter,
      cpLoss,
      drop,
      winBefore,
      winAfter,
      accuracy: moveAccuracy(winBefore, winAfter),
      label,
      phase: phaseOf(ply.fenBefore, ply.ply),
      clock: ply.clock,
      legalCount,
      best: before.best
        ? { uci: before.best, san: uciToSan(ply.fenBefore, before.best), cp: before.cp, pv: before.pv }
        : null,
      deep: Boolean(evals.deep?.[key(ply.fenBefore)]),
      reply: after.best ? { uci: after.best, san: uciToSan(ply.fenAfter, after.best) } : null,
    };
    if (['blunder', 'mistake', 'inaccuracy'].includes(label)) {
      record.lines = (before.lines || []).map((l) => ({
        uci: l.pv[0],
        san: uciToSan(ply.fenBefore, l.pv[0]),
        cp: l.cp,
        pv: l.pv.slice(0, 8),
        pvSan: pvToSan(ply.fenBefore, l.pv.slice(0, 8)),
      }));
    }
    moves.push(record);
  }

  const myMoves = moves.filter((m) => m.color === myColor);
  const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, forced: 0 };
  for (const m of myMoves) counts[m.label] = (counts[m.label] || 0) + 1;
  const accuracy = weightedAccuracy(moves, myColor);

  // the move that decided it: the biggest win probability swing in the game
  let decisive = null;
  for (const m of moves) {
    const swing = m.winBefore - m.winAfter;
    if (!decisive || swing > decisive.swing) decisive = { ...m, swing };
  }

  return {
    id: game.id,
    url: game.url,
    endTime: game.endTime,
    date: new Date(game.endTime * 1000).toISOString().slice(0, 10),
    timeControl: game.timeControl,
    color: myColor,
    result: resultFor(mine.result),
    termination: evals.headers?.Termination || '',
    myRating: mine.rating,
    opponent: { username: opponent.username, rating: opponent.rating },
    opening: { eco: game.eco, name: game.opening, url: game.ecoUrl },
    plyCount: moves.length,
    moveCount: Math.ceil(moves.length / 2),
    accuracy,
    counts,
    chesscomAccuracy: game.accuracies ? game.accuracies[myColor === 'w' ? 'white' : 'black'] : null,
    decisive: decisive && {
      ply: decisive.ply,
      moveNumber: decisive.moveNumber,
      color: decisive.color,
      san: decisive.san,
      label: decisive.label,
      swing: decisive.swing,
      evalBefore: decisive.evalBefore,
      evalAfter: decisive.evalAfter,
    },
    moves,
  };
}

/**
 * Game accuracy: the per move accuracies averaged with the lichess weights, so a
 * quiet move in a settled position counts for less than a move that swings the game.
 */
export function weightedAccuracy(moves, color) {
  if (!moves.length) return 0;
  const whiteWin = moves.map((m) => (m.color === 'w' ? m.winBefore : 100 - m.winBefore));
  const weights = moves.map((_, i) => {
    const window = whiteWin.slice(Math.max(0, i - 2), i + 3);
    const mean = window.reduce((a, b) => a + b, 0) / window.length;
    const sd = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length);
    return Math.max(0.5, Math.min(12, sd));
  });
  let num = 0;
  let den = 0;
  moves.forEach((m, i) => {
    if (m.color !== color) return;
    num += m.accuracy * weights[i];
    den += weights[i];
  });
  return den ? num / den : 0;
}

const DRAW_RESULTS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
export function resultFor(result) {
  if (result === 'win') return 'win';
  if (DRAW_RESULTS.has(result)) return 'draw';
  return 'loss';
}

export function uciToSan(fen, uci) {
  if (!uci) return null;
  try {
    const chess = new Chess(fen);
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

export function pvToSan(fen, pv) {
  const chess = new Chess(fen);
  const out = [];
  for (const uci of pv) {
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!move) break;
      out.push(move.san);
    } catch {
      break;
    }
  }
  return out;
}

/** Build data/analysis.json from data/evals.json */
export async function buildAnalysis({ evalsFile, gamesFile, outFile }) {
  const state = JSON.parse(await readFile(evalsFile, 'utf8'));
  const gamesData = JSON.parse(await readFile(gamesFile, 'utf8'));
  const me = state.username;
  const byId = new Map(gamesData.games.map((g) => [g.id, g]));

  const games = [];
  for (const evals of Object.values(state.games)) {
    if (!evals.done || !evals.plies) continue;
    const game = byId.get(evals.id);
    if (!game) continue;
    games.push(gradeGame(game, evals, me));
  }
  games.sort((a, b) => a.endTime - b.endTime);

  const analysis = {
    username: me,
    engine: state.engine,
    depth: state.depth,
    deepDepth: state.deepDepth,
    multipv: state.multipv,
    generatedAt: new Date().toISOString(),
    timeClass: 'rapid',
    games,
  };
  await writeFile(outFile, JSON.stringify(analysis));
  return analysis;
}
