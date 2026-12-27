// Aggregate the graded games into the numbers the report talks about.
import { readFile, writeFile } from 'node:fs/promises';
import { Chess } from '../vendor/chess.js';
import { MATE } from './grade.mjs';

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const pct = (n, d) => (d ? (n / d) * 100 : 0);
const r1 = (x) => Math.round(x * 10) / 10;
const BAD = new Set(['inaccuracy', 'mistake', 'blunder']);

function phaseStats(games, filter = () => true) {
  const moves = [];
  for (const g of games) if (filter(g)) for (const m of g.moves) if (m.color === g.color) moves.push({ m, g });
  const count = (label) => moves.filter(({ m }) => m.label === label).length;
  return {
    moves: moves.length,
    accuracy: r1(mean(moves.map(({ m }) => m.accuracy))),
    best: count('best'),
    good: count('good'),
    inaccuracy: count('inaccuracy'),
    mistake: count('mistake'),
    blunder: count('blunder'),
    blundersPer100: r1(pct(count('blunder'), moves.length) * 1),
    errorsPer100: r1(pct(count('mistake') + count('blunder'), moves.length)),
    worst: moves
      .filter(({ m }) => m.label === 'blunder')
      .sort((a, b) => b.m.drop - a.m.drop)
      .slice(0, 3)
      .map(({ m, g }) => ({ game: g.id, moveNumber: m.moveNumber, san: m.san, drop: r1(m.drop), fen: m.fenBefore })),
  };
}

const PIECE_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function defenders(chess, square, color) {
  return chess.attackers(square, color).length;
}

/** what kind of mistake was it, judged from the position and the engine's reply */
function classifyError(m, game) {
  const tags = [];
  const after = new Chess(m.fenAfter);
  const replySan = m.reply?.san || '';
  const capturedSquare = m.reply?.uci ? m.reply.uci.slice(2, 4) : null;

  if (capturedSquare) {
    const piece = after.get(capturedSquare);
    if (piece && piece.color === m.color && /x/.test(replySan)) {
      const value = PIECE_VALUE[piece.type];
      const defended = defenders(after, capturedSquare, m.color) > 0;
      if (!defended && value >= 3) tags.push('hanging piece');
      else if (!defended && value === 1) tags.push('dropped a pawn');
      else if (defended && value >= 5) tags.push('lost an exchange or piece to a tactic');
    }
  }
  if (m.evalAfter <= -(MATE - 1000)) tags.push('walked into mate');
  if (m.best?.san?.includes('x') && !m.san.includes('x') && m.drop >= 10) tags.push('missed a capture');
  if (m.clock !== null && m.clock !== undefined && m.clock < 60) tags.push('time trouble');
  if (m.moveNumber <= 6 && m.san.startsWith('Q')) tags.push('early queen');
  if (!tags.length) tags.push('positional slip');
  return tags;
}

const family = (name) => name.split(' ').slice(0, 2).join(' ').replace(/[\s,]+$/, '');

function openingTable(games, color) {
  const rows = new Map();
  for (const g of games) {
    if (g.color !== color) continue;
    const key = family(g.opening.name);
    const row = rows.get(key) || {
      opening: key,
      eco: g.opening.eco,
      games: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      accuracy: [],
      opponent: [],
      firstError: [],
      blunders: 0,
    };
    row.games++;
    row[g.result === 'win' ? 'wins' : g.result === 'loss' ? 'losses' : 'draws']++;
    row.accuracy.push(g.accuracy);
    row.opponent.push(g.opponent.rating);
    row.blunders += g.counts.blunder;
    const first = g.moves.find((m) => m.color === g.color && BAD.has(m.label) && m.phase === 'opening');
    if (first) row.firstError.push(first.moveNumber);
    rows.set(key, row);
  }
  return [...rows.values()]
    .map((r) => ({
      opening: r.opening,
      eco: r.eco,
      games: r.games,
      record: `${r.wins}-${r.losses}-${r.draws}`,
      score: r1((r.wins + r.draws / 2) / r.games * 100),
      accuracy: r1(mean(r.accuracy)),
      avgOpponent: Math.round(mean(r.opponent)),
      avgFirstError: r1(mean(r.firstError)),
      blunders: r.blunders,
      smallSample: r.games < 3,
    }))
    .sort((a, b) => b.games - a.games || b.score - a.score);
}

