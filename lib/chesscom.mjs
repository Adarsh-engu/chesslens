// chess.com published API. public data only, no auth, no scraping.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const UA = 'chesslens/0.1 (local personal analysis; adarsh7147@gmail.com)';
const API = 'https://api.chess.com/pub';
const CACHE = new URL('../data/cache/', import.meta.url).pathname;

let lastCall = 0;

async function politeFetch(url, { cacheKey, maxAgeHours = 12 } = {}) {
  if (cacheKey) {
    const file = join(CACHE, cacheKey);
    try {
      const cached = JSON.parse(await readFile(file, 'utf8'));
      const ageHours = (Date.now() - cached.fetchedAt) / 36e5;
      if (ageHours < maxAgeHours) return cached.body;
    } catch {}
  }

  const wait = Math.max(0, 1200 - (Date.now() - lastCall));
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    const body = await res.json();
    if (cacheKey) {
      await mkdir(CACHE, { recursive: true });
      await writeFile(join(CACHE, cacheKey), JSON.stringify({ fetchedAt: Date.now(), body }));
    }
    return body;
  }
  throw new Error(`gave up on ${url}`);
}

export async function player(username) {
  return politeFetch(`${API}/player/${username.toLowerCase()}`, { cacheKey: 'player.json' });
}

export async function stats(username) {
  return politeFetch(`${API}/player/${username.toLowerCase()}/stats`, { cacheKey: 'stats.json' });
}

export async function archives(username) {
  const body = await politeFetch(`${API}/player/${username.toLowerCase()}/games/archives`, {
    cacheKey: 'archives.json',
  });
  return body.archives || [];
}

export async function monthlyGames(archiveUrl) {
  const m = /games\/(\d{4})\/(\d{2})$/.exec(archiveUrl);
  const key = m ? `games-${m[1]}-${m[2]}.json` : null;
  const body = await politeFetch(archiveUrl, { cacheKey: key, maxAgeHours: 6 });
  return body.games || [];
}

function openingFromHeaders(pgn) {
  const ecoUrl = /\[ECOUrl "([^"]*)"\]/.exec(pgn)?.[1] || '';
  const eco = /\[ECO "([^"]*)"\]/.exec(pgn)?.[1] || '';
  const slug = ecoUrl.split('/openings/')[1] || '';
  const name = slug ? slug.replace(/-/g, ' ').replace(/\s(\d)/g, ' $1') : '';
  return { eco, ecoUrl, name: name || 'Unknown opening' };
}

/** Normalise a chess.com game object into the shape the rest of the tool uses. */
export function normalise(g) {
  const pgn = g.pgn || '';
  const white = g.white || {};
  const black = g.black || {};
  const opening = openingFromHeaders(pgn);
  const timeControl = g.time_control || '';
  return {
    id: g.uuid,
    url: g.url,
    pgn,
    rated: g.rated,
    rules: g.rules,
    timeClass: g.time_class,
    timeControl,
    endTime: g.end_time,
    white: { username: white.username, rating: white.rating, result: white.result },
    black: { username: black.username, rating: black.rating, result: black.result },
    eco: opening.eco,
    ecoUrl: opening.ecoUrl,
    opening: opening.name,
    accuracies: g.accuracies || null,
  };
}

export async function collectGames(username, { months = 0 } = {}) {
  const list = await archives(username);
  const wanted = months > 0 ? list.slice(-months) : list;
  const games = [];
  for (const url of wanted) {
    const batch = await monthlyGames(url);
    for (const g of batch) games.push(normalise(g));
  }
  games.sort((a, b) => a.endTime - b.endTime);
  return { games, archives: wanted };
}
