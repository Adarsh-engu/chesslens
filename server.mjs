// chesslens - local server. no dependencies, no accounts.
import { createServer } from 'node:http';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { drillView, record as recordDrill, emptyState } from './lib/drill.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = join(root, 'public');
const engineDir = join(root, 'engine');
const dataDir = join(root, 'data');
const port = Number(process.env.PORT || 4321);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

async function sendFile(res, path) {
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}

async function sendJson(res, obj, code = 200) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-cache' });
  res.end(JSON.stringify(obj));
}

function safeJoin(dir, urlPath) {
  const p = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  return join(dir, p);
}

function readBody(req, limit = 20000) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > limit) reject(new Error('body too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

const readJson = async (name) => {
  try {
    return JSON.parse(await readFile(join(dataDir, name), 'utf8'));
  } catch {
    return null;
  }
};

// drill progress lives in data/drill.json, written whole on every answer so a
// half written file can never be read back
const drillFile = () => join(dataDir, 'drill.json');

async function readDrill() {
  const state = await readJson('drill.json');
  return state && state.puzzles ? state : emptyState();
}

async function saveDrill(state) {
  const tmp = `${drillFile()}.tmp`;
  await writeFile(tmp, JSON.stringify(state, null, 1));
  await rename(tmp, drillFile());
}

// one analysis run at a time, with its output kept so a page can follow along
let job = null;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;

  if (path === '/api/profile') {
    const store = await readJson('games.json');
    if (!store) return sendJson(res, { error: 'no games yet' }, 404);
    const analysis = await readJson('analysis.json');
    const report = await readJson('report.json');
    return sendJson(res, {
      player: store.player,
      stats: store.stats,
      fetchedAt: store.fetchedAt,
      games: store.games.map((g) => ({
        id: g.id, url: g.url, date: new Date(g.endTime * 1000).toISOString().slice(0, 10), endTime: g.endTime,
        timeClass: g.timeClass, white: g.white, black: g.black, opening: g.opening, eco: g.eco,
      })),
      analysed: analysis ? analysis.games.map((g) => ({ id: g.id, accuracy: g.accuracy, counts: g.counts, color: g.color, result: g.result })) : [],
      report,
    });
  }

  if (path === '/api/analysis') {
    const analysis = await readJson('analysis.json');
    if (!analysis) return sendJson(res, { error: 'nothing analysed yet' }, 404);
    return sendJson(res, analysis);
  }

  if (path === '/api/report') {
    const report = await readJson('report.json');
    if (!report) return sendJson(res, { error: 'no report yet' }, 404);
    return sendJson(res, report);
  }

  // the drill: the puzzle queue and the per bucket numbers, plus where each puzzle stands
  if (path === '/api/drill') {
    const report = await readJson('report.json');
    return sendJson(res, drillView(report?.puzzles || [], await readDrill()));
  }

  if (path === '/api/drill/attempt' && req.method === 'POST') {
    let body;
    try {
      body = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return sendJson(res, { error: 'bad request' }, 400);
    }
    const report = await readJson('report.json');
    const puzzles = report?.puzzles || [];
    if (!puzzles.some((p) => p.id === body.id)) return sendJson(res, { error: 'unknown puzzle' }, 404);
    const next = recordDrill(await readDrill(), body.id, Boolean(body.ok));
    await saveDrill(next);
    return sendJson(res, drillView(puzzles, next));
  }

  if (path === '/api/refresh' && req.method === 'POST') {
    const child = spawn(process.execPath, ['fetch-games.mjs'], { cwd: root });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('exit', async (code) => {
      const store = await readJson('games.json');
      sendJson(res, { ok: code === 0, output: out.trim(), games: store ? store.games.length : 0 });
    });
    return;
  }

  if (path === '/api/analyze' && req.method === 'POST') {
    if (job && !job.done) return sendJson(res, { started: false, reason: 'already running' }, 409);
    job = { lines: [], done: false, started: new Date().toISOString(), subs: new Set() };
    const deep = url.searchParams.get('deep') === '1';
    const child = spawn(process.execPath, ['analyze.mjs', '--deadline', '7200', ...(deep ? ['--deep'] : [])], { cwd: root });
    const push = (line) => {
      job.lines.push(line);
      for (const sub of job.subs) sub.write(`data: ${JSON.stringify({ line })}\n\n`);
    };
    child.stdout.on('data', (d) => String(d).split('\n').filter(Boolean).forEach(push));
    child.stderr.on('data', (d) => String(d).split('\n').filter(Boolean).forEach(push));
    child.on('exit', (code) => {
      job.done = true;
      job.code = code;
      for (const sub of job.subs) {
        sub.write(`data: ${JSON.stringify({ done: true, code })}\n\n`);
        sub.end();
      }
      job.subs.clear();
    });
    return sendJson(res, { started: true });
  }

  if (path === '/api/analyze/stream') {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    if (!job) {
      res.write(`data: ${JSON.stringify({ done: true, idle: true })}\n\n`);
      return res.end();
    }
    for (const line of job.lines) res.write(`data: ${JSON.stringify({ line })}\n\n`);
    if (job.done) {
      res.write(`data: ${JSON.stringify({ done: true, code: job.code })}\n\n`);
      return res.end();
    }
    job.subs.add(res);
    req.on('close', () => job.subs.delete(res));
    return;
  }

  if (path === '/api/analyze/status') {
    return sendJson(res, { running: Boolean(job && !job.done), lines: job ? job.lines.slice(-5) : [], done: job ? job.done : true });
  }

  if (path.startsWith('/engine/')) return sendFile(res, safeJoin(engineDir, path.slice(8)));
  if (path.startsWith('/data/')) return sendFile(res, safeJoin(dataDir, path.slice(6)));
  if (path.startsWith('/pieces/')) return sendFile(res, join(publicDir, path.slice(1)));
  if (path.startsWith('/vendor/')) return sendFile(res, safeJoin(join(root, 'vendor'), path.slice(8)));
  // the app and the node side share lib/ so the move explainer is one file
  if (path.startsWith('/lib/')) return sendFile(res, safeJoin(join(root, 'lib'), path.slice(5)));
  if (path === '/' || path === '') return sendFile(res, join(publicDir, 'index.html'));
  return sendFile(res, safeJoin(publicDir, path.slice(1)));
});

server.listen(port, () => {
  const link = `http://localhost:${port}`;
  console.log(`chesslens running at ${link}`);
  if (!process.argv.includes('--no-open')) open(link);
});

function open(link) {
  const [cmd, args] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]]
    : process.platform === 'darwin' ? ['open', [link]]
    : ['xdg-open', [link]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {}
}
