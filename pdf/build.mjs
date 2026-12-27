// Builds the case study PDF from the analysis: HTML first, then chrome prints it.
import { readFile, writeFile } from 'node:fs/promises';
import { boardSvg } from '../lib/board.mjs';

const a = JSON.parse(await readFile('data/analysis.json', 'utf8'));
const r = JSON.parse(await readFile('data/report.json', 'utf8'));
const games = a.games;
const graded = games.filter((g) => g.plyCount >= 20);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
const one = (x) => (Math.round(x * 10) / 10).toString();
const signed = (cp) => (cp > 0 ? '+' : '') + (cp / 100).toFixed(2);
const evalText = (cp) => (Math.abs(cp) > 9000 ? (cp > 0 ? 'mate for him' : 'mate against') : signed(cp));
const board = (fen, opts = {}) => boardSvg(fen, { size: opts.size || 260, ...opts });

function bar(value, max, color = '#b07d3a') {
  const w = Math.max(1.5, (value / max) * 100);
  return `<span class="bar"><span style="width:${w}%;background:${color}"></span></span>`;
}

function chartPhase() {
  const rows = ['opening', 'middlegame', 'endgame'].map((p) => ({ p, ...r.byPhase[p] }));
  const max = Math.max(...rows.map((x) => x.blundersPer100));
  return `<div class="chart">${rows
    .map(
      (x) => `<div class="chart-row"><span class="chart-label">${x.p}</span>${bar(x.blundersPer100, max)}<span class="chart-value">${one(x.blundersPer100)} blunders / 100 moves</span><span class="chart-note">${x.moves} moves, accuracy ${one(x.accuracy)}</span></div>`
    )
    .join('')}</div>`;
}

const css = `
@page { size: A4; margin: 16mm 14mm 18mm; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #221d19;
  font: 10.5pt/1.5 "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; }
h1, h2, h3, h4 { font-family: ui-sans-serif, system-ui, "Segoe UI", sans-serif; margin: 0; letter-spacing: -0.015em; }
h1 { font-size: 30pt; line-height: 1.1; }
h2 { font-size: 17pt; margin: 0 0 10px; padding-bottom: 6px; border-bottom: 1.5px solid #221d19; }
h3 { font-size: 12pt; margin: 16px 0 6px; }
h4 { font-size: 10pt; margin: 12px 0 4px; color: #6b5b4a; text-transform: uppercase; letter-spacing: 0.08em; }
p { margin: 0 0 9px; }
.small { font-size: 9pt; color: #6b5b4a; }
.mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 9pt; }
section { margin: 0 0 20px; }
h2 { break-after: avoid; }
tr, .board-wrap, .cards, .chart-row { break-inside: avoid; }
.boards { break-inside: auto; }
.page-break { page-break-before: always; }
.cover { padding: 34mm 0 0; }
.cover .kicker { font-family: ui-sans-serif, system-ui, sans-serif; font-size: 9pt; letter-spacing: 0.16em; text-transform: uppercase; color: #b07d3a; }
.cover h1 { margin: 10px 0 6px; }
.cover .sub { font-size: 13pt; color: #4b3f34; max-width: 130mm; }
.cover .facts { margin-top: 16mm; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.fact { border-top: 2px solid #221d19; padding-top: 6px; }
.fact b { display: block; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 20pt; line-height: 1.1; }
.fact span { font-size: 8.5pt; color: #6b5b4a; }
.cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 10px 0 14px; }
.card { background: #fff; border: 1px solid #e2d9cb; border-radius: 8px; padding: 10px 12px; }
.card b { display: block; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 17pt; }
.card span { font-size: 8.5pt; color: #6b5b4a; }
table { width: 100%; border-collapse: collapse; font-size: 8.6pt; font-family: ui-sans-serif, system-ui, sans-serif; }
th { text-align: left; font-weight: 600; color: #6b5b4a; border-bottom: 1px solid #cbbfae; padding: 4px 4px; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.04em; }
td { padding: 3.5px 4px; border-bottom: 1px solid #ece4d8; vertical-align: top; }
td:first-child, td:nth-child(2) { white-space: nowrap; }
.game-table td:nth-child(5) { white-space: normal; }
tr.win td:first-child { box-shadow: inset 3px 0 #4c8a5a; }
tr.loss td:first-child { box-shadow: inset 3px 0 #b4523f; }
tr.draw td:first-child { box-shadow: inset 3px 0 #8d8377; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.chart { margin: 8px 0 12px; }
.chart-row { display: grid; grid-template-columns: 24mm 1fr 26mm 44mm; align-items: center; gap: 8px; margin-bottom: 5px; font-size: 9pt; }
.chart-label { font-family: ui-sans-serif, system-ui, sans-serif; text-transform: capitalize; }
.chart-value { font-family: ui-sans-serif, system-ui, sans-serif; }
.chart-note { color: #6b5b4a; font-size: 8.5pt; }
.bar { display: block; height: 9px; background: #e8ded0; border-radius: 5px; overflow: hidden; }
.bar > span { display: block; height: 100%; }
.boards { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.board-wrap { background: #fff; border: 1px solid #e2d9cb; border-radius: 8px; padding: 8px; }
.board-wrap svg { display: block; width: 100%; height: auto; border-radius: 4px; }
.board-wrap .cap { font-size: 8.4pt; color: #4b3f34; margin-top: 6px; font-family: ui-sans-serif, system-ui, sans-serif; }
.quote { border-left: 3px solid #b07d3a; padding: 2px 0 2px 10px; margin: 10px 0; color: #3a3028; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.tag { display: inline-block; font-family: ui-sans-serif, system-ui, sans-serif; font-size: 7.6pt; padding: 1px 5px; border-radius: 3px; background: #efe6d8; color: #5a4a38; margin-right: 3px; }
.tag.bad { background: #f3ded8; color: #8c3d2c; }
ol, ul { margin: 0 0 9px 16px; padding: 0; }
li { margin-bottom: 5px; }
.kv { display: grid; grid-template-columns: 40mm 1fr; gap: 4px 8px; font-size: 9.5pt; }
.kv b { font-family: ui-sans-serif, system-ui, sans-serif; font-weight: 600; color: #4b3f34; }
`;

