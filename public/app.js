import { Chess } from '/vendor/chess.js';
import { boardSvg, loadPieces } from '/board.js';
import { explainMove, explainBest } from '/lib/explain.mjs';

const view = document.getElementById('view');
const state = { profile: null, analysis: null };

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
        <div class="dim small" style="margin-top:4px">rapid ${rapid.last?.rating ?? '-'} &middot; best ${rapid.best?.rating ?? '-'} &middot; ${record} &middot; ${p.games.length} games pulled, ${analysed} rapid games analysed</div>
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
          <div class="explain" id="explain"></div>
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
    const told = last ? explainMove(last) : null;
    document.getElementById('explain').innerHTML = told
      ? `<div class="k small dim">move ${last.moveNumber} · ${esc(last.label)}</div><div>${esc(told.text)}</div>`
      : '';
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

// ---------------- drill ----------------
// every puzzle sits in the bucket its error came from, and the queue comes from the
// server so a miss comes back and a clean answer waits its due date
let drill = null;
let session = null;
let bucketFilter = null;

function puzzles() {
  return state.profile?.report?.puzzles || [];
}

const puzzleById = (id) => puzzles().find((p) => p.id === id);

async function fetchDrill() {
  const res = await fetch('/api/drill');
  return res.ok ? res.json() : null;
}

async function sendAttempt(id, ok) {
  const res = await fetch('/api/drill/attempt', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, ok }),
  });
  return res.ok ? res.json() : null;
}

function startSession(bucket = null) {
  bucketFilter = bucket;
  const ids = (drill?.queue || []).filter((r) => !bucket || r.bucket === bucket).map((r) => r.id);
  session = { bucket, ids, index: 0, right: 0, wrong: 0, again: new Set() };
}

function renderPanel() {
  const box = document.getElementById('buckets');
  const sum = document.getElementById('drillsum');
  const score = document.getElementById('drillscore');
  if (!box || !drill) return;
  const attempts = drill.buckets.reduce((a, b) => a + b.attempts, 0);
  const successes = drill.buckets.reduce((a, b) => a + b.successes, 0);
  if (sum) {
    sum.innerHTML = `${drill.total} puzzles from his blunders · ${drill.due} due · ${drill.fresh} new · ${
      attempts ? `${successes}/${attempts} right so far` : 'nothing tried yet'
    }`;
  }
  if (score) {
    score.innerHTML = session ? `<span>${session.right} right</span><span>·</span><span>${session.wrong} missed</span>` : '';
  }
  box.innerHTML = drill.buckets
    .map((b) => {
      const on = session?.bucket === b.bucket;
      const bits = [];
      if (b.fresh) bits.push(`${b.fresh} new`);
      if (b.due) bits.push(`${b.due} due`);
      const tail = b.puzzles === 0 ? 'no puzzles' : bits.join(' · ') || 'nothing due';
      return `<div class="bucket${on ? ' on' : ''}" data-bucket="${esc(b.bucket)}" title="drill ${esc(b.bucket)}">
        <div class="name">${esc(b.bucket)}</div>
        <div class="v">${b.rate === null ? '<span class="dim" style="font-size:13px;font-weight:400">not tried</span>' : pct(b.rate)}</div>
        <div class="bar"><i style="width:${b.rate || 0}%"></i></div>
        <div class="small dim" style="margin-top:6px">${b.puzzles} puzzle${b.puzzles === 1 ? '' : 's'} · ${tail}</div>
      </div>`;
    })
    .join('');
  box.querySelectorAll('.bucket').forEach((el) => {
    el.onclick = () => {
      startSession(el.dataset.bucket);
      renderPanel();
      renderPuzzle();
    };
  });
}

