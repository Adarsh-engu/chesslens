// A small UCI wrapper. Runs a native stockfish if one is available, otherwise the
// bundled WebAssembly build, so the tool works on a machine with nothing installed.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const engineDir = join(here, '..', 'engine');

export const MATE = 10000;

export function findNativeEngine() {
  const vendor = join(here, '..', 'vendor', 'stockfish');
  let vendored = [];
  try {
    vendored = readdirSync(vendor, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && /^stockfish/i.test(d.name) && !/\.(txt|md|nnue|zip|gz)$/i.test(d.name))
      .map((d) => join(d.parentPath || vendor, d.name));
  } catch {}
  const candidates = [
    process.env.STOCKFISH,
    ...vendored,
    join(engineDir, process.platform === 'win32' ? 'stockfish.exe' : 'stockfish'),
    'stockfish',
  ].filter(Boolean);
  for (const c of candidates) {
    if (c === 'stockfish') return c; // resolved through PATH by spawn
    if (existsSync(c)) return c;
  }
  return null;
}

class NativeEngine {
  constructor(bin, { threads = Number(process.env.CHESSLENS_THREADS || 2), hash = Number(process.env.CHESSLENS_HASH || 256), multipv = 3 } = {}) {
    this.bin = bin;
    this.threads = threads;
    this.hash = hash;
    this.multipv = multipv;
    this.name = 'native';
  }

  async start() {
    this.proc = spawn(this.bin, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.rl = createInterface({ input: this.proc.stdout });
    this.waiting = null;
    this.lines = [];
    this.rl.on('line', (line) => this.onLine(line));
    this.proc.on('error', (err) => {
      const w = this.waiting;
      this.waiting = null;
      if (w) w.reject(err);
    });
    this.send('uci');
    await this.until(/^uciok/);
    this.send('setoption name Threads value ' + this.threads);
    this.send('setoption name Hash value ' + this.hash);
    this.send('setoption name MultiPV value ' + this.multipv);
    this.send('isready');
    await this.until(/^readyok/);
    const id = this.lines.find((l) => l.startsWith('id name'));
    this.name = id ? id.slice(8).trim() : 'stockfish';
    return this;
  }

  send(cmd) {
    this.proc.stdin.write(cmd + '\n');
  }

  until(pattern) {
    return new Promise((resolve) => {
      this.waiting = { pattern, resolve };
      for (const line of this.lines) {
        if (pattern.test(line)) {
          this.waiting = null;
          resolve();
          break;
        }
      }
    });
  }

  onLine(line) {
    this.lines.push(line);
    if (this.waiting && this.waiting.pattern.test(line)) {
      const { resolve } = this.waiting;
      this.waiting = null;
      resolve();
    }
    if (line.startsWith('bestmove') && this.onBest) {
      const cb = this.onBest;
      this.onBest = null;
      cb(line);
    }
  }

  /** analyse one position; returns the top lines at the final depth */
  async analyse(fen, depth) {
    this.lines = [];
    this.send('position fen ' + fen);
    const done = new Promise((resolve) => (this.onBest = resolve));
    this.send('go depth ' + depth);
    const best = await done;
    const lines = new Map();
    for (const line of this.lines) {
      if (!line.startsWith('info') || !line.includes(' pv ')) continue;
      const d = Number((/ depth (\d+)/.exec(line) || [])[1]);
      const mpv = Number((/ multipv (\d+)/.exec(line) || [])[1] || 1);
      const cp = / score cp (-?\d+)/.exec(line);
      const mate = / score mate (-?\d+)/.exec(line);
      const pv = line.split(' pv ')[1].trim().split(/\s+/);
      const prev = lines.get(mpv);
      if (!prev || d >= prev.depth) {
        lines.set(mpv, { multipv: mpv, depth: d, cp: cp ? Number(cp[1]) : null, mate: mate ? Number(mate[1]) : null, pv });
      }
    }
    const ordered = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
    return { best: best.split(/\s+/)[1], lines: ordered, bestmoveLine: best };
  }

  async newGame() {
    this.send('ucinewgame');
  }

  async quit() {
    try {
      this.send('quit');
      this.proc.stdin.end();
    } catch {}
  }
}

class WasmEngine {
  constructor({ multipv = 3 } = {}) {
    this.multipv = multipv;
    this.name = 'stockfish.wasm';
  }

  async start() {
    const dir = join(engineDir, 'wasm');
    const { default: factory } = await import(join(dir, 'stockfish.js'));
    this.sf = await factory({
      wasmBinary: readFileSync(join(dir, 'stockfish.wasm')),
      locateFile: (f) => join(dir, f),
    });
    this.lines = [];
    this.sf.addMessageListener((line) => {
      this.lines.push(line);
      if (line.startsWith('bestmove') && this.onBest) {
        const cb = this.onBest;
        this.onBest = null;
        cb(line);
      }
    });
    this.send('uci');
    await new Promise((r) => setTimeout(r, 200));
    this.send('setoption name MultiPV value ' + this.multipv);
    this.send('isready');
    await new Promise((r) => setTimeout(r, 200));
    return this;
  }

  send(cmd) {
    this.sf.postMessage(cmd);
  }

  async analyse(fen, depth) {
    this.lines = [];
    this.send('position fen ' + fen);
    const done = new Promise((resolve) => (this.onBest = resolve));
    this.send('go depth ' + depth);
    const best = await done;
    const lines = new Map();
    for (const line of this.lines) {
      if (!line.startsWith('info') || !line.includes(' pv ')) continue;
      const d = Number((/ depth (\d+)/.exec(line) || [])[1]);
      const mpv = Number((/ multipv (\d+)/.exec(line) || [])[1] || 1);
      const cp = / score cp (-?\d+)/.exec(line);
      const mate = / score mate (-?\d+)/.exec(line);
      const pv = line.split(' pv ')[1].trim().split(/\s+/);
      const prev = lines.get(mpv);
      if (!prev || d >= prev.depth) {
        lines.set(mpv, { multipv: mpv, depth: d, cp: cp ? Number(cp[1]) : null, mate: mate ? Number(mate[1]) : null, pv });
      }
    }
    const ordered = [...lines.values()].sort((a, b) => a.multipv - b.multipv);
    return { best: best.split(/\s+/)[1], lines: ordered, bestmoveLine: best };
  }

  async newGame() {}

  async quit() {}
}

export async function startEngine(opts = {}) {
  const native = opts.native ?? findNativeEngine();
  if (native) {
    try {
      return await new NativeEngine(native, opts).start();
    } catch (err) {
      if (opts.verbose) console.warn('native engine failed, falling back to wasm:', err.message);
    }
  }
  return await new WasmEngine(opts).start();
}
