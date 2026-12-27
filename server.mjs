// chesslens - local server. no dependencies, no accounts.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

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
    res.writeHead(200, {
      'content-type': types[extname(path)] || 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
}

function safeJoin(dir, urlPath) {
  const p = normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  return join(dir, p);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname;

  if (path.startsWith('/engine/')) return sendFile(res, safeJoin(engineDir, path.slice(8)));
  if (path.startsWith('/data/')) return sendFile(res, safeJoin(dataDir, path.slice(6)));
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
  } catch {
    // if it cannot open a browser the link above still works
  }
}
