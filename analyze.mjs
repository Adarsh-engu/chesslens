// Grade every rapid game with stockfish. Safe to run again: it continues where it stopped.
import { readFile } from 'node:fs/promises';
import { evaluateGames, deepen, loadStore } from './lib/evaluate.mjs';
import { buildAnalysis } from './lib/grade-games.mjs';
import { buildReport } from './lib/report.mjs';

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) args.set(a.slice(2), process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : 'true');
}

const depth = Number(args.get('depth') || 14);
const deepDepth = Number(args.get('deep-depth') || 20);
const multipv = Number(args.get('multipv') || 2);
const budget = Number(args.get('deadline') || 100) * 1000;
const deadline = Date.now() + budget;
const evalsFile = 'data/evals.json';
const gamesFile = 'data/games.json';

const store = JSON.parse(await readFile(gamesFile, 'utf8'));
const me = store.username;

console.log(`main pass: depth ${depth}, multipv ${multipv}, ${(budget / 1000).toFixed(0)}s budget`);
const main = await evaluateGames({ gamesFile, outFile: evalsFile, me, depth, deepDepth, multipv, deadline });
const state = main.state;
const total = Object.values(state.games).length;
const done = Object.values(state.games).filter((g) => g.done).length;
const positions = Object.values(state.games).reduce((n, g) => n + Object.keys(g.positions || {}).length, 0);
console.log(`main pass: ${done}/${total} games, ${positions} positions`);

if (!main.finished) {
  console.log('not finished yet - run analyze.mjs again to continue');
  process.exit(0);
}

if (!args.has('deep')) {
  const analysis = await buildAnalysis({ evalsFile, gamesFile, outFile: 'data/analysis.json' });
  await buildReport({});
  const avg = analysis.games.reduce((s, g) => s + g.accuracy, 0) / analysis.games.length;
  console.log(`graded ${analysis.games.length} games at depth ${depth}, mean accuracy ${avg.toFixed(1)}`);
  console.log('deep pass skipped, run with --deep to re-check the positions that decide the grades');
  process.exit(0);
}

console.log(`deep pass: depth ${deepDepth}`);
const deep = await deepen({ outFile: evalsFile, depth, deepDepth, multipv: 3, deadline });
const after = await loadStore(evalsFile);
const deepDone = Object.values(after.games).filter((g) => g.deepDone).length;
const deepPositions = Object.values(after.games).reduce((n, g) => n + Object.keys(g.deep || {}).length, 0);
console.log(`deep pass: ${deepDone}/${total} games, ${deepPositions} positions`);

if (!deep.finished) {
  console.log('deep pass not finished - run analyze.mjs again to continue');
  process.exit(0);
}

const analysis = await buildAnalysis({ evalsFile, gamesFile, outFile: 'data/analysis.json' });
await buildReport({});
const avg = analysis.games.reduce((s, g) => s + g.accuracy, 0) / analysis.games.length;
console.log(`graded ${analysis.games.length} games, mean accuracy ${avg.toFixed(1)} -> data/analysis.json`);
