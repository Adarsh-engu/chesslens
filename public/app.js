import { Chess } from '/vendor/chess.js';
import { boardSvg, loadPieces } from '/board.js';

const view = document.getElementById('view');
const state = { profile: null, analysis: null, game: null, puzzleIndex: 0, score: { right: 0, wrong: 0 } };

const fmt = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d);
const pct = (v) => `${Math.round(v)}%`;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const evalText = (cp) => (Math.abs(cp) > 9000 ? (cp > 0 ? 'mate' : '-mate') : (cp > 0 ? '+' : '') + (cp / 100).toFixed(2));

async function load() {
  await loadPieces();
  const [profile, analysis] = await Promise.all([
    fetch('/api/profile').then((r) => (r.ok ? r.json() : null)),
    fetch('/api/analysis').then((r) => (r.ok ? r.json() : null)),
  ]);
  state.profile = profile;
  state.analysis = analysis;
  route();
}

function nav(name) {
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === name));
}

function route() {
  const hash = location.hash || '#/profile';
  const [, page, arg] = hash.split('/');
  if (page === 'game' && arg) return showGame(arg);
  if (page === 'trainer') return showTrainer();
  if (page === 'games') return showGames();
  return showProfile();
}

// ---------------- profile ----------------
function showProfile() {
  nav('profile');
  const p = state.profile;
  if (!p) {
    view.innerHTML = `<div class="emptystate">No games yet. Run <span class="mono">npm run fetch</span> or press refresh once the server is up.</div>`;
    return;
  }
  const r = p.report;
  const rapid = p.stats?.chess_rapid || {};
  const record = rapid.record ? `${rapid.record.win}W ${rapid.record.loss}L ${rapid.record.draw}D` : '';
  const analysed = p.analysed?.length || 0;

  view.innerHTML = `
    <div class="topline">
      <div>
        <h1>${esc(p.player.username)}</h1>
        <div class="row dim small" style="margin-top:4px">
          <span>rapid ${rapid.last?.rating ?? '-'}</span><span>·</span>
          <span>best ${rapid.best?.rating ?? '-'}</span><span>·</span>
          <span>${record}</span><span>·</span>
          <span>${p.games.length} games pulled, ${analysed} rapid games analysed</span>
        </div>
      </div>
      <div class="row">
        <button class="btn" id="refresh">Refresh games</button>
        <button class="btn primary" id="analyse">Analyse</button>
        <button class="btn" id="analyse-deep" title="re-check the moves that decide a grade, slower">Deep check</button>
      </div>
    </div>
    <div id="job" class="card" style="display:none;margin-bottom:12px">
      <div class="spread"><span class="small" id="jobline">starting…</span><span class="small dim" id="jobpct"></span></div>
      <div class="progress" style="margin-top:8px"><i id="jobbar"></i></div>
    </div>
    ${r ? `
    <div class="grid g4">
      <div class="card"><div class="k">mean accuracy</div><div class="v">${fmt(r.overall.accuracy)}</div><div class="s">${r.meta.gamesGraded} graded games</div></div>
      <div class="card"><div class="k">blunders / 100 moves</div><div class="v">${fmt(r.overall.blundersPer100)}</div><div class="s">${r.overall.counts.blunder} blunders total</div></div>
      <div class="card"><div class="k">score as white</div><div class="v">${pct(r.byColor.w.score)}</div><div class="s">${r.byColor.w.record} in ${r.byColor.w.games} games</div></div>
      <div class="card"><div class="k">score as black</div><div class="v">${pct(r.byColor.b.score)}</div><div class="s">${r.byColor.b.record} in ${r.byColor.b.games} games</div></div>
    </div>
    <div class="grid g2" style="margin-top:12px">
      <div class="card">
        <h3 style="margin-bottom:10px">Blunders by phase</h3>
        ${['opening', 'middlegame', 'endgame']
          .map((ph) => {
            const s = r.byPhase[ph];
            const w = Math.min(100, (s.blundersPer100 / 10) * 100);
            return `<div style="margin-bottom:10px">
              <div class="spread small"><span style="text-transform:capitalize">${ph}</span><span class="dim">${fmt(s.blundersPer100)} per 100 · acc ${fmt(s.accuracy)}</span></div>
              <div class="bar" style="margin-top:4px"><i style="width:${w}%"></i></div>
            </div>`;
          })
          .join('')}
      </div>
      <div class="card">
        <h3 style="margin-bottom:10px">Against stronger players</h3>
        <p class="small dim" style="margin:0 0 10px">Opponents rated above him: ${r.byOpponent.stronger.record}, accuracy ${fmt(r.byOpponent.stronger.accuracy)}, ${fmt(r.byOpponent.stronger.blundersPer100)} blunders per 100.</p>
        <p class="small dim" style="margin:0 0 10px">Everyone else: ${r.byOpponent.weaker.record}, accuracy ${fmt(r.byOpponent.weaker.accuracy)}, ${fmt(r.byOpponent.weaker.blundersPer100)} per 100.</p>
        <p class="small dim" style="margin:0">Openings: ${r.firstMoves.slice(0, 3).map((m) => `${m.color === 'w' ? 'as white' : 'as black'} ${esc(m.firstMove)} ${m.record}`).join(' · ')}</p>
      </div>
    </div>
    <div class="grid g2" style="margin-top:12px">
      <div class="card">
        <h3 style="margin-bottom:8px">Openings as white</h3>
        ${r.openings.white.slice(0, 5).map((o) => `<div class="spread small" style="padding:3px 0"><span>${esc(o.opening)}</span><span class="dim">${o.record} · ${pct(o.score)} · acc ${fmt(o.accuracy)}</span></div>`).join('')}
      </div>
      <div class="card">
        <h3 style="margin-bottom:8px">Openings as black</h3>
        ${r.openings.black.slice(0, 5).map((o) => `<div class="spread small" style="padding:3px 0"><span>${esc(o.opening)}</span><span class="dim">${o.record} · ${pct(o.score)} · acc ${fmt(o.accuracy)}</span></div>`).join('')}
      </div>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="spread" style="margin-bottom:8px"><h3>Recent games</h3><a class="small dim" href="#/games">all games</a></div>
      ${gameTable(p.games.slice().sort((a, b) => b.endTime - a.endTime).slice(0, 8), p.analysed)}
    </div>` : `<div class="emptystate">Games are pulled. Press Analyse to grade them.</div>`}
  `;

  document.getElementById('refresh').onclick = async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Refreshing…';
    await fetch('/api/refresh', { method: 'POST' });
    location.reload();
  };
  document.getElementById('analyse').onclick = () => startAnalysis(false);
  document.getElementById('analyse-deep').onclick = () => startAnalysis(true);
  view.querySelectorAll('tr.game').forEach((tr) => (tr.onclick = () => (location.hash = `#/game/${tr.dataset.id}`)));
}

