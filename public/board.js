// SVG board renderer for the browser. Pieces are the cburnett set in /pieces.
const NAMES = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
const pieces = {};
const FILES = 'abcdefgh';

export async function loadPieces() {
  await Promise.all(
    NAMES.map(async (n) => {
      const text = await fetch(`/pieces/${n}.svg`).then((r) => r.text());
      pieces[n] = text.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    })
  );
}

export function boardSvg(fen, opts = {}) {
  const size = opts.size || 480;
  const sq = size / 8;
  const m = Math.round(size * 0.035);
  const total = size + m * 2;
  const light = '#e9dcc6';
  const dark = '#a87a5b';
  const flip = Boolean(opts.flip);
  const rows = fen.split(' ')[0].split('/');
  const hl = new Set(opts.highlight || []);
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${total}" height="${total}">`;
  out += `<rect width="${total}" height="${total}" fill="none"/>`;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const file = flip ? 7 - f : f;
      const rank = flip ? r : 7 - r;
      const isLight = (file + rank) % 2 === 1;
      out += `<rect x="${m + f * sq}" y="${m + r * sq}" width="${sq}" height="${sq}" fill="${isLight ? light : dark}"/>`;
      const square = FILES[file] + (rank + 1);
      if (hl.has(square)) out += `<rect x="${m + f * sq}" y="${m + r * sq}" width="${sq}" height="${sq}" fill="#f2c14e" opacity="0.42"/>`;
    }
  }
  const label = 'font-family="ui-sans-serif,system-ui,sans-serif" font-size="' + (m * 0.62).toFixed(1) + '" fill="#8b7d6d" text-anchor="middle"';
  for (let f = 0; f < 8; f++) {
    const file = flip ? 7 - f : f;
    out += `<text x="${m + f * sq + sq / 2}" y="${m + size + m * 0.72}" ${label}>${FILES[file]}</text>`;
  }
  for (let r = 0; r < 8; r++) {
    const rank = flip ? r : 7 - r;
    out += `<text x="${m * 0.5}" y="${m + r * sq + sq / 2 + m * 0.22}" ${label}>${rank + 1}</text>`;
  }
  for (let r = 0; r < 8; r++) {
    let file = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { file += Number(ch); continue; }
      const name = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      const rank = 7 - r;
      const df = flip ? 7 - file : file;
      const dr = flip ? 7 - r : r;
      out += `<g transform="translate(${m + df * sq + sq * 0.04},${m + dr * sq + sq * 0.04}) scale(${(sq * 0.92) / 45})">${pieces[name] || ''}</g>`;
      file++;
    }
  }
  if (opts.arrow) {
    const pt = (s) => {
      const f = FILES.indexOf(s[0]);
      const rk = Number(s[1]) - 1;
      return [ m + (flip ? 7 - f : f) * sq + sq / 2, m + (flip ? rk : 7 - rk) * sq + sq / 2 ];
    };
    const [x1, y1] = pt(opts.arrow[0]);
    const [x2, y2] = pt(opts.arrow[1]);
    out += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#3fae6a" stroke-width="${sq * 0.13}" stroke-linecap="round" opacity="0.85"/>`;
    out += `<circle cx="${x2}" cy="${y2}" r="${sq * 0.1}" fill="#3fae6a" opacity="0.9"/>`;
  }
  out += '</svg>';
  return out;
}

export const FILES_LIST = FILES;