// ---------- derived numbers ----------
const his = (g) => g.moves.filter((m) => m.color === g.color);
const maxEval = (g) => Math.max(...his(g).map((m) => (g.color === 'w' ? m.evalWhite : -m.evalWhite)));
const blunderBuckets = {};
for (const g of graded) for (const m of his(g)) if (m.label === 'blunder') {
  const k = Math.floor((m.moveNumber - 1) / 10) * 10 + 1;
  blunderBuckets[k] = (blunderBuckets[k] || 0) + 1;
}
const winningPositions = graded.filter((g) => maxEval(g) >= 300);
const winningNotWon = winningPositions.filter((g) => g.result !== 'win');
const lostPositions = graded.filter((g) => maxEval(g) <= -300);

const outcomeWord = (g) => (g.result === 'win' ? 'won' : g.result === 'draw' ? 'drew' : 'lost');
const decisiveText = (g) => {
  const d = g.decisive;
  if (!d) return 'n/a';
  const who = d.color === g.color ? 'his' : "opponent's";
  return `${who} ${d.moveNumber}${d.color === 'w' ? '.' : '...'}${d.san}`;
};

// ---------- cover ----------
const cover = `
<section class="cover">
  <div class="kicker">chess case study</div>
  <h1>${esc(a.username)}, thirty-three rapid games</h1>
  <p class="sub">Every rapid game on the account, every position searched with ${esc(a.engine)}. What the numbers say about where the rating is going and what is costing it.</p>
  <div class="facts">
    <div class="fact"><b>${games.length}</b><span>rapid games, ${r.meta.firstGame.slice(0, 4)} to ${r.meta.lastGame.slice(0, 4)}</span></div>
    <div class="fact"><b>${r.overall.record}</b><span>wins, losses, draws</span></div>
    <div class="fact"><b>${one(r.overall.accuracy)}</b><span>mean accuracy</span></div>
    <div class="fact"><b>${one(r.overall.blundersPer100)}</b><span>blunders per 100 moves</span></div>
  </div>
  <p class="small" style="margin-top:14mm">Prepared ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. Analysis: ${esc(a.engine)}, depth ${a.depth} on every position, depth ${a.deepDepth} on the ${r.meta.positionsSearched} positions that decide a grade.</p>
</section>`;