function gameTable(games, analysed) {
  const byId = new Map((analysed || []).map((a) => [a.id, a]));
  return `<div class="tablewrap"><table>
    <thead><tr><th>date</th><th>colour</th><th>opponent</th><th>result</th><th>opening</th><th class="num">accuracy</th><th class="num">blunders</th></tr></thead>
    <tbody>${games
      .map((g) => {
        const a = byId.get(g.id);
        const me = g.white.username.toLowerCase() === state.profile.player.username.toLowerCase() ? g.white : g.black;
        const opp = me === g.white ? g.black : g.white;
        const res = me.result === 'win' ? 'win' : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(me.result) ? 'draw' : 'loss';
        return `<tr class="game" data-id="${g.id}">
          <td>${g.date}</td>
          <td>${me === g.white ? 'white' : 'black'}</td>
          <td>${esc(opp.username)} <span class="dim">${opp.rating}</span></td>
          <td><span class="chip ${res}">${res}</span></td>
          <td class="dim">${esc(String(g.opening?.name || g.opening || '').replace(/ \d.*$/, '').split(' ').slice(0, 3).join(' '))}</td>
          <td class="num">${a ? fmt(a.accuracy) : '<span class="dim">–</span>'}</td>
          <td class="num">${a ? a.counts.blunder : '<span class="dim">–</span>'}</td>
        </tr>`;
      })
      .join('')}</tbody></table></div>`;
}

