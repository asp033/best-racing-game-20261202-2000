// Track: closed Catmull-Rom spline through the control points, sampled into
// a dense polyline with cumulative length, tangents and curvature. Also
// answers "where on the track is this point" (nearest sample + lateral
// offset) and builds the seeded off-track decoration.
import { TRACK_POINTS, TRACK_WIDTH, BOOST_PADS, SEED, WORLD } from './config.js';
import { mulberry32, range } from './random.js';

const SAMPLES_PER_SEGMENT = 64;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      samples.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
    }
  }
  const count = samples.length;
  const cum = new Float64Array(count + 1);
  const tangent = new Float64Array(count * 2);
  const curvature = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[count];
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count];
    const next = samples[(i + 1) % count];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const m = Math.hypot(dx, dy) || 1;
    tangent[i * 2] = dx / m;
    tangent[i * 2 + 1] = dy / m;
    const a1 = Math.atan2(samples[(i + 1) % count][1] - samples[i][1], samples[(i + 1) % count][0] - samples[i][0]);
    const a0 = Math.atan2(samples[i][1] - samples[(i - 1 + count) % count][1], samples[i][0] - samples[(i - 1 + count) % count][0]);
    let d = a1 - a0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    curvature[i] = Math.abs(d);
  }

  // Bounding box (camera fit + minimap).
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of samples) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const track = {
    samples, count, cum, tangent, curvature, length,
    bounds: { minX, minY, maxX, maxY },
    width: TRACK_WIDTH,
  };
  track.decor = buildDecor(track);
  return track;
}

// Distance along the track (0..length) for sample index i.
export function sampleDistance(track, i) {
  return track.cum[((i % track.count) + track.count) % track.count];
}

// Interpolated centreline point + heading at a distance along the track.
export function pointAt(track, dist) {
  const L = track.length;
  let d = ((dist % L) + L) % L;
  // Binary search the cumulative table.
  let lo = 0, hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] <= d) lo = mid + 1;
    else hi = mid;
  }
  const i = lo % track.count;
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const t = (d - track.cum[i]) / segLen;
  const a = track.samples[i];
  const b = track.samples[(i + 1) % track.count];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: Math.atan2(track.tangent[i * 2 + 1], track.tangent[i * 2]),
    index: i,
  };
}

// Nearest centreline sample to (x, y), searching a window around a hint
// index (cars move little per frame, so the window is plenty).
export function nearestSample(track, x, y, hint) {
  const W = 56;
  let best = hint;
  let bestD = Infinity;
  for (let k = -W; k <= W; k++) {
    const i = (((hint + k) % track.count) + track.count) % track.count;
    const s = track.samples[i];
    const dx = s[0] - x;
    const dy = s[1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  const s = track.samples[best];
  const tx = track.tangent[best * 2];
  const ty = track.tangent[best * 2 + 1];
  // Signed lateral offset: positive = left of travel direction.
  const lateral = (x - s[0]) * -ty + (y - s[1]) * tx;
  return { index: best, dist: Math.sqrt(bestD), lateral, along: track.cum[best] };
}

// Is a distance-along-track inside a boost pad? Returns pad index or -1.
export function boostPadAt(track, along) {
  const f = (((along / track.length) % 1) + 1) % 1;
  for (let i = 0; i < BOOST_PADS.length; i++) {
    const [a, b] = BOOST_PADS[i];
    if (f >= a && f <= b) return i;
  }
  return -1;
}

// Full-scan nearest sample (used once at load for decoration placement).
export function nearestSampleFull(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i++) {
    const s = track.samples[i];
    const dx = s[0] - x;
    const dy = s[1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Seeded decoration: trees and rocks scattered off the track, never on it.
function buildDecor(track) {
  const rng = mulberry32(SEED);
  const trees = [];
  const rocks = [];
  const grassTufts = [];
  for (let i = 0; i < 260; i++) {
    const x = range(rng, 40, WORLD.width - 40);
    const y = range(rng, 40, WORLD.height - 40);
    const near = nearestSampleFull(track, x, y);
    if (near.dist < TRACK_WIDTH / 2 + 46) continue;
    const r = rng();
    if (r < 0.55) trees.push({ x, y, s: range(rng, 13, 24), hue: range(rng, -8, 10) });
    else if (r < 0.75) rocks.push({ x, y, s: range(rng, 6, 14), rot: range(rng, 0, Math.PI * 2) });
    else grassTufts.push({ x, y, s: range(rng, 5, 10) });
  }
  // A small lake in the infield, clear of the track.
  const lake = { x: 1280, y: 950, rx: 210, ry: 130 };
  return { trees, rocks, grassTufts, lake };
}
