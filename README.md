# chesslens

Local analysis for one chess.com account. It pulls your public games, grades every
move with Stockfish, builds a report of where the rating is actually going, and turns
your own blunders into puzzles you can drill.

No accounts, no paid services, no dependencies to install. Everything runs on your
machine and nothing is uploaded anywhere.

![the profile page](docs/screenshot-profile.png)

## Quick start

```bash
npm start
```

That opens `http://localhost:4321`. The first time, press **Refresh games** to pull your
history, then **Analyse** to grade it. A game takes a few seconds with a native engine.

For the fast engine (recommended once):

```bash
npm run setup     # downloads the official Stockfish 19 build, about 80 MB, once
```

## What it does

1. **Pull.** Reads the public chess.com API (player, stats, monthly archives) with a
   polite user agent and a 1.2s gap between calls. Results are cached in `data/cache/`.
2. **Grade.** Replays every game and searches every position with Stockfish: depth 14
   everywhere, depth 20 on the positions around a move that changed the assessment.
   Each move gets an evaluation before and after, and a grade.
3. **Report.** Accuracy per game and overall, blunders and mistakes by phase, results by
   colour, by opponent strength and by opening, mistake patterns, endgame outcomes.
4. **Train.** Every blunder becomes a puzzle from the position just before it. Find the
   better move, then see the engine's line.

## How the grades work

A move is graded on the win probability it gives up, not on raw centipawns, so a slip in
an already lost position is not called a blunder:

| grade | win probability given up |
| --- | --- |
| best | 0-2% |
| good | to 5% |
| inaccuracy | to 10% |
| mistake | to 20% |
| blunder | more than 20% |

Accuracy uses the lichess formula on win probability, averaged with lichess's weights so
the moves that swung the game count for more. On the six games chess.com had graded
itself, these numbers land within about four points of chess.com's own.

Phases: opening is the first ten moves, endgame starts when the pieces left on the board
are worth 13 points or less, middlegame is everything else.

## The engine

The app uses the strongest engine it can find, in this order:

1. `$STOCKFISH`, if you point it at a binary.
2. A native build in `vendor/stockfish/`, which is what `npm run setup` puts there. It
   downloads the official **Stockfish 19** universal build for your OS from the official
   Stockfish GitHub releases, checks its SHA-256 against the published digest, unpacks it,
   and confirms it reports its own version before saying it worked. The folder is
   gitignored, so the binary is never committed.
3. The bundled WebAssembly engine in `engine/wasm/` (Stockfish 11, classical evaluation),
   which needs nothing installed but is slower and a little weaker. It is always there as
   a fallback, so the app runs with no setup and no internet.

Engine settings are deliberately modest for an 8 GB laptop: 2 threads and 256 MB hash.
Change them with environment variables:

```bash
CHESSLENS_THREADS=4 CHESSLENS_HASH=512 npm start
```

## Command line

```bash
node fetch-games.mjs [username]      # pull the history into data/games.json
node analyze.mjs                     # grade everything, resumable
node analyze.mjs --depth 18          # deeper first pass
node pdf/build.mjs                   # rebuild the PDF case study from the analysis
```

`analyze.mjs` is safe to stop and re-run: it continues where it left off and never
re-grades a position it already has. `--deadline 100` caps a run at 100 seconds.

## Files

```
data/games.json      every game pulled from chess.com
data/evals.json      raw engine output per position (the expensive part, gitignored)
data/analysis.json   graded moves, per game
data/report.json     the aggregate numbers
pdf/case-study.pdf   the written case study, generated from the above
```

## Layout

```
server.mjs           zero dependency server, chess.com proxy, analysis runner
lib/chesscom.mjs     the public API client
lib/pgn.mjs          PGN to positions
lib/engine.mjs       UCI wrapper, native or WebAssembly
lib/grade.mjs        win probability, accuracy, grading rules
lib/evaluate.mjs     the two analysis passes, resumable
lib/grade-games.mjs  raw evals to graded moves
lib/report.mjs       the aggregate report
lib/board.mjs        SVG board renderer
public/              the app
pdf/build.mjs        the case study generator
```

## Licence

The app's own code is not licensed for reuse yet; it is here to read. Three other things
ship in this repo and each keeps its own licence.

**Stockfish is GPLv3.** That covers both the native build `npm run setup` downloads and the
WebAssembly build committed in `engine/wasm/`. The full licence text is in
`engine/wasm/GPL.txt`. Corresponding source is at
[official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish) for the
native engine, and at [niklasf/stockfish.wasm](https://github.com/niklasf/stockfish.wasm)
for the WebAssembly build, which Niklas Fiekas compiled with Emscripten. The engine runs as
a separate process or a separate worker script, so the app's own files do not link against
it; if you redistribute this repo, ship the GPL text and a pointer to that source with it.

**chess.js is BSD 2-clause.** The notice is in `vendor/chess.js.LICENSE`.

**The piece images are CC BY-SA 3.0**, the cburnett set by Colin M.L. Burnett.

## Credits

Stockfish is GPLv3, chess.js is BSD, the piece images are the cburnett set by Colin M.L.
Burnett (CC BY-SA 3.0). The grading thresholds and the accuracy formula follow lichess's
published approach.