function showGames() {
  nav('games');
  const p = state.profile;
  if (!p) return showProfile();
  view.innerHTML = `<div class="topline"><h1>Games</h1><span class="dim small">${p.games.length} pulled from chess.com</span></div>
    <div class="card">${gameTable(p.games.slice().sort((a, b) => b.endTime - a.endTime), p.analysed)}</div>`;
  view.querySelectorAll('tr.game').forEach((tr) => (tr.onclick = () => (location.hash = `#/game/${tr.dataset.id}`)));
}

async function startAnalysis(deep = false) {
  const box = document.getElementById('job');
  const line = document.getElementById('jobline');
  const bar = document.getElementById('jobbar');
  const pctEl = document.getElementById('jobpct');
  box.style.display = 'block';
  const res = await fetch(`/api/analyze${deep ? '?deep=1' : ''}`, { method: 'POST' });
  const body = await res.json();
  if (!body.started) {
    line.textContent = 'analysis already running';
  }
  const es = new EventSource('/api/analyze/stream');
  let games = 0;
  es.onmessage = (ev) => {
    const data = JSON.parse(ev.data);
    if (data.line) {
      line.textContent = data.line.slice(0, 120);
      if (/^\[\d+\/\d+\]/.test(data.line)) {
        games++;
        const m = /^\[(\d+)\/(\d+)\]/.exec(data.line);
        if (m) {
          const p = Math.round((Number(m[1]) / Number(m[2])) * 100);
          bar.style.width = p + '%';
          pctEl.textContent = p + '%';
        }
      }
    }
    if (data.done) {
      es.close();
      line.textContent = 'analysis finished';
      bar.style.width = '100%';
      setTimeout(() => location.reload(), 900);
    }
  };
}

// ---------------- one game ----------------
let cursor = { gameId: null, ply: 0, flip: false };

