// Tests for the move explainer: real positions from his own games, plus the few shapes
// that are easy to get wrong (a trade, a mate, a castle, a promotion).
import test from 'node:test';
import assert from 'node:assert/strict';
import { explainMove, explainBest, looksFrom, balance, mateIn } from '../lib/explain.mjs';

// a real blunder: g5 leaves the pawn on e5 for the knight
const blunder = {
  fenBefore: 'rnbqkbnr/pppp2pp/5p2/4p3/8/2N1PN2/PPPP1PPP/R1BQKB1R b KQkq - 0 3',
  san: 'g5',
  uci: 'g7g5',
  label: 'blunder',
  best: { san: 'd5', uci: 'd7d5', cp: 37, pv: ['d7d5', 'c3a4', 'a7a6'] },
  reply: { uci: 'f3e5', san: 'Nxe5' },
  evalAfter: -604,
  drop: 43.6,
};

// a real mistake, nothing lost yet
const mistake = {
  fenBefore: 'rnbqkbnr/pppp2pp/5p2/4p3/8/2N2N2/PPPPPPPP/R1BQKB1R w KQkq - 0 3',
  san: 'e3',
  uci: 'e2e3',
  label: 'mistake',
  best: { san: 'e4', uci: 'e2e4', cp: 119, pv: ['e2e4', 'b8c6', 'f1c4'] },
  reply: { uci: 'd7d5', san: 'd5' },
  evalAfter: -37,
  drop: 14.2,
};

// a real best move, with the engine's line behind it
const best = {
  fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2',
  san: 'Nf3',
  uci: 'g1f3',
  label: 'best',
  best: { san: 'Nf3', uci: 'g1f3', cp: 22, pv: ['g1f3', 'b8c6', 'd2d4'] },
  reply: { uci: 'b8c6', san: 'Nc6' },
  evalAfter: 35,
  drop: 0,
};

// a real good move, not the engine's pick but no worse in practice
const good = {
  fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  san: 'Nc3',
  uci: 'b1c3',
  label: 'good',
  best: { san: 'e4', uci: 'e2e4', cp: 27, pv: ['e2e4', 'e7e5', 'g1f3'] },
  evalAfter: -6,
  drop: 3,
};

// a real puzzle: he played Be2 and left the bishop on g4 hanging for him to take
const missedCapture = {
  fen: 'r2q1rk1/p3pp1p/2pp2p1/n6n/4P1b1/2PB4/P1P2PPP/R1BQK2R w KQ - 0 13',
  played: { san: 'Be2', uci: 'd3e2' },
  best: { uci: 'd1g4', san: 'Qxg4', cp: 0, pv: ['d1g4', 'a5b7', 'e1g1'] },
  tags: ['missed a capture'],
  drop: 42.2,
};

// a real puzzle: the knight goes to e5 with nothing defending it
const hanging = {
  fen: 'r1bq1rk1/ppp1ppbp/3p1np1/nB1P4/4P3/2N2N2/PPP2PPP/R1BQK2R w KQ - 1 8',
  played: { san: 'Ne5', uci: 'f3e5' },
  best: { uci: 'b5d3', san: 'Bd3', cp: 40, pv: ['b5d3', 'f6d7', 'e1g1'] },
  tags: ['hanging piece'],
  drop: 41,
};

// a real puzzle: Rxd3 and mate follows
const walkedIntoMate = {
  fen: 'r1br2k1/1p3p2/p1n4p/2p5/6Pp/NP1N2q1/P7/Q3RK2 b - - 3 26',
  played: { san: 'Rxd3', uci: 'd8d3' },
  best: { uci: 'c8g4', san: 'Bxg4', cp: 9920, pv: ['c8g4', 'e1e4', 'g3d3'] },
  tags: ['walked into mate'],
  drop: 32.1,
};

test('a blunder says what it cost and what to play instead', () => {
  const told = explainMove(blunder);
  assert.match(told.played, /^g5 pushes the pawn to g5/);
  assert.match(told.played, /and he is a pawn down/);
  assert.match(told.text, /Instead, d5 /);
  assert.ok(told.text.endsWith('.'));
});

test('a mistake is told the same way', () => {
  const told = explainMove(mistake);
  assert.match(told.text, /^e3 pushes the pawn to e3\./);
  assert.match(told.text, /Instead, e4 pushes the pawn to e4/);
});

test('the engine move gets its line, and never an "instead"', () => {
  const told = explainMove(best);
  assert.ok(!told.text.includes('Instead'));
  assert.match(told.text, /^Nf3 puts the knight on f3/);
  assert.match(told.text, /after Nc6/);
});

test('a good move is not told off for not being the engine pick', () => {
  const told = explainMove(good);
  assert.ok(!told.text.includes('Instead'));
  assert.match(told.text, /the engine is happy with it/);
});