export async function buildReport({ analysisFile = 'data/analysis.json', outJson = 'data/report.json', outMd = 'data/report.md' } = {}) {
  const a = JSON.parse(await readFile(analysisFile, 'utf8'));
  const games = a.games;
  let positionsSearched = 0;
  try {
    const ev = JSON.parse(await readFile('data/evals.json', 'utf8'));
    for (const g of Object.values(ev.games)) positionsSearched += Object.keys(g.positions || {}).length + Object.keys(g.deep || {}).length;
  } catch {}
  const graded = games.filter((g) => g.plyCount >= 20); // games shorter than 10 moves say nothing about skill
  const short = games.filter((g) => g.plyCount < 20);
  const allMoves = graded.flatMap((g) => g.moves.filter((m) => m.color === g.color));

  const counts = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0, forced: 0 };
  for (const g of graded) for (const k in counts) counts[k] += g.counts[k] || 0;

  const errors = [];
  for (const g of graded) {
    for (const m of g.moves) {
      if (m.color !== g.color || !BAD.has(m.label)) continue;
      errors.push({ game: g, move: m, tags: classifyError(m, g) });
    }
  }
  const tagCounts = {};
  for (const e of errors) for (const t of e.tags) tagCounts[t] = (tagCounts[t] || 0) + 1;

  const byColor = {};
  for (const c of ['w', 'b']) {
    const subset = graded.filter((g) => g.color === c);
    const st = phaseStats(graded, (g) => g.color === c);
    byColor[c] = {
      games: subset.length,
      record: `${subset.filter((g) => g.result === 'win').length}-${subset.filter((g) => g.result === 'loss').length}-${subset.filter((g) => g.result === 'draw').length}`,
      score: r1(pct(subset.filter((g) => g.result === 'win').length + subset.filter((g) => g.result === 'draw').length / 2, subset.length)),
      accuracy: st.accuracy,
      blundersPer100: st.blundersPer100,
      blunders: st.blunder,
      mistakes: st.mistake,
    };
  }

  const stronger = graded.filter((g) => g.opponent.rating > g.myRating);
  const weaker = graded.filter((g) => g.opponent.rating <= g.myRating);
  const band = (subset, label) => ({
    label,
    games: subset.length,
    record: `${subset.filter((g) => g.result === 'win').length}-${subset.filter((g) => g.result === 'loss').length}-${subset.filter((g) => g.result === 'draw').length}`,
    accuracy: r1(mean(subset.map((g) => g.accuracy))),
    blundersPer100: phaseStats(subset).blundersPer100,
    avgRatingGap: Math.round(mean(subset.map((g) => g.myRating - g.opponent.rating))),
  });

  // endgames
  const endgames = [];
  for (const g of graded) {
    const firstEnd = g.moves.find((m) => m.phase === 'endgame');
    if (!firstEnd) continue;
    const evalAtStart = firstEnd.color === g.color ? firstEnd.evalBefore : -firstEnd.evalBefore;
    const fromMySide = g.color === 'w' ? evalAtStart : -evalAtStart;
    endgames.push({
      game: g.id,
      date: g.date,
      result: g.result,
      color: g.color,
      opponent: g.opponent,
      entryMove: firstEnd.moveNumber,
      evalAtEntry: Math.round(fromMySide),
      state: fromMySide >= 150 ? 'winning' : fromMySide <= -150 ? 'losing' : 'level',
      blunders: g.moves.filter((m) => m.color === g.color && m.label === 'blunder').length,
      opening: g.opening.name,
    });
  }
  const endgameSummary = {
    gamesReaching: endgames.length,
    winning: endgames.filter((e) => e.state === 'winning').length,
    level: endgames.filter((e) => e.state === 'level').length,
    losing: endgames.filter((e) => e.state === 'losing').length,
    converted: endgames.filter((e) => e.state === 'winning' && e.result === 'win').length,
    thrown: endgames.filter((e) => e.state === 'winning' && e.result !== 'win').length,
    saved: endgames.filter((e) => e.state === 'losing' && e.result !== 'loss').length,
    list: endgames,
  };

  const seen = new Set();
  const worst = [...errors]
    .filter((e) => e.move.label === 'blunder')
    .sort((x, y) => y.move.drop - x.move.drop)
    .filter((e) => (seen.has(e.game.id) ? false : seen.add(e.game.id)))
    .slice(0, 8)
    .map((e) => ({
      game: e.game.id,
      url: e.game.url,
      date: e.game.date,
      color: e.game.color,
      opponent: e.game.opponent,
      moveNumber: e.move.moveNumber,
      san: e.move.san,
      playedUci: e.move.uci,
      best: e.move.best,
      evalBefore: Math.round(e.move.evalBefore),
      evalAfter: Math.round(e.move.evalAfter),
      drop: r1(e.move.drop),
      fen: e.move.fenBefore,
      phase: e.move.phase,
      tags: e.tags,
      lines: e.move.lines || [],
      clock: e.move.clock,
    }));

  const puzzles = errors
    .filter((e) => e.move.label === 'blunder' && e.move.best)
    .sort((x, y) => y.game.endTime - x.game.endTime)
    .map((e) => ({
      id: `${e.game.id}-${e.move.ply}`,
      game: e.game.id,
      url: e.game.url,
      date: e.game.date,
      fen: e.move.fenBefore,
      played: { san: e.move.san, uci: e.move.uci },
      best: e.move.best,
      lines: e.move.lines || [],
      drop: r1(e.move.drop),
      moveNumber: e.move.moveNumber,
      phase: e.move.phase,
      tags: e.tags,
    }));

  const timeUse = {
    avgClockAtBlunder: Math.round(mean(errors.filter((e) => e.move.label === 'blunder' && e.move.clock != null).map((e) => e.move.clock))),
    avgClockAtBest: Math.round(mean(allMoves.filter((m) => m.label === 'best' && m.clock != null).map((m) => m.clock))),
    movesUnder30s: allMoves.filter((m) => m.clock != null && m.clock < 30).length,
    blundersUnder30s: errors.filter((e) => e.move.label === 'blunder' && e.move.clock != null && e.move.clock < 30).length,
  };

  const report = {
    meta: {
      username: a.username,
      engine: a.engine,
      depth: a.depth,
      deepDepth: a.deepDepth,
      generatedAt: new Date().toISOString(),
      gamesAnalysed: games.length,
      gamesGraded: graded.length,
      gamesTooShort: short.length,
      shortGames: short.map((g) => ({ date: g.date, opponent: g.opponent.username, plies: g.plyCount, result: g.result })),
      firstGame: games[0]?.date,
      lastGame: games.at(-1)?.date,
      positionsSearched: null,
      movesGraded: allMoves.length,
      ratingRange: [Math.min(...games.map((g) => g.myRating)), Math.max(...games.map((g) => g.myRating))],
    },
    overall: {
      record: `${games.filter((g) => g.result === 'win').length}-${games.filter((g) => g.result === 'loss').length}-${games.filter((g) => g.result === 'draw').length}`,
      accuracy: r1(mean(graded.map((g) => g.accuracy))),
      accuracyMedian: r1([...graded.map((g) => g.accuracy)].sort((x, y) => x - y)[Math.floor(graded.length / 2)]),
      counts,
      blundersPer100: r1(pct(counts.blunder, allMoves.length) * 1),
      mistakesPer100: r1(pct(counts.mistake, allMoves.length)),
      inaccuraciesPer100: r1(pct(counts.inaccuracy, allMoves.length)),
    },
    byPhase: {
      opening: phaseStats(graded, (g) => true),
      middlegame: phaseStats(graded, (g) => true),
      endgame: phaseStats(graded, (g) => true),
    },
    byColor,
    byOpponent: { stronger: band(stronger, 'opponent rated above him'), weaker: band(weaker, 'opponent rated at or below him') },
    openings: { white: openingTable(graded, 'w'), black: openingTable(graded, 'b') },
    patternExamples: (() => {
      const out = {};
      for (const e of errors) {
        for (const t of e.tags) {
          out[t] = out[t] || [];
          if (out[t].length < 2) out[t].push({ game: e.game.id, date: e.game.date, color: e.game.color, moveNumber: e.move.moveNumber, san: e.move.san, best: e.move.best, fen: e.move.fenBefore, drop: r1(e.move.drop), label: e.move.label });
        }
      }
      return out;
    })(),
    patterns: { counts: tagCounts, errors: errors.length, examples: errors.filter((e) => e.move.label === 'blunder').slice(0, 12).map((e) => ({ game: e.game.id, date: e.game.date, moveNumber: e.move.moveNumber, san: e.move.san, tags: e.tags, fen: e.move.fenBefore, drop: r1(e.move.drop), best: e.move.best })) },
    endgames: endgameSummary,
    timeUse,
    worst,
    puzzles,
  };

  // phase stats, weighted the same way as game accuracy so the numbers compare
  for (const phase of ['opening', 'middlegame', 'endgame']) {
    const moves = graded.flatMap((g) => g.moves.filter((m) => m.color === g.color && m.phase === phase));
    const c = (label) => moves.filter((m) => m.label === label).length;
    let num = 0;
    let den = 0;
    for (const g of graded) {
      const mine = g.moves.map((m, i) => ({ m, i })).filter(({ m }) => m.color === g.color);
      const whiteWin = g.moves.map((m) => (m.color === 'w' ? m.winBefore : 100 - m.winBefore));
      for (const { m, i } of mine) {
        if (m.phase !== phase) continue;
        const window = whiteWin.slice(Math.max(0, i - 2), i + 3);
        const mu = window.reduce((x, y) => x + y, 0) / window.length;
        const sd = Math.sqrt(window.reduce((x, y) => x + (y - mu) ** 2, 0) / window.length);
        const w = Math.max(0.5, Math.min(12, sd));
        num += m.accuracy * w;
        den += w;
      }
    }
    report.byPhase[phase] = {
      moves: moves.length,
      accuracy: den ? r1(num / den) : 0,
      best: c('best'),
      good: c('good'),
      inaccuracy: c('inaccuracy'),
      mistake: c('mistake'),
      blunder: c('blunder'),
      blundersPer100: r1(pct(c('blunder'), moves.length)),
      errorsPer100: r1(pct(c('mistake') + c('blunder'), moves.length)),
    };
  }

  report.meta.positionsSearched = positionsSearched;

  // what he actually opens with, which is more useful than a list of 20 one-off variations
  const firstMoves = {};
  for (const g of graded) {
    const m = g.moves.find((x) => x.color === g.color);
    if (!m) continue;
    const k = `${g.color === 'w' ? 'as white' : 'as black'}: ${m.san}`;
    firstMoves[k] = firstMoves[k] || { firstMove: m.san, color: g.color, games: 0, wins: 0, losses: 0, draws: 0, accuracy: [] };
    const row = firstMoves[k];
    row.games++;
    row[g.result === 'win' ? 'wins' : g.result === 'loss' ? 'losses' : 'draws']++;
    row.accuracy.push(g.accuracy);
  }
  report.firstMoves = Object.values(firstMoves)
    .map((r) => ({
      firstMove: r.firstMove,
      color: r.color,
      games: r.games,
      record: `${r.wins}-${r.losses}-${r.draws}`,
      score: r1(((r.wins + r.draws / 2) / r.games) * 100),
      accuracy: r1(mean(r.accuracy)),
      smallSample: r.games < 3,
    }))
    .sort((a, b) => b.games - a.games);

  await writeFile(outJson, JSON.stringify(report, null, 1));
  await writeFile(outMd, toMarkdown(report));
  return report;
}