// ---------- method ----------
const method = `
<section>
  <h2>How this was measured</h2>
  <p>Every rapid game on the account was pulled from the chess.com public API and replayed move by move. Each position was searched with ${esc(a.engine)} at depth ${a.depth}, and the positions around a move that changed the assessment were searched again at depth ${a.deepDepth}. That is ${r.meta.positionsSearched} positions in total, ${r.meta.movesGraded} of them his moves.</p>
  <div class="kv">
    <b>Engine</b><span>${esc(a.engine)}, ${a.multipv} candidate moves per position, single thread</span>
    <b>Grading rule</b><span>a move is graded on the win probability it gives up, not on raw centipawns, so a slip in a decided position is not called a blunder. Best 0-2%, good to 5%, inaccuracy to 10%, mistake to 20%, blunder above 20%</span>
    <b>Accuracy</b><span>the lichess formula on win probability, averaged with lichess's weights so the moves that swung the game count for more</span>
    <b>Phases</b><span>opening is the first 10 moves, endgame starts when the pieces left on the board are worth 13 points or less, middlegame is the rest</span>
    <b>Games left out</b><span>${r.meta.gamesTooShort} games shorter than 10 moves (${r.meta.shortGames.map((g) => `${g.opponent}, ${g.plies} plies`).join('; ')}). They are in the game list but not in the averages.</span>
  </div>
  <h3>What is measured and what is estimated</h3>
  <p>Accuracy, blunder counts, phase splits, opening results and endgame outcomes are counted directly from the graded moves. Three things are softer and are flagged where they appear: opening lines with one or two games (almost all of them), the endgame section, which rests on ${r.endgames.gamesReaching} games, and the pattern labels, which are rules applied to the position and the engine's reply rather than a human reading of each game.</p>
  <p class="small">Sanity check: chess.com had graded six of these games itself. On those, this analysis lands within about four accuracy points of chess.com's own number each time, which is the agreement expected from a different engine, depth and weighting.</p>
</section>`;

// ---------- summary ----------
const summary = `
<section>
  <h2>The short version</h2>
  <div class="cards">
    <div class="card"><b>${r.byColor.w.score}%</b><span>score as white, ${r.byColor.w.games} games (${r.byColor.w.record})</span></div>
    <div class="card"><b>${r.byColor.b.score}%</b><span>score as black, ${r.byColor.b.games} games (${r.byColor.b.record})</span></div>
    <div class="card"><b>${one(r.byPhase.middlegame.blundersPer100)}</b><span>blunders per 100 middlegame moves, against ${one(r.byPhase.opening.blundersPer100)} in the opening</span></div>
  </div>
  <p><b>White is a different player from black.</b> ${r.byColor.w.games} games as white, ${r.byColor.w.record}, accuracy ${one(r.byColor.w.accuracy)}. ${r.byColor.b.games} games as black, ${r.byColor.b.record}, accuracy ${one(r.byColor.b.accuracy)}, and ${one(r.byColor.b.blundersPer100)} blunders per 100 moves against ${one(r.byColor.w.blundersPer100)}. The gap is not small and it is not noise: it is the single largest split in the data.</p>
  <p><b>The middlegame is where the rating goes.</b> ${r.byPhase.middlegame.blunder} of his ${r.overall.counts.blunder} blunders are middlegame moves, on ${r.byPhase.middlegame.moves} middlegame moves played. In the opening he is solid (${one(r.byPhase.opening.blundersPer100)} per 100); once the position leaves the first ten moves the error rate doubles.</p>
  <p><b>Against stronger players the wheels come off.</b> ${r.byOpponent.stronger.games} games against players rated above him: ${r.byOpponent.stronger.record}, accuracy ${one(r.byOpponent.stronger.accuracy)}, ${one(r.byOpponent.stronger.blundersPer100)} blunders per 100. Everyone else: ${r.byOpponent.weaker.record}, accuracy ${one(r.byOpponent.weaker.accuracy)}, ${one(r.byOpponent.weaker.blundersPer100)} per 100.</p>
  <p><b>He gets winning positions and keeps most of them.</b> He reached +3.00 or better in ${winningPositions.length} of ${graded.length} graded games and won ${winningPositions.length - winningNotWon.length} of them. The two he let go are in the endgame section.</p>
  <div class="quote">The pattern that explains most of this: he is a good attacker with a clear plan in the opening, and he stops checking his own king the moment he is winning.</div>
</section>`;