function renderPuzzle() {
  const area = document.getElementById('drill-area');
  const doneBox = document.getElementById('drill-done');
  if (!area || !doneBox || !session) return;

  const finished = session.index >= session.ids.length;
  area.style.display = finished ? 'none' : '';
  doneBox.style.display = finished ? '' : 'none';

  if (finished) {
    const next = drill?.nextDue ? new Date(drill.nextDue) : null;
    const when = next ? ` Next puzzle is due ${next.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}.` : '';
    const empty = session.ids.length === 0;
    doneBox.innerHTML = `<div class="card">
      <h3>${empty ? (session.bucket ? 'Nothing due in this bucket' : 'Nothing due right now') : 'Queue clear for now'}</h3>
      <p class="small dim" style="margin:8px 0 12px">${
        empty ? 'Every puzzle here is waiting on its due date.' : `${session.right} right, ${session.wrong} missed this session.`
      }${when}</p>
      <div class="row"><button class="btn primary" id="again">Go again</button><button class="btn" id="all-buckets">All buckets</button></div>
    </div>`;
    const reload = async (bucket) => {
      drill = (await fetchDrill()) || drill;
      startSession(bucket);
      renderPanel();
      renderPuzzle();
    };
    document.getElementById('again').onclick = () => reload(session.bucket);
    document.getElementById('all-buckets').onclick = () => reload(null);
    return;
  }

  const p = puzzleById(session.ids[session.index]);
  if (!p) {
    session.index++;
    return renderPuzzle();
  }
  const chess = new Chess(p.fen);
  const flip = chess.turn() === 'b';
  const bucket = drill?.queue.find((r) => r.id === p.id)?.bucket || session.bucket || '';
  const where = document.getElementById('where');
  const whereLine = () =>
    `puzzle ${session.index + 1} of ${session.ids.length}${bucket ? ` · ${esc(bucket)}` : ''} · from his game on ${p.date}, move ${p.moveNumber}`;
  if (where) where.innerHTML = whereLine();
  const fb = document.getElementById('feedback');
  fb.innerHTML = '';
  document.getElementById('question').textContent = 'Find the better move.';
  const boardEl = document.getElementById('board');

  let selected = null;
  let done = false;

  const draw = (extra = []) => {
    boardEl.innerHTML = boardSvg(chess.fen(), { size: 520, flip, highlight: selected ? [selected, ...extra] : extra });
  };

  const legalTargets = (sq) => chess.moves({ square: sq, verbose: true }).map((m) => m.to);

  boardEl.onclick = (ev) => {
    if (done) return;
    const rect = boardEl.getBoundingClientRect();
    const x = (ev.clientX - rect.left) / rect.width;
    const y = (ev.clientY - rect.top) / rect.height;
    const col = Math.floor(x * 8); // from the left
    const row = Math.floor(y * 8); // from the top
    const files = 'abcdefgh';
    const sq = files[flip ? 7 - col : col] + (flip ? row + 1 : 8 - row);
    const piece = chess.get(sq);
    if (selected) {
      if (sq === selected) {
        selected = null;
        return draw();
      }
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

  const attempt = async (uci) => {
    done = true;
    const best = p.best?.uci;
    const alt = (p.lines || []).map((l) => l.uci);
    const ok = uci === best || alt.slice(0, 3).includes(uci);
    const line = (p.lines || [])[0];
    const told = ok ? explainBest(p) || explainMove(p)?.played : explainMove(p)?.text;
    document.getElementById('question').textContent = ok ? 'That is the move.' : 'Not the one.';
    document.getElementById('explainsum').innerHTML = told
      ? `<div class="explain${ok ? ' ok' : ''}">${esc(told)}</div>`
      : '';
    if (ok) {
      session.right++;
      fb.innerHTML = `<div class="feedback ok"><span class="small dim">the engine's line</span> <span class="mono">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</span></div>`;
    } else {
      session.wrong++;
      if (!session.again.has(p.id)) {
        session.again.add(p.id);
        session.ids.push(p.id); // it comes back before the session ends
        if (where) where.innerHTML = whereLine();
      }
      fb.innerHTML = `<div class="feedback no"><span class="small dim">the engine played</span> <span class="mono">${esc(p.best?.san || '')}</span>
        <div class="small dim" style="margin-top:4px">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</div></div>`;
    }
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    draw([uci.slice(0, 2), uci.slice(2, 4)]);
    renderPanel();
    const fresh = await sendAttempt(p.id, ok);
    if (fresh) {
      drill = fresh;
      renderPanel();
    }
  };

  document.getElementById('show').onclick = () => {
    if (done) return;
    done = true;
    session.wrong++;
    if (!session.again.has(p.id)) {
      session.again.add(p.id);
      session.ids.push(p.id);
      if (where) where.innerHTML = whereLine();
    }
    const line = (p.lines || [])[0];
    document.getElementById('question').textContent = 'Not the one.';
    const told = explainMove(p)?.text;
    document.getElementById('explainsum').innerHTML = told ? `<div class="explain">${esc(told)}</div>` : '';
    fb.innerHTML = `<div class="feedback"><span class="small dim">the engine played</span> <span class="mono">${esc(p.best?.san || '')}</span>
      <div class="small dim" style="margin-top:4px">${esc(line?.pvSan?.slice(0, 6).join(' ') || '')}</div></div>`;
    draw(p.best ? [p.best.uci.slice(0, 2), p.best.uci.slice(2, 4)] : []);
    renderPanel();
    sendAttempt(p.id, false).then((fresh) => {
      if (fresh) {
        drill = fresh;
        renderPanel();
      }
    });
  };
  document.getElementById('next').onclick = () => {
    session.index++;
    renderPuzzle();
  };

  draw();
}

async function showTrainer() {
  nav('trainer');
  const all = puzzles();
  if (!all.length) {
    view.innerHTML = `<div class="emptystate">No puzzles yet. They come from his blunders, so analyse some games first.</div>`;
    return;
  }
  if (!drill) drill = await fetchDrill();
  if (!drill) {
    view.innerHTML = `<div class="emptystate">The drill could not load. Check the server is up, then reload.</div>`;
    return;
  }
  if (!session || session.index >= session.ids.length) startSession(bucketFilter);

  view.innerHTML = `
    <div class="topline">
      <div>
        <h1>Drill</h1>
        <div class="dim small" style="margin-top:4px" id="drillsum"></div>
      </div>
      <div class="row small dim" id="drillscore"></div>
    </div>
    <div class="drill-page">
    <div class="card" id="buckets-card">
      <div class="spread wrap" style="margin-bottom:10px">
        <h3>By bucket</h3>
        <span class="small dim">tap a bucket to drill it alone</span>
      </div>
      <div class="buckets" id="buckets"></div>
    </div>
    <div class="board-area" id="drill-area">
      <div>
        <div class="board-holder" id="board"></div>
        <div class="row small dim" style="margin-top:10px" id="where"></div>
      </div>
      <div>
        <div class="puzzle-q" style="margin-bottom:10px" id="question">Find the better move.</div>
        <div id="explainsum"></div>
        <div id="feedback"></div>
        <div class="row" style="margin-top:12px">
          <button class="btn" id="show">Show me</button>
          <button class="btn primary" id="next">Next</button>
        </div>
        <p class="small dim" style="margin-top:14px">Every puzzle is a position from his own games where he blundered. A miss puts it back in the queue; a clean answer pushes its due date out.</p>
      </div>
    </div>
    <div id="drill-done" style="display:none"></div>
    </div>
  `;

  renderPanel();
  renderPuzzle();
}

window.addEventListener('hashchange', route);
load();