test('a missed capture points at the capture', () => {
  const told = explainMove(missedCapture);
  assert.match(told.text, /^Be2 puts the bishop on e2\./);
  assert.match(told.text, /Instead, Qxg4 takes the bishop on g4/);
});

test('a hanging piece is named as lost when the reply is not carried along', () => {
  const told = explainMove(hanging);
  assert.match(told.played, /and his own knight is lost/);
  assert.match(told.text, /Instead, Bd3 /);
});

test('a position where mate follows says so', () => {
  const told = explainMove(walkedIntoMate);
  assert.match(told.played, /and he gets mated/);
  assert.match(told.text, /Instead, Bxg4 takes the pawn on g4/);
  assert.match(told.text, /mate/);
});

test('a mate score after his move reads as mate, not as material', () => {
  const told = explainMove({ ...blunder, evalAfter: -9990, reply: null });
  assert.match(told.played, /he gets mated/);
});

test('a capture that wins a piece is not called a loss when a pawn comes back', () => {
  // white takes a knight on f6 and black recaptures the pawn: the exchange is in his favour
  const told = explainMove({
    fen: '4k3/6p1/5n2/4P3/8/8/8/4K3 w - - 0 1',
    san: 'exf6',
    uci: 'e5f6',
    label: 'blunder',
    reply: { san: 'gxf6', uci: 'g7f6' },
    drop: 25,
    best: { uci: 'e1d1', san: 'Kd1', cp: 0, pv: ['e1d1'] },
  });
  assert.match(told.played, /takes the knight on f6/);
  assert.ok(!/down|wins the/.test(told.played), told.played);
});

test('an undefended piece taken by the reply is named with the reply', () => {
  const told = explainMove({
    fen: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1',
    san: 'Ne5',
    uci: 'f3e5',
    label: 'blunder',
    reply: { san: 'dxe5', uci: 'd6e5' },
    drop: 30,
    best: { uci: 'f3d4', san: 'Nd4', cp: 0, pv: ['f3d4'] },
  });
  assert.match(told.played, /, but dxe5 wins the knight/);
});

test('castling, promotion and en passant read as themselves', () => {
  const castle = explainMove({
    fen: 'r3k2r/pppq1ppp/2npbn2/4p3/4P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1',
    san: 'O-O',
    uci: 'e1g1',
    label: 'good',
    best: { uci: 'e1g1', san: 'O-O', cp: 20, pv: ['e1g1'] },
  });
  assert.match(castle.text, /^O-O castles short/);

  const promo = explainMove({
    fen: '8/P7/8/8/8/8/8/K6k w - - 0 1',
    san: 'a8=Q+',
    uci: 'a7a8q',
    label: 'best',
    best: { uci: 'a7a8q', san: 'a8=Q+', cp: 900, pv: ['a7a8q'] },
  });
  assert.match(promo.text, /promotes to a queen with check/);

  const ep = explainMove({
    fen: '8/8/8/3pP3/8/8/8/K6k w - d6 0 1',
    san: 'exd6',
    uci: 'e5d6',
    label: 'best',
    best: { uci: 'e5d6', san: 'exd6', cp: 30, pv: ['e5d6'] },
  });
  assert.match(ep.text, /takes the pawn on d6/);
});

test('a mate in the engine line is promised only when it is a mate for him', () => {
  const opening = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const mine = explainMove({
    fen: opening,
    san: 'e4',
    uci: 'e2e4',
    label: 'best',
    best: { uci: 'e2e4', san: 'e4', cp: 9990, pv: ['e2e4', 'e7e5', 'd1h5'] },
  });
  assert.match(mine.text, /and mate in 1/);

  const theirs = explainMove({
    fen: opening,
    san: 'e4',
    uci: 'e2e4',
    label: 'best',
    best: { uci: 'e2e4', san: 'e4', cp: -9990, pv: ['e2e4', 'e7e5', 'd1h5'] },
  });
  assert.ok(!/mate/.test(theirs.text), theirs.text);
});

test('nothing to explain comes back empty rather than as filler', () => {
  assert.equal(explainMove({}), null);
  assert.equal(explainMove({ fen: 'not a fen', san: 'e4', uci: 'e2e4' }), null);
  assert.equal(explainBest({ fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }), null);
});

test('the same position always reads the same way', () => {
  const once = explainMove(blunder).text;
  const twice = explainMove({ ...blunder }).text;
  assert.equal(once, twice);
  assert.ok(once.length > 20);
});

test('the helpers agree with the board', () => {
  assert.equal(balance('4k3/8/8/8/8/8/8/4K3 w - - 0 1'), 0);
  assert.equal(balance('4k3/8/8/8/8/8/8/QQ2K3 w - - 0 1'), 18);
  assert.equal(mateIn(9920), 8);
  assert.equal(mateIn(-9990), 1);
  assert.equal(mateIn(35), null);
  const line = looksFrom('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['e1e2'], 1);
  assert.equal(line.length, 1);
  assert.equal(line[0].san, 'Ke2');
});