// ---------- per game table ----------
const rows = graded
  .slice()
  .sort((x, y) => y.endTime - x.endTime)
  .map(
    (g) => `<tr class="${g.result}">
    <td>${g.date}</td>
    <td>${g.color === 'w' ? 'white' : 'black'}</td>
    <td class="num">${g.opponent.rating}</td>
    <td>${outcomeWord(g)}</td>
    <td>${esc(g.opening.name.replace(/ \d.*$/, '').split(' ').slice(0, 3).join(' '))}</td>
    <td class="num">${one(g.accuracy)}</td>
    <td class="num">${g.counts.blunder}</td>
    <td class="num">${g.counts.mistake}</td>
    <td>${esc(decisiveText(g))}</td>
  </tr>`
  )
  .join('');

const gameTable = `
<section>
  <h2>Every game</h2>
  <p class="small">Newest first. Accuracy is his, not the opponent's. "Turned" is the single move with the biggest win probability swing in the game, by either side.</p>
  <table class="game-table">
    <thead><tr><th>date</th><th>colour</th><th class="num">opp</th><th>result</th><th>opening</th><th class="num">acc</th><th class="num">bl</th><th class="num">mi</th><th>turned</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p class="small" style="margin-top:8px">bl = blunders, mi = mistakes. Games marked with a coloured edge on the left were wins, losses and draws respectively.</p>
</section>`;

// ---------- phases, colour, opponents ----------
const phases = `
<section>
  <h2>Where the moves go wrong</h2>
  ${chartPhase()}
  <table>
    <thead><tr><th>phase</th><th class="num">his moves</th><th class="num">accuracy</th><th class="num">best</th><th class="num">inaccuracy</th><th class="num">mistake</th><th class="num">blunder</th><th class="num">errors / 100</th></tr></thead>
    <tbody>
      ${['opening', 'middlegame', 'endgame']
        .map((p) => {
          const s = r.byPhase[p];
          return `<tr><td style="text-transform:capitalize">${p}</td><td class="num">${s.moves}</td><td class="num">${one(s.accuracy)}</td><td class="num">${s.best}</td><td class="num">${s.inaccuracy}</td><td class="num">${s.mistake}</td><td class="num">${s.blunder}</td><td class="num">${one(s.errorsPer100)}</td></tr>`;
        })
        .join('')}
    </tbody>
  </table>
  <p style="margin-top:10px">The opening numbers deserve a caveat: he is not being compared against a book, only against the engine, so "accuracy 77.5 in the opening" mostly means he plays reasonable moves rather than that he knows theory. The middlegame is where the gap is real and where the blunders pile up.</p>
  <h3>By move number</h3>
  <p>Blunders by the move they were played on:</p>
  <table><thead><tr><th>moves</th>${Object.keys(blunderBuckets).sort((x, y) => x - y).map((k) => `<th class="num">${k}-${Number(k) + 9}</th>`).join('')}</tr></thead>
  <tbody><tr><td>blunders</td>${Object.keys(blunderBuckets).sort((x, y) => x - y).map((k) => `<td class="num">${blunderBuckets[k]}</td>`).join('')}</tr></tbody></table>
  <h3>Colour and opposition</h3>
  <table>
    <thead><tr><th>split</th><th class="num">games</th><th>record</th><th class="num">score %</th><th class="num">accuracy</th><th class="num">blunders / 100</th></tr></thead>
    <tbody>
      <tr><td>as white</td><td class="num">${r.byColor.w.games}</td><td>${r.byColor.w.record}</td><td class="num">${r.byColor.w.score}</td><td class="num">${one(r.byColor.w.accuracy)}</td><td class="num">${one(r.byColor.w.blundersPer100)}</td></tr>
      <tr><td>as black</td><td class="num">${r.byColor.b.games}</td><td>${r.byColor.b.record}</td><td class="num">${r.byColor.b.score}</td><td class="num">${one(r.byColor.b.accuracy)}</td><td class="num">${one(r.byColor.b.blundersPer100)}</td></tr>
      <tr><td>opponent rated above him</td><td class="num">${r.byOpponent.stronger.games}</td><td>${r.byOpponent.stronger.record}</td><td class="num">${pct(1, 1) && ''}</td><td class="num">${one(r.byOpponent.stronger.accuracy)}</td><td class="num">${one(r.byOpponent.stronger.blundersPer100)}</td></tr>
      <tr><td>opponent rated at or below</td><td class="num">${r.byOpponent.weaker.games}</td><td>${r.byOpponent.weaker.record}</td><td class="num"></td><td class="num">${one(r.byOpponent.weaker.accuracy)}</td><td class="num">${one(r.byOpponent.weaker.blundersPer100)}</td></tr>
    </tbody>
  </table>
</section>`;

