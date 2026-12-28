// Tests for the drill: which bucket a puzzle lands in, and when it comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUCKETS,
  bucketOf,
  bucketSummary,
  drillView,
  emptyEntry,
  emptyState,
  entryFor,
  isDue,
  nextEntry,
  queue,
  record,
} from '../lib/drill.mjs';

const now = new Date('2026-12-28T20:00:00.000Z');
const days = (n) => new Date(now.getTime() + n * 24 * 60 * 60 * 1000);
const puzzle = (id, tags, drop = 20) => ({ id, tags, drop, fen: '8/8/8/8/8/8/8/K6k w - - 0 1' });

test('every tag the report can produce lands in one of the five buckets', () => {
  assert.equal(bucketOf(['missed a capture']), 'missed capture');
  assert.equal(bucketOf(['hanging piece']), 'hanging piece');
  assert.equal(bucketOf(['dropped a pawn']), 'dropped material');
  assert.equal(bucketOf(['lost an exchange or piece to a tactic']), 'dropped material');
  assert.equal(bucketOf(['walked into mate']), 'king safety');
  assert.equal(bucketOf(['early queen']), 'positional slip');
  assert.equal(bucketOf(['positional slip']), 'positional slip');
});

test('a puzzle with no usable tag is a positional slip', () => {
  assert.equal(bucketOf([]), 'positional slip');
  assert.equal(bucketOf(['time trouble']), 'positional slip');
  assert.equal(bucketOf(undefined), 'positional slip');
});

test('the bigger error wins when a puzzle carries two tags', () => {
  assert.equal(bucketOf(['hanging piece', 'missed a capture']), 'hanging piece');
  assert.equal(bucketOf(['dropped a pawn', 'missed a capture']), 'dropped material');
  assert.equal(bucketOf(['walked into mate', 'hanging piece']), 'king safety');
});

test('a new puzzle has no attempt and is due at once', () => {
  const entry = emptyEntry();
  assert.equal(entry.attempts, 0);
  assert.equal(entry.weight, 1);
  assert.equal(isDue(entry, now), true);
});

test('a correct answer pushes the due date out and lowers the weight', () => {
  const first = nextEntry(emptyEntry(), true, now);
  assert.equal(first.attempts, 1);
  assert.equal(first.successes, 1);
  assert.equal(first.streak, 1);
  assert.ok(first.weight < 1, 'weight should drop below 1');
  assert.equal(isDue(first, now), false, 'not due straight away');
  assert.equal(isDue(first, days(0.5)), false);
  assert.equal(isDue(first, days(1)), true, 'back the next day');

  const second = nextEntry(first, true, days(1));
  assert.equal(second.streak, 2);
  assert.equal(isDue(second, days(3.9)), false, 'a second clean answer waits longer');
  assert.equal(isDue(second, days(4)), true, 'three days after the second clean answer');
});

test('a miss brings the puzzle back at once and raises the weight', () => {
  const entry = nextEntry(emptyEntry(), false, now);
  assert.equal(entry.attempts, 1);
  assert.equal(entry.successes, 0);
  assert.equal(entry.streak, 0);
  assert.ok(entry.weight > 1, 'weight should rise above 1');
  assert.equal(isDue(entry, now), true);
});

test('a miss resets the run, so the wait starts short again', () => {
  let entry = nextEntry(emptyEntry(), true, now);
  entry = nextEntry(entry, true, days(1));
  assert.equal(entry.streak, 2);
  entry = nextEntry(entry, false, days(3));
  assert.equal(entry.streak, 0);
  assert.equal(isDue(entry, days(3)), true);
  const next = nextEntry(entry, true, days(3));
  assert.equal(next.streak, 1);
  assert.equal(isDue(next, days(4)), true);
});

test('the weight stays inside its limits however often he answers', () => {
  let entry = emptyEntry();
  for (let i = 0; i < 12; i++) entry = nextEntry(entry, false, now);
  assert.ok(entry.weight <= 5, 'a miss cannot pile up past 5');
  for (let i = 0; i < 40; i++) entry = nextEntry(entry, true, now);
  assert.ok(entry.weight >= 0.15, 'a clean puzzle keeps some weight');
});