function showGame(id) {
  nav('games');
  const g = state.analysis?.games.find((x) => x.id === id);
  if (!g) {
    view.innerHTML = `<div class="emptystate">This game has not been analysed yet.<br><br><a class="btn" href="#/profile">Back</a></div>`;
    return;
  }
  if (cursor.gameId !== id) cursor = { gameId: id, ply: g.moves.length, flip: g.color === 'b' };
  const me = g.color === 'w' ? 'white' : 'black';
  const res = g.result;

  view.innerHTML = `
    <div class="topline">
      <div>
        <h1>${esc(g.opponent.username)} <span class="dim">${g.opponent.rating}</span></h1>
        <div class="row dim small" style="margin-top:4px">
          <span>${g.date}</span><span>·</span><span>he was ${me}</span><span>·</span>
          <span class="chip ${res}">${res}</span><span>·</span>
          <span>${esc(g.opening.name)}</span>
        </div>
      </div>
      <div class="row small dim">
        <span>accuracy ${fmt(g.accuracy)}</span><span>·</span>
        <span>${g.counts.blunder} blunders</span><span>·</span>
        <a class="btn" href="${g.url}" target="_blank" rel="noopener">chess.com</a>
      </div>
    </div>
    <div class="board-area">
      <div>
        <div class="board-wrap">
          <div class="eval-bar"><i id="evalfill"></i></div>
          <div class="board-holder" id="board"></div>
        </div>
        <div class="row" style="margin-top:10px;justify-content:space-between">
          <div class="row">
            <button class="btn" id="first">⏮</button>
            <button class="btn" id="prev">←</button>
            <button class="btn" id="next">→</button>
            <button class="btn" id="last">⏭</button>
          </div>
          <button class="btn" id="flip">Flip</button>
        </div>
        <div class="legend" style="margin-top:12px">
          <span><i style="background:var(--best)"></i>best</span>
          <span><i style="background:var(--good)"></i>good</span>
          <span><i style="background:var(--inaccuracy)"></i>inaccuracy</span>
          <span><i style="background:var(--mistake)"></i>mistake</span>
          <span><i style="background:var(--blunder)"></i>blunder</span>
        </div>
      </div>
      <div class="moves">
        <div class="head"><span class="small dim">moves</span><span class="small dim" id="evaltext"></span></div>
        <div class="movelist" id="movelist"></div>
        <div style="padding:10px 12px;border-top:1px solid var(--line)">
          <div class="grid g2" style="gap:8px">
            <div><div class="k small dim">accuracy</div><div style="font-size:18px;font-weight:600">${fmt(g.accuracy)}</div></div>
            <div><div class="k small dim">his errors</div><div style="font-size:18px;font-weight:600">${g.counts.blunder} blunders</div></div>
          </div>
          <div class="small dim" style="margin-top:8px">${g.counts.inaccuracy} inaccurac${g.counts.inaccuracy === 1 ? 'y' : 'ies'}, ${g.counts.mistake} mistake${g.counts.mistake === 1 ? '' : 's'}, ${g.counts.best} best moves of ${g.moves.filter((m) => m.color === g.color).length}</div>
          <div class="small dim" style="margin-top:6px">turned at ${g.decisive ? `${g.decisive.moveNumber}${g.decisive.color === 'w' ? '.' : '...'}${g.decisive.san}` : 'n/a'}${g.decisive && g.decisive.color !== g.color ? ' (his opponent)' : g.decisive ? ' (him)' : ''}</div>
        </div>
      </div>
    </div>
  `;

  const render = () => {
    const ply = cursor.ply;
    const fen = ply === 0 ? g.moves[0].fenBefore : g.moves[ply - 1].fenAfter;
    const last = ply > 0 ? g.moves[ply - 1] : null;
    document.getElementById('board').innerHTML = boardSvg(fen, {
      size: 520,
      flip: cursor.flip,
      highlight: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : [],
    });
    const whitePct = last ? Math.max(2, Math.min(98, 50 + last.evalWhite / 20)) : 50;
    document.getElementById('evalfill').style.height = `${whitePct}%`;
    document.getElementById('evaltext').textContent = last ? `${last.san} · ${evalText(last.evalWhite)}` : 'start';
    document.querySelectorAll('.mv').forEach((el) => el.classList.toggle('on', Number(el.dataset.ply) === ply));
    const on = document.querySelector('.mv.on');
    const list = document.getElementById('movelist');
    if (on && list) {
      const target = on.offsetTop - list.clientHeight / 2 + on.clientHeight / 2;
      list.scrollTop = Math.max(0, target);
    }
  };

  const list = document.getElementById('movelist');
  let rows = '';
  for (let i = 0; i < g.moves.length; i += 2) {
    const w = g.moves[i];
    const b = g.moves[i + 1];
    const cell = (m) =>
      m
        ? `<div class="mv ${m.label}${m.color === g.color ? ' mine' : ''}" data-ply="${m.ply}"><span>${esc(m.san)}</span><span class="g"></span></div>`
        : `<div class="mv"></div>`;
    rows += `<div class="mrow"><span class="no">${w.moveNumber}</span>${cell(w)}${cell(b)}</div>`;
  }
  list.innerHTML = rows;
  list.querySelectorAll('.mv[data-ply]').forEach((el) => {
    el.onclick = () => {
      cursor.ply = Number(el.dataset.ply);
      render();
    };
  });

  document.getElementById('first').onclick = () => { cursor.ply = 0; render(); };
  document.getElementById('prev').onclick = () => { cursor.ply = Math.max(0, cursor.ply - 1); render(); };
  document.getElementById('next').onclick = () => { cursor.ply = Math.min(g.moves.length, cursor.ply + 1); render(); };
  document.getElementById('last').onclick = () => { cursor.ply = g.moves.length; render(); };
  document.getElementById('flip').onclick = () => { cursor.flip = !cursor.flip; render(); };
  document.onkeydown = (e) => {
    if (e.key === 'ArrowLeft') { cursor.ply = Math.max(0, cursor.ply - 1); render(); }
    if (e.key === 'ArrowRight') { cursor.ply = Math.min(g.moves.length, cursor.ply + 1); render(); }
  };
  render();
}

// ---------------- trainer ----------------
function puzzles() {
  return state.profile?.report?.puzzles || [];
}