// ---------- openings ----------
const openTable = (rows, title) => `
  <h3>${title}</h3>
  <table>
    <thead><tr><th>opening</th><th class="num">games</th><th>record</th><th class="num">score %</th><th class="num">accuracy</th><th class="num">avg opp</th><th class="num">first error, move</th></tr></thead>
    <tbody>${rows
      .map(
        (o) => `<tr><td>${esc(o.opening)}${o.smallSample ? '<span class="small"> (small sample)</span>' : ''}</td><td class="num">${o.games}</td><td>${o.record}</td><td class="num">${o.score}</td><td class="num">${one(o.accuracy)}</td><td class="num">${o.avgOpponent}</td><td class="num">${o.avgFirstError ? one(o.avgFirstError) : '-'}</td></tr>`
      )
      .join('')}</tbody>
  </table>`;

const openingSection = `
<section>
  <h2>Openings</h2>
  <p>First move, which is the only cut with enough games behind it to mean anything:</p>
  <table>
    <thead><tr><th>first move</th><th class="num">games</th><th>record</th><th class="num">score %</th><th class="num">accuracy</th></tr></thead>
    <tbody>${r.firstMoves
      .map(
        (m) => `<tr><td>${m.color === 'w' ? 'as white: ' : 'as black: '}<span class="mono">${esc(m.firstMove)}</span>${m.smallSample ? '<span class="small"> (small sample)</span>' : ''}</td><td class="num">${m.games}</td><td>${m.record}</td><td class="num">${m.score}</td><td class="num">${one(m.accuracy)}</td></tr>`
      )
      .join('')}</tbody>
  </table>
  <p style="margin-top:10px">As white the plan is simple and it works: 1.e4 in ${r.firstMoves.find((m) => m.color === 'w' && m.firstMove === 'e4')?.games ?? 0} of his games as white. As black there is no settled answer: three different replies to 1.e4 across ${(r.firstMoves.find((m) => m.color === "b" && m.firstMove === "c5")?.games ?? 0) + (r.firstMoves.find((m) => m.color === "b" && m.firstMove === "e5")?.games ?? 0)} games, and the one he plays most scores worst.</p>
  ${openTable(r.openings.white, 'As white, by opening family')}
  ${openTable(r.openings.black, 'As black, by opening family')}
  <p class="small">The "first error, move" column is the average move number of his first inaccuracy or worse while still in the opening. It says when he starts drifting, not that he is lost: several of those games were won anyway.</p>
</section>`;

// ---------- patterns ----------
const pick = (tag) => (r.patternExamples[tag] || []).slice(0, 1);
const diagram = (e, caption) => `
  <div class="board-wrap">${board(e.fen, { size: 300, highlight: [] })}<div class="cap">${caption}</div></div>`;

const tagged = ['hanging piece', 'missed a capture', 'dropped a pawn', 'walked into mate'];
const patternBoards = tagged
  .map((tag) => {
    const e = pick(tag)[0];
    if (!e) return '';
    return diagram(
      e,
      `<b>${tag}</b> (${r.patterns.counts[tag]} in the set). ${e.date}, move ${e.moveNumber}${e.color === 'w' ? '.' : '...'}${esc(e.san)}, engine wanted ${esc(e.best?.san || '')}.`
    );
  })
  .join('');

const patterns = `
<section>
  <h2>The mistakes, named</h2>
  <p>Every inaccuracy, mistake and blunder was tagged from the position he left behind and the engine's reply: what the opponent's best move does to it. ${r.patterns.errors} errors in total.</p>
  <table>
    <thead><tr><th>pattern</th><th class="num">count</th><th>what it means</th></tr></thead>
    <tbody>
      ${Object.entries(r.patterns.counts)
        .sort((x, y) => y[1] - x[1])
        .map(
          ([tag, n]) => `<tr><td>${tag}</td><td class="num">${n}</td><td class="small">${{
            'hanging piece': 'he moved and left a piece worth three points or more attacked and undefended; the engine takes it',
            'dropped a pawn': 'same, for a pawn',
            'missed a capture': 'the engine wanted a capture and he played something else, and it cost at least 10% win probability',
            'lost an exchange or piece to a tactic': 'the piece he left was defended, but the trade still loses material',
            'walked into mate': 'after his move the opponent has a forced mate',
            'time trouble': 'the move was played with under a minute on the clock',
            'early queen': 'queen out before move six',
            'positional slip': 'no material lost to the immediate reply; the position just got worse',
          }[tag] || ''}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="boards" style="margin-top:12px">${patternBoards}${pick('lost an exchange or piece to a tactic').map((e) => diagram(e, `<b>lost material to a tactic</b> (${r.patterns.counts['lost an exchange or piece to a tactic']} in the set). ${e.date}, move ${e.moveNumber}${e.color === 'w' ? '.' : '...'}${esc(e.san)}, engine wanted ${esc(e.best?.san || '')}.`)).join('')}</div>
  <p style="margin-top:10px">The honest reading: ${r.patterns.counts['hanging piece'] + r.patterns.counts['dropped a pawn'] + r.patterns.counts['missed a capture'] + (r.patterns.counts['lost an exchange or piece to a tactic'] || 0)} of ${r.patterns.errors} errors are material: something was free and he did not take it, or something of his was free and he did not see it. The rest are slower positional drift, which matters less at this rating than the free material.</p>
