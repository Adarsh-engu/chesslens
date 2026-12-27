// Stage one: run the engine over every position and keep the raw numbers.
// Resumable: run it again and it picks up where it stopped.
import { readFile, writeFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { parseGame } from './pgn.mjs';
import { startEngine } from './engine.mjs';
import { scoreToCp, MATE } from './grade.mjs';

/** a finished position has no moves to search, so say what it is instead of asking the engine */
function terminal(fen) {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return { cp: -MATE, mate: -0, best: null, pv: [], depth: 0, terminal: 'checkmate' };
  if (chess.isStalemate()) return { cp: 0, mate: null, best: null, pv: [], depth: 0, terminal: 'stalemate' };
  if (chess.isInsufficientMaterial() || chess.isThreefoldRepetition() || chess.isDraw())
    return { cp: 0, mate: null, best: null, pv: [], depth: 0, terminal: 'draw' };
  return null;
}

const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

export async function loadStore(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Evaluate positions for every game. `deadline` is an absolute timestamp in ms:
 * the pass stops cleanly before it and the next call continues.
 */
export async function evaluateGames({ gamesFile, outFile, me, depth, deepDepth, multipv, deadline, verbose = true }) {
  const store = await loadStore(outFile);
  const gamesData = JSON.parse(await readFile(gamesFile, 'utf8'));
  const engine = await startEngine({ multipv, threads: 1, hash: 256 });

  const state = store || {
    username: me,
    engine: engine.name,
    depth,
    deepDepth,
    multipv,
    generatedAt: new Date().toISOString(),
    games: {},
  };
  state.engine = engine.name;

  const games = gamesData.games.filter((g) => g.timeClass === 'rapid');
  let evaluated = 0;

  for (const game of games) {
    const g = (state.games[game.id] ||= { id: game.id, positions: {}, deep: {}, deepDone: false });
    if (g.done) continue;

    const parsed = parseGame(game.pgn);
    g.plies = parsed.plies.map((p) => ({
      ply: p.ply,
      moveNumber: p.moveNumber,
      color: p.color,
      san: p.san,
      uci: p.uci,
      fenBefore: p.fenBefore,
      fenAfter: p.fenAfter,
      clock: p.clock,
    }));
    g.headers = parsed.headers;

    const fens = [...g.plies.map((p) => p.fenBefore), g.plies.at(-1).fenAfter];
    for (const fen of fens) {
      const k = key(fen);
      if (g.positions[k]) continue;
      if (Date.now() > deadline) {
        await writeFile(outFile, JSON.stringify(state));
        await engine.quit();
        return { state, finished: false, evaluated };
      }
      const done = terminal(fen);
      if (done) {
        g.positions[k] = done;
        evaluated++;
        continue;
      }
      const res = await engine.analyse(fen, depth);
      const top = res.lines[0];
      g.positions[k] = {
        cp: scoreToCp(top),
        mate: top.mate ?? null,
        best: res.best,
        pv: top.pv.slice(0, 10),
        depth: top.depth,
      };
      evaluated++;
    }
    g.done = true;
    await writeFile(outFile, JSON.stringify(state));
    if (verbose) {
      const total = Object.keys(g.positions).length;
      console.log(`${game.endTime} ${game.timeClass} ${game.white.username}-${game.black.username}: ${total} positions (${evaluated} new this run)`);
    }
  }

  await engine.quit();
  return { state, finished: true, evaluated };
}

/** Stage two: a deeper look at the positions that decide the grading. */
export async function deepen({ outFile, depth, deepDepth, multipv, deadline, minLoss = 40, verbose = true }) {
  const state = JSON.parse(await readFile(outFile, 'utf8'));
  const engine = await startEngine({ multipv, threads: 1, hash: 256 });
  let done = 0;

  for (const g of Object.values(state.games)) {
    if (g.deepDone) continue;
    const keys = [];
    for (const ply of g.plies) {
      const before = g.positions[key(ply.fenBefore)];
      const after = g.positions[key(ply.fenAfter)];
      if (!before || !after) continue;
      const evalBefore = before.cp;
      const evalAfter = -after.cp;
      const loss = Math.abs(Math.max(-1500, Math.min(1500, evalBefore)) - Math.max(-1500, Math.min(1500, evalAfter)));
      if (loss >= minLoss || Math.abs(evalBefore) > 800 || Math.abs(evalAfter) > 800) {
        keys.push(key(ply.fenBefore), key(ply.fenAfter));
      }
    }
    for (const k of [...new Set(keys)]) {
      if (g.deep[k]) continue;
      if (Date.now() > deadline) {
        await writeFile(outFile, JSON.stringify(state));
        await engine.quit();
        return { finished: false, done };
      }
      const fen = Object.entries(g.positions).find(([kk]) => kk === k);
      // rebuild the full fen from a stored one by looking through plies
      const full = fullFen(g, k);
      if (!full) continue;
      const fin = terminal(full);
      if (fin) {
        g.deep[k] = { ...fin, lines: [] };
        done++;
        continue;
      }
      const res = await engine.analyse(full, deepDepth);
      const top = res.lines[0];
      g.deep[k] = {
        cp: scoreToCp(top),
        mate: top.mate ?? null,
        best: res.best,
        pv: top.pv.slice(0, 12),
        lines: res.lines.map((l) => ({ cp: scoreToCp(l), mate: l.mate, pv: l.pv.slice(0, 12) })),
        depth: top.depth,
      };
      done++;
    }
    g.deepDone = true;
    await writeFile(outFile, JSON.stringify(state));
    if (verbose) console.log(`deep ${g.id.slice(0, 8)}: ${Object.keys(g.deep).length} positions`);
  }
  await engine.quit();
  return { finished: true, done };
}

function fullFen(g, k) {
  for (const ply of g.plies) {
    if (key(ply.fenBefore) === k) return ply.fenBefore;
    if (key(ply.fenAfter) === k) return ply.fenAfter;
  }
  return null;
}
