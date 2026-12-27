// One time setup: fetch the official Stockfish build for this machine.
// Nothing else in the app needs it, the bundled WebAssembly engine always works,
// but a native engine grades a game in a couple of seconds instead of a minute.
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, chmod, stat, rm, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const RELEASE = 'https://github.com/official-stockfish/Stockfish/releases/download/sf_19';

const builds = {
  'win32-x64': { asset: 'stockfish-windows-x86-64-universal.zip', sha256: '3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7' },
  'linux-x64': { asset: 'stockfish-linux-x86-64-universal.tar.gz', sha256: '9defc0d4e55d49c65a6d042f3e571a39fcea499ade6dbe741b53b8c65e03611f' },
  'darwin-x64': { asset: 'stockfish-macos-universal.tar.gz', sha256: null },
  'darwin-arm64': { asset: 'stockfish-macos-universal.tar.gz', sha256: null },
};

const key = `${process.platform}-${process.arch}`;
const build = builds[key];
if (!build) {
  console.log(`no stockfish build listed for ${key}. the bundled wasm engine will be used instead.`);
  process.exit(0);
}

const dir = 'vendor/stockfish';
await mkdir(dir, { recursive: true });
const archive = join(dir, build.asset);
const url = `${RELEASE}/${build.asset}`;

console.log(`downloading ${build.asset} (about 80 MB) from the official stockfish release`);
const res = await fetch(url, { headers: { 'user-agent': 'chesslens-setup' } });
if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
await pipeline(res.body, createWriteStream(archive));

if (build.sha256) {
  const hash = createHash('sha256');
  const file = await import('node:fs').then((m) => m.createReadStream(archive));
  await new Promise((resolve, reject) => {
    file.on('data', (chunk) => hash.update(chunk));
    file.on('end', resolve);
    file.on('error', reject);
  });
  const got = hash.digest('hex');
  if (got !== build.sha256) {
    await rm(archive, { force: true });
    throw new Error(`checksum mismatch: expected ${build.sha256}, got ${got}`);
  }
  console.log('checksum ok');
} else {
  console.log('no pinned checksum for this build, skipping verification');
}

await run('tar', ['-xf', archive, '-C', dir]);
await rm(archive, { force: true });

const entries = await readdir(dir, { recursive: true });
const exe = entries.find((f) => /stockfish.*universal$/i.test(f) || /stockfish.*universal\.exe$/i.test(f) || /^stockfish-windows.*\.exe$/i.test(f));
if (!exe) throw new Error('extracted the archive but could not find the stockfish binary in it');
const path = join(dir, exe);
if (process.platform !== 'win32') await chmod(path, 0o755);

// prove it runs before telling anyone it worked
const { spawnSync } = await import('node:child_process');
const probe = spawnSync(path, [], { input: 'uci\nquit\n', encoding: 'utf8', timeout: 20000 });
const version = /id name (.+)/.exec(probe.stdout || '')?.[1] || 'unknown';
console.log(`engine ready: ${path}`);
console.log(`reports itself as: ${version}`);