</section>`;

// ---------- endgames ----------
const endgameRows = r.endgames.list
  .sort((x, y) => y.entryMove - x.entryMove)
  .map(
    (e) => `<tr><td>${e.date}</td><td>${e.color === 'w' ? 'white' : 'black'}</td><td>${e.opponent.rating}</td><td>${e.result}</td><td class="num">${e.entryMove}</td><td class="num">${evalText(e.evalAtEntry)}</td><td>${e.state}</td><td>${esc(e.opening.replace(/ \d.*$/, ''))}</td></tr>`
  )
  .join('');

const endgames = `
<section>
  <h2>Endgames</h2>
  <p>Only ${r.endgames.gamesReaching} of ${graded.length} graded games reach an endgame by the definition used here (pieces worth 13 points or fewer). He enters ${r.endgames.winning} of them winning, converts ${r.endgames.converted}, and throws ${r.endgames.thrown}. He also saved ${r.endgames.saved} from a losing endgame. That is ${r.byPhase.endgame.moves} endgame moves in total, so this is a sketch, not a verdict: he is accurate in what little endgame he plays, and the sample is too small to say more.</p>
  <table class="game-table">
    <thead><tr><th>date</th><th>colour</th><th class="num">opp</th><th>result</th><th class="num">entry</th><th class="num">eval at entry</th><th>state</th><th>opening</th></tr></thead>
    <tbody>${endgameRows}</tbody>
  </table>
</section>`;

// ---------- worst moves ----------
const worstBoards = r.worst
  .slice(0, 5)
  .map((w, i) => {
    const line = w.lines?.[0]?.pvSan?.slice(0, 6).join(' ') || '';
    const tags = w.tags.map((t) => `<span class="tag bad">${t}</span>`).join('');
    return `<div style="margin-bottom:12px;display:grid;grid-template-columns:62mm 1fr;gap:12px;align-items:start">
      <div class="board-wrap">${board(w.fen, { size: 260, arrow: w.best?.uci ? [w.best.uci.slice(0, 2), w.best.uci.slice(2, 4)] : null })}</div>
      <div>
        <h4>${i + 1}. ${w.date}, ${w.color === 'w' ? 'white' : 'black'} against ${w.opponent.username} (${w.opponent.rating})</h4>
        <p><b>He played ${w.moveNumber}${w.color === 'w' ? '.' : '...'}${esc(w.san)}</b>, engine wanted <b>${esc(w.best?.san || '')}</b>. Evaluation went from ${evalText(w.evalBefore)} to ${evalText(w.evalAfter)}, a loss of ${one(w.drop)} percentage points of winning chances. ${tags}</p>
        ${line ? `<p class="small">Engine line: ${esc(line)}. Arrow shows the move he should have played.</p>` : ''}
      </div>
    </div>`;
  })
  .join('');

const worstSection = `
<section>
  <h2>The five worst moves</h2>
  <p class="small">Ranked by the win probability they gave up, not by centipawns, so these are the moves that actually cost games rather than the ones that looked ugliest in a lost position.</p>
  ${worstBoards}
