// A tiny SVG board renderer: no dependencies, works in the browser and in print.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/pieces/', import.meta.url));
const cache = new Map();

function pieceSvg(name) {
  if (!cache.has(name)) {
    const raw = readFileSync(dir + name + '.svg', 'utf8');
    cache.set(name, raw.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, ''));
  }
  return cache.get(name);
}

const FILES = 'abcdefgh';

export function boardSvg(fen, opts = {}) {
  const size = opts.size || 400;
  const sq = size / 8;
  const m = Math.round(size * 0.035);
  const total = size + m * 2;
  const light = opts.light || '#eadfc8';
  const dark = opts.dark || '#a87a5b';
  const flipped = opts.flip || false;
  const board = fen.split(' ')[0];
  const rows = board.split('/');

  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}" class="board-svg">`;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const file = flipped ? 7 - f : f;
      const rank = flipped ? r : 7 - r;
      const x = f * sq;
      const y = r * sq;
      const isLight = (file + rank) % 2 === 1;
      out += `<rect x="${m + x}" y="${m + y}" width="${sq}" height="${sq}" fill="${isLight ? light : dark}"/>`;
      const square = FILES[file] + (rank + 1);
      if (opts.highlight?.includes(square)) {
        out += `<rect x="${m + x}" y="${m + y}" width="${sq}" height="${sq}" fill="#f2c14e" opacity="0.45"/>`;
      }
    }
  }
  // coordinates
  if (opts.coords !== false) {
    const label = `font-family="ui-sans-serif,system-ui,sans-serif" font-size="${(m * 0.62).toFixed(1)}" fill="#8b7d6d" text-anchor="middle"`;
    for (let f = 0; f < 8; f++) {
      const file = flipped ? 7 - f : f;
      out += `<text x="${m + f * sq + sq / 2}" y="${m + size + m * 0.72}" ${label}>${FILES[file]}</text>`;
    }
    for (let r = 0; r < 8; r++) {
      const rank = flipped ? r : 7 - r;
      out += `<text x="${m * 0.5}" y="${m + r * sq + sq / 2 + m * 0.22}" ${label}>${rank + 1}</text>`;
    }
  }
  // pieces
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) {
        file += Number(ch);
        continue;
      }
      const name = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      const rank = 7 - r;
      const df = flipped ? 7 - file : file;
      const dr = flipped ? 7 - r : r;
      const x = df * sq;
      const y = dr * sq;
      out += `<g transform="translate(${m + x + sq * 0.04},${m + y + sq * 0.04}) scale(${(sq * 0.92) / 45})">${pieceSvg(name)}</g>`;
      file++;
    }
  }
  if (opts.arrow && opts.arrow.length === 2) {
    const [from, to] = opts.arrow;
    const pt = (s) => {
      const f = FILES.indexOf(s[0]);
      const rk = Number(s[1]) - 1;
      const df = flipped ? 7 - f : f;
      const dr = flipped ? rk : 7 - rk;
      return [df * sq + sq / 2, dr * sq + sq / 2];
    };
    const [x1, y1] = pt(from);
    const [x2, y2] = pt(to);
    out += `<line x1="${m + x1}" y1="${m + y1}" x2="${m + x2}" y2="${m + y2}" stroke="#3fae6a" stroke-width="${sq * 0.14}" stroke-linecap="round" opacity="0.85"/>`;
    out += `<circle cx="${m + x2}" cy="${m + y2}" r="${sq * 0.11}" fill="#3fae6a" opacity="0.9"/>`;
  }
  out += '</svg>';
  return out;
}
