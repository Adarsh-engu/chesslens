// Turning the blunder puzzles into a drill. Each puzzle goes in one bucket, by the
// tags the report already put on it, and carries a due date and a weight, so a
// bucket he keeps missing comes back and a clean one fades out of the way.

/** the five buckets, in the order the panel shows them */
export const BUCKETS = ['missed capture', 'hanging piece', 'dropped material', 'king safety', 'positional slip'];

/**
 * classifyError in lib/report.mjs already tags every error from the position and
 * the engine's reply. This only maps those tags onto the five buckets, and the
 * order is the precedence: a mate or a piece left hanging says more about the
 * habit than a loose pawn in the same move. No engine pass is needed for any of it.
 */
const TAG_BUCKET = [
  ['walked into mate', 'king safety'],
  ['hanging piece', 'hanging piece'],
  ['lost an exchange or piece to a tactic', 'dropped material'],
  ['dropped a pawn', 'dropped material'],
  ['missed a capture', 'missed capture'],
  ['early queen', 'positional slip'],
];

export function bucketOf(tags = []) {
  for (const [tag, bucket] of TAG_BUCKET) if (tags.includes(tag)) return bucket;
  return 'positional slip';
}

const DAY = 24 * 60 * 60 * 1000;
/** days to wait after a correct answer, by how many he has got in a row */
const WAIT_DAYS = [1, 3, 7, 16, 35, 75];
const WEIGHT_UP = 1.8; // a miss makes a puzzle come back sooner and more often
const WEIGHT_DOWN = 0.6; // a clean answer lets it fade
const WEIGHT_MIN = 0.15;
const WEIGHT_MAX = 5;
const round2 = (x) => Math.round(x * 100) / 100;

export const emptyEntry = () => ({ attempts: 0, successes: 0, streak: 0, weight: 1, due: null, lastAt: null });
export const emptyState = () => ({ version: 1, puzzles: {} });

export function entryFor(state, id) {
  return { ...emptyEntry(), ...(state?.puzzles?.[id] || {}) };
}

/** a new puzzle is due at once; a miss is due at once too, a hit waits */
export function nextEntry(entry, ok, now = new Date()) {
  const streak = ok ? entry.streak + 1 : 0;
  const weight = ok
    ? Math.max(WEIGHT_MIN, entry.weight * WEIGHT_DOWN)
    : Math.min(WEIGHT_MAX, entry.weight * WEIGHT_UP);
  const wait = ok ? WAIT_DAYS[Math.min(streak, WAIT_DAYS.length) - 1] : 0;
  return {
    attempts: entry.attempts + 1,
    successes: entry.successes + (ok ? 1 : 0),
    streak,
    weight: round2(weight),
    due: new Date(now.getTime() + wait * DAY).toISOString(),
    lastAt: now.toISOString(),
  };
}

/** the whole state after one answer, so the server only has to write what it gets back */
export function record(state, id, ok, now = new Date()) {
  const puzzles = { ...(state?.puzzles || {}) };
  puzzles[id] = nextEntry(entryFor(state, id), ok, now);
  return { version: 1, puzzles };
}

export const isDue = (entry, now = new Date()) => !entry.due || Date.parse(entry.due) <= now.getTime();

/** how heavy each bucket is right now; above 1 means he is still missing these */
export function bucketWeights(puzzles, state) {
  const acc = new Map(BUCKETS.map((b) => [b, { sum: 0, n: 0 }]));
  for (const p of puzzles) {
    const row = acc.get(bucketOf(p.tags));
    row.sum += entryFor(state, p.id).weight;
    row.n += 1;
  }
  return new Map([...acc].map(([b, r]) => [b, r.n ? r.sum / r.n : 1]));
}

export function bucketSummary(puzzles, state, now = new Date()) {
  const weights = bucketWeights(puzzles, state);
  return BUCKETS.map((bucket) => {
    const entries = puzzles.filter((p) => bucketOf(p.tags) === bucket).map((p) => entryFor(state, p.id));
    const attempts = entries.reduce((a, e) => a + e.attempts, 0);
    const successes = entries.reduce((a, e) => a + e.successes, 0);
    return {
      bucket,
      puzzles: entries.length,
      fresh: entries.filter((e) => e.attempts === 0).length,
      due: entries.filter((e) => e.attempts > 0 && isDue(e, now)).length,
      attempts,
      successes,
      rate: attempts ? Math.round((successes / attempts) * 100) : null,
      weight: round2(weights.get(bucket)),
    };
  });
}

/**
 * What to serve next. Reviews come before new material, heaviest bucket first, so
 * the drills he keeps failing lead the session. Anything he just got right is out
 * of the list until its due date.
 */
export function queue(puzzles, state, now = new Date()) {
  const weights = bucketWeights(puzzles, state);
  const rows = puzzles.map((p) => {
    const bucket = bucketOf(p.tags);
    const entry = entryFor(state, p.id);
    return { id: p.id, bucket, entry, weight: entry.weight, bucketWeight: weights.get(bucket), drop: p.drop ?? 0 };
  });
  const review = rows
    .filter((r) => r.entry.attempts > 0 && isDue(r.entry, now))
    .sort((a, b) => b.bucketWeight - a.bucketWeight || Date.parse(a.entry.due) - Date.parse(b.entry.due) || b.drop - a.drop);
  const fresh = rows
    .filter((r) => r.entry.attempts === 0)
    .sort((a, b) => b.bucketWeight - a.bucketWeight || b.drop - a.drop);
  return [...review, ...fresh].map((r) => ({ id: r.id, bucket: r.bucket, weight: r.weight, review: r.entry.attempts > 0 }));
}

/** the soonest due date still in front of him, so the screen can say when to come back */
export function nextDue(puzzles, state, now = new Date()) {
  const dates = puzzles
    .map((p) => entryFor(state, p.id))
    .filter((e) => e.attempts > 0 && !isDue(e, now))
    .map((e) => e.due)
    .sort();
  return dates[0] || null;
}

/** everything the drill screen needs in one response */
export function drillView(puzzles, state, now = new Date()) {
  const q = queue(puzzles, state, now);
  return {
    at: now.toISOString(),
    total: puzzles.length,
    due: q.filter((r) => r.review).length,
    fresh: q.filter((r) => !r.review).length,
    nextDue: nextDue(puzzles, state, now),
    buckets: bucketSummary(puzzles, state, now),
    queue: q,
  };
}