</section>`;

// ---------- training plan ----------
const plan = `
<section>
  <h2>What to work on, in order</h2>
  <p>Ordered by how much rating each item is likely to return, judged from where the errors actually are.</p>
  <h3>1. Settle on one answer to 1.e4 as black</h3>
  <p>${r.byColor.b.games} games as black, ${r.byColor.b.record}, ${one(r.byColor.b.blundersPer100)} blunders per 100 moves against ${one(r.byColor.w.blundersPer100)} as white. His first moves as black split across three replies (1...d5 is his answer to 1.d4, the other two to 1.e4): ${r.firstMoves
    .filter((m) => m.color === 'b')
    .map((m) => `1...${m.firstMove} in ${m.games} games for ${m.record} (${m.score}%)`)
    .join(', ')}. Three different systems, none of them learned past move eight. Pick one reply to 1.e4, learn the first eight moves properly, and play only that for the next fifty games. The point is not the opening, it is not being surprised.</p>
  <h3>2. The five second check before every move</h3>
  <p>${r.patterns.counts['hanging piece'] + r.patterns.counts['dropped a pawn']} errors in this set are his own pieces left loose, and ${r.patterns.counts['missed a capture']} are free captures he did not take. Both come from the same habit: moving on the first idea. Before playing a move, look at what the opponent's last move attacks, and at every piece of his own that has no defender. That is a five second routine and it is worth more than any opening line at this rating.</p>
  <h3>3. King safety when winning</h3>
  <p>${r.patterns.counts["walked into mate"]} of his blunders walked into a forced mate, and the newest game is the same shape: winning by a rook, he took a free knight and allowed a back rank mate in three that his opponent missed. Rule: when the evaluation is +2 or better, check every opponent check before taking material, and give the king an escape square.</p>
  <h3>4. Converting winning positions</h3>
  <p>He reached +3.00 in ${winningPositions.length} of ${graded.length} graded games and won ${winningPositions.length - winningNotWon.length}. The ones he let go were both winning endgames. When the queens come off and he is two pawns up, the useful habit is to trade pieces, not pawns, and to push the passed pawn before hunting.</p>
  <h3>5. Keep playing stronger opponents</h3>
  <p>His record against players rated above him is ${r.byOpponent.stronger.record} in ${r.byOpponent.stronger.games} games, with accuracy dropping to ${one(r.byOpponent.stronger.accuracy)} and ${one(r.byOpponent.stronger.blundersPer100)} blunders per 100. That is not a reason to avoid them: it is where the errors are exposed and where the rating comes from once items 1 to 3 are habits.</p>
  <h3>What is already working, and should not be touched</h3>
  <p>1.e4 as white, ${r.firstMoves.find((m) => m.color === 'w' && m.firstMove === 'e4')?.record ?? ''} in ${r.firstMoves.find((m) => m.color === 'w' && m.firstMove === 'e4')?.games ?? 0} games, accuracy ${one(r.firstMoves.find((m) => m.color === 'w' && m.firstMove === 'e4')?.accuracy ?? 0)} in those games. He attacks early, he is comfortable with an open position, and he converts most winning positions. The changes above are about not giving games away, not about a new style.</p>
</section>`;

// ---------- appendix ----------
const blunders = [];
for (const g of graded) for (const m of his(g)) if (m.label === 'blunder') blunders.push({ g, m });
blunders.sort((x, y) => y.m.drop - x.m.drop);
const appendix = `
<section>
  <h2>Appendix: every blunder</h2>
  <p class="small">${blunders.length} moves graded as blunders (more than 20% win probability given up), worst first.</p>
  <table>
    <thead><tr><th class="num">#</th><th>date</th><th>colour</th><th class="num">move</th><th>played</th><th>better</th><th class="num">drop</th><th class="num">eval</th><th>phase</th></tr></thead>
    <tbody>${blunders
      .map(
        (b, i) => `<tr><td class="num">${i + 1}</td><td>${b.g.date}</td><td>${b.g.color === 'w' ? 'w' : 'b'}</td><td class="num">${b.m.moveNumber}</td><td class="mono">${esc(b.m.san)}</td><td class="mono">${esc(b.m.best?.san || '')}</td><td class="num">${one(b.m.drop)}</td><td class="num">${evalText(Math.round(b.m.evalBefore))}</td><td>${b.m.phase.slice(0, 4)}</td></tr>`
      )
      .join('')}</tbody>
  </table>
</section>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><title>chess case study</title><style>${css}</style></head><body>
${cover}${method}${summary}${gameTable}${phases}${openingSection}${patterns}${endgames}${worstSection}${plan}${appendix}
</body></html>`;

await writeFile('pdf/case-study.html', html);
console.log('html bytes', html.length, 'blunders', blunders.length, 'worst', r.worst.length);