function showTrainer() {
  nav('trainer');
  const all = puzzles();
  if (!all.length) {
    view.innerHTML = `<div class="emptystate">No puzzles yet. They come from his blunders, so analyse some games first.</div>`;
    return;
  }
  if (state.puzzleIndex >= all.length) state.puzzleIndex = 0;
  const p = all[state.puzzleIndex];
  const chess = new Chess(p.fen);
  const flip = chess.turn() === 'b';
  const score = state.score;

  view.innerHTML = `
    <div class="topline">
      <div>
        <h1>Trainer</h1>
        <div class="row dim small" style="margin-top:4px">
          <span>puzzle ${state.puzzleIndex + 1} of ${all.length}</span><span>·</span>
          <span>from his game on ${p.date}, move ${p.moveNumber}</span>
        </div>
      </div>
      <div class="row small dim"><span>${score.right} right</span><span>·</span><span>${score.wrong} missed</span></div>
    </div>
    <div class="board-area">
      <div>
        <div class="board-holder" id="board"></div>
        <div class="row small dim" style="margin-top:10px">
          <span>${flip ? 'black' : 'white'} to play. He played ${esc(p.played.san)} here.</span>
        </div>
      </div>
      <div>
        <div class="puzzle-q" style="margin-bottom:10px">Find the better move.</div>
        <div id="feedback"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" id="show">Show me</button>
          <button class="btn primary" id="next">Next</button>
        </div>
        <p class="small dim" style="margin-top:14px">Every puzzle is a position from his own games where he blundered. The engine line appears once he tries.</p>
      </div>
    </div>
  `;

  let selected = null;
  let done = false;
  const boardEl = document.getElementById('board');
  const fb = document.getElementById('feedback');

  const draw = (extra = []) => {
    boardEl.innerHTML = boardSvg(chess.fen(), { size: 520, flip, highlight: selected ? [selected, ...extra] : extra });
  };

  const legalTargets = (sq) => chess.moves({ square: sq, verbose: true }).map((m) => m.to);

  boardEl.onclick = (ev) => {
    if (done) return;
    const rect = boardEl.getBoundingClientRect();
    const x = (ev.clientX - rect.left) / rect.width;
    const y = (ev.clientY - rect.top) / rect.height;
    const file = Math.floor(x * 8);
    const rank = Math.floor((1 - y) * 8);
    const files = 'abcdefgh';
    const sq = files[flip ? 7 - file : file] + (flip ? rank + 1 : 8 - rank);
    const piece = chess.get(sq);
    if (selected) {
      if (sq === selected) { selected = null; return draw(); }
      const move = chess.moves({ square: selected, verbose: true }).find((m) => m.to === sq);
      if (move) return attempt(selected + sq + (move.promotion || ''));
    }
    if (piece && piece.color === chess.turn()) {
      selected = sq;
      draw(legalTargets(sq));
    } else {
      selected = null;
      draw();
    }
  };

  const attempt = (uci) => {
    done = true;
    const best = p.best?.uci;
    const alt = (p.lines || []).map((l) => l.uci);
    const ok = uci === best || alt.slice(0, 3).includes(uci);
    const line = (p.lines || [])[0];
    if (ok) {
      state.score.right++;
      fb.innerHTML = `<div class="feedback ok"><b>That is the move.</b><div class="small dim" style="margin-top:4px">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</div></div>`;
    } else {
      state.score.wrong++;
      fb.innerHTML = `<div class="feedback no"><b>Not the one.</b> Engine played <span class="mono">${esc(p.best?.san || '')}</span>.
        <div class="small dim" style="margin-top:4px">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</div></div>`;
    }
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    draw([uci.slice(0, 2), uci.slice(2, 4)]);
    document.querySelector('.topline .row.small').innerHTML = `<span>${state.score.right} right</span><span>·</span><span>${state.score.wrong} missed</span>`;
  };

  document.getElementById('show').onclick = () => {
    if (!done) {
      done = true;
      state.score.wrong++;
      const line = (p.lines || [])[0];
      fb.innerHTML = `<div class="feedback"><b>${esc(p.best?.san || '')}</b> was the move.
        <div class="small dim" style="margin-top:4px">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</div></div>`;
      draw(p.best ? [p.best.uci.slice(0, 2), p.best.uci.slice(2, 4)] : []);
    }
  };
  document.getElementById('next').onclick = () => {
    state.puzzleIndex = (state.puzzleIndex + 1) % all.length;
    showTrainer();
  };

  draw();
}

window.addEventListener('hashchange', route);
load();