function toMarkdown(r) {
  const L = [];
  L.push(`# chess report: ${r.meta.username}`);
  L.push('');
  L.push(`${r.meta.gamesAnalysed} games, ${r.meta.firstGame} to ${r.meta.lastGame}, ${r.meta.movesGraded} of his moves graded with ${r.meta.engine} at depth ${r.meta.depth} (deep check at ${r.meta.deepDepth}).`);
  L.push('');
  L.push(`Record ${r.overall.record}, mean accuracy ${r.overall.accuracy}, ${r.overall.counts.blunder} blunders, ${r.overall.counts.mistake} mistakes, ${r.overall.counts.inaccuracy} inaccuracies.`);
  L.push('');
  L.push('## By phase');
  L.push('| phase | moves | accuracy | blunders | per 100 |');
  L.push('|---|---|---|---|---|');
  for (const p of ['opening', 'middlegame', 'endgame']) {
    const s = r.byPhase[p];
    L.push(`| ${p} | ${s.moves} | ${s.accuracy} | ${s.blunder} | ${s.blundersPer100} |`);
  }
  L.push('');
  L.push('## By colour');
  for (const c of ['w', 'b']) {
    const s = r.byColor[c];
    L.push(`- ${c === 'w' ? 'white' : 'black'}: ${s.games} games, ${s.record}, accuracy ${s.accuracy}, ${s.blunders} blunders`);
  }
  L.push('');
  L.push('## By opponent strength');
  for (const k of ['stronger', 'weaker']) {
    const s = r.byOpponent[k];
    L.push(`- ${s.label}: ${s.games} games, ${s.record}, accuracy ${s.accuracy}, blunders per 100 moves ${s.blundersPer100}`);
  }
  L.push('');
  L.push('## Openings as white');
  L.push('| opening | games | record | score% | accuracy | first error |');
  L.push('|---|---|---|---|---|---|');
  for (const o of r.openings.white) L.push(`| ${o.opening}${o.smallSample ? '*' : ''} | ${o.games} | ${o.record} | ${o.score} | ${o.accuracy} | ${o.avgFirstError || '-'} |`);
  L.push('');
  L.push('## Openings as black');
  L.push('| opening | games | record | score% | accuracy | first error |');
  L.push('|---|---|---|---|---|---|');
  for (const o of r.openings.black) L.push(`| ${o.opening}${o.smallSample ? '*' : ''} | ${o.games} | ${o.record} | ${o.score} | ${o.accuracy} | ${o.avgFirstError || '-'} |`);
  L.push('');
  L.push('`*` fewer than three games.');
  L.push('');
  L.push('## Mistake patterns');
  for (const [tag, n] of Object.entries(r.patterns.counts).sort((a, b) => b[1] - a[1])) L.push(`- ${tag}: ${n}`);
  L.push('');
  L.push('## Endgames');
  L.push(`- reached: ${r.endgames.gamesReaching}, winning at entry: ${r.endgames.winning}, converted: ${r.endgames.converted}, thrown: ${r.endgames.thrown}, saved from losing: ${r.endgames.saved}`);
  L.push('');
  L.push('## Worst moves');
  for (const w of r.worst) L.push(`- ${w.date} move ${w.moveNumber} ${w.san} (${w.tags.join(', ')}), engine wanted ${w.best?.san}, eval ${w.evalBefore} -> ${w.evalAfter}`);
  return L.join('\n') + '\n';
}