test('recording an answer leaves the old state alone', () => {
  const state = emptyState();
  const after = record(state, 'p1', true, now);
  assert.deepEqual(state.puzzles, {}, 'the state it was given is untouched');
  assert.equal(after.puzzles.p1.attempts, 1);
  assert.equal(entryFor(after, 'p1').successes, 1);
  assert.equal(entryFor(after, 'never-seen').attempts, 0);
});

test('a failed puzzle is in the queue, a passed one is not', () => {
  const puzzles = [puzzle('a', ['hanging piece']), puzzle('b', ['missed a capture'])];
  const after = record(record(emptyState(), 'a', false, now), 'b', true, now);
  const ids = queue(puzzles, after, now).map((r) => r.id);
  assert.ok(ids.includes('a'), 'the miss comes back');
  assert.ok(!ids.includes('b'), 'the clean answer waits');
  assert.equal(queue(puzzles, after, now).find((r) => r.id === 'a').review, true);
});

test('reviews come before new material, and the heavy bucket leads', () => {
  const puzzles = [puzzle('new-miss', ['missed a capture'], 5), puzzle('failed', ['hanging piece'], 10), puzzle('clean', ['dropped a pawn'], 99)];
  let state = record(emptyState(), 'failed', false, now);
  state = record(state, 'clean', true, now);
  const order = queue(puzzles, state, now).map((r) => r.id);
  assert.deepEqual(order, ['failed', 'new-miss'], 'the review first, then the new one, and the clean one is gone');
});

test('a bucket he keeps missing outranks one he is clean in', () => {
  const puzzles = [puzzle('slip-1', ['positional slip']), puzzle('slip-2', ['positional slip']), puzzle('mate-1', ['walked into mate'])];
  let state = emptyState();
  for (const id of ['slip-1', 'slip-2']) state = record(state, id, true, now);
  const order = queue(puzzles, state, now).map((r) => r.id);
  assert.equal(order[0], 'mate-1', 'the untouched heavy bucket comes first');
});

test('the bucket summary counts attempts, successes and what is left', () => {
  const puzzles = [puzzle('h1', ['hanging piece']), puzzle('h2', ['hanging piece']), puzzle('m1', ['missed a capture'])];
  let state = record(emptyState(), 'h1', false, now);
  state = record(state, 'h1', true, now);
  const rows = bucketSummary(puzzles, state, now);
  const hanging = rows.find((r) => r.bucket === 'hanging piece');
  assert.equal(hanging.puzzles, 2);
  assert.equal(hanging.fresh, 1);
  assert.equal(hanging.attempts, 2);
  assert.equal(hanging.successes, 1);
  assert.equal(hanging.rate, 50);
  const capture = rows.find((r) => r.bucket === 'missed capture');
  assert.equal(capture.rate, null, 'nothing tried yet reads as no rate');
  assert.equal(capture.fresh, 1);
  assert.equal(rows.length, BUCKETS.length);
});

test('with no puzzles the drill still answers, with every bucket at zero', () => {
  const view = drillView([], emptyState(), now);
  assert.equal(view.total, 0);
  assert.deepEqual(view.queue, []);
  assert.equal(view.nextDue, null);
  assert.equal(view.buckets.length, BUCKETS.length);
  assert.ok(view.buckets.every((b) => b.puzzles === 0 && b.rate === null));
});

test('the next due date is the soonest one still waiting', () => {
  const puzzles = [puzzle('a', ['hanging piece']), puzzle('b', ['missed a capture'])];
  let state = record(emptyState(), 'a', true, now);
  state = record(state, 'b', true, now);
  const view = drillView(puzzles, state, now);
  assert.deepEqual(view.queue, []);
  assert.equal(view.nextDue, days(1).toISOString());
  assert.equal(isDue(entryFor(state, 'a'), days(1)), true);
});
