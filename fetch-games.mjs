// Pull the public game history for one chess.com account into data/games.json
import { writeFile, mkdir } from 'node:fs/promises';
import { collectGames, player, stats } from './lib/chesscom.mjs';

const username = process.argv[2] || process.env.CHESSCOM_USER || 'adarsh7147';

const me = await player(username);
const s = await stats(username);
const { games, archives } = await collectGames(username);

await mkdir('data', { recursive: true });
await writeFile(
  'data/games.json',
  JSON.stringify({ username, player: me, stats: s, fetchedAt: new Date().toISOString(), archives, games }, null, 1)
);

const byClass = {};
for (const g of games) byClass[g.timeClass] = (byClass[g.timeClass] || 0) + 1;
console.log(`${games.length} games for ${username}`, byClass);
