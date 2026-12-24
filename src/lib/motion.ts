import { mirrorShape } from "./recognition";
// Motion (dynamic) signs: short landmark sequences matched with DTW against recorded takes.
// Each frame = 126 hand-shape values (same format as static signs) + 4 wrist positions (right x,y, left x,y).
import { handMask } from "./sign-matching";
export const MOTION_FRAMES = 24;
export type MotionTake = { frames: number[][]; duration: number };
export type MotionDataset = Record<string, MotionTake[]>;
export type TimedFrame = { t: number; f: number[] };

export function wristsOf(
  landmarks: { x: number; y: number }[][],
  handedness: { categoryName: string }[][],
) {
  const w = [0, 0, 0, 0];
  landmarks.forEach((lm, i) => {
    const p = lm[0];
    if (!p) return;
    const o = handedness?.[i]?.[0]?.categoryName === "Left" ? 2 : 0;
    w[o] = p.x;
    w[o + 1] = p.y;
  });
  return w;
}

const masks = new WeakMap<number[], number>();
function mask(f: number[]) {
  const cached = masks.get(f);
  if (cached !== undefined) return cached;
  const value = handMask(f);
  masks.set(f, value);
  return value;
}
// Measure both wrist travel and articulation, including signs with a fixed wrist.
function displacement(a: number[], b: number[]) {
  let d = 0;
  for (const h of [0, 1]) {
    if (!(mask(a) & mask(b) & (1 << h))) continue;
    const o = 126 + 2 * h;
    let sum = 0;
    for (let i = h * 63; i < (h + 1) * 63; i++) sum += (a[i]! - b[i]!) ** 2;
    d = Math.max(d, Math.hypot(a[o]! - b[o]!, a[o + 1]! - b[o + 1]!), Math.sqrt(sum / 63) * 0.65);
  }
  return d;
}
export function moving(frames: TimedFrame[]) {
  return frames.length > 1 && frames.some((f) => displacement(frames[0]!.f, f.f) > 0.026);
}
// Resampled sequences are immutable. Reuse their extent across comparisons.
const extents = new WeakMap<number[][], number>();
function extent(seq: number[][]) {
  const cached = extents.get(seq);
  if (cached !== undefined) return cached;
  const value = seq.length ? Math.max(...seq.map((f) => displacement(seq[0]!, f))) : 0;
  extents.set(seq, value);
  return value;
}
export function hasMotion(seq: number[][]) {
  return extent(seq) > 0.052;
}
export function resample(frames: TimedFrame[], n = MOTION_FRAMES): number[][] {
  if (!frames.length) return [];
  const t0 = frames[0]!.t,
    t1 = frames[frames.length - 1]!.t,
    out: number[][] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const t = t0 + ((t1 - t0) * k) / (n - 1);
    while (j < frames.length - 2 && frames[j + 1]!.t < t) j++;
    const a = frames[j]!,
      b = frames[Math.min(j + 1, frames.length - 1)]!;
    const r = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    const switched = mask(a.f) !== mask(b.f);
    // Interpolate once and retain the original 130-value recording format.
    const first = frames[0]!.f;
    const source = switched && r >= 0.5 ? b.f : a.f;
    const present = mask(source) & mask(first);
    const row = new Array<number>(130);
    for (let i = 0; i < 130; i++) {
      let value = switched ? source[i]! : a.f[i]! + (b.f[i]! - a.f[i]!) * r;
      if (i >= 126) value = present & (i < 128 ? 1 : 2) ? value - first[i]! : 0;
      row[i] = Math.round(value * 1e4) / 1e4;
    }
    out.push(row);
  }
  return out;
}
/** Trim idle frames before/after the movement in a recording. */
export function trimIdle(frames: TimedFrame[]) {
  const moved = (a: TimedFrame, b: TimedFrame) => displacement(a.f, b.f);
  let s = 0,
    e = frames.length - 1;
  while (s < e && moved(frames[0]!, frames[s]!) < 0.02) s++;
  while (e > s && moved(frames[e]!, frames[frames.length - 1]!) < 0.02) e--;
  return frames.slice(Math.max(0, s - 2), Math.min(frames.length, e + 3));
}
// Find the most recent pause before the gesture, ignoring the final hold.
function activeSpan(buffer: TimedFrame[]) {
  let end = buffer.length - 1;
  const now = buffer[end]!.t;
  let active = false;
  for (let i = end - 1; i >= 0; i--) {
    if (displacement(buffer[i]!.f, buffer[end]!.f) > 0.019) {
      active = true;
      end = i;
    } else if (active && buffer[end]!.t - buffer[i]!.t >= 260) {
      return now - buffer[Math.max(0, end - 1)]!.t;
    }
  }
  return now - buffer[0]!.t;
}

// Isolated handedness flips otherwise make a single hand appear to disappear.
export function repairTracking(frames: TimedFrame[]) {
  return frames.map((frame, i) => {
    const before = frames[i - 1],
      after = frames[i + 1];
    if (
      !before ||
      !after ||
      after.t - before.t > 220 ||
      mask(before.f) !== mask(after.f) ||
      mask(frame.f) === mask(before.f)
    )
      return frame;
    return { t: frame.t, f: before.f.map((v, k) => (v + after.f[k]!) / 2) };
  });
}

// A small reversed stroke can have a low absolute DTW cost. Compare the
// direction of the wrist with the largest end-to-end movement as well.
function compatibleDirection(seq: number[][], target: number[][]) {
  const end = target.at(-1)!,
    observed = seq.at(-1)!;
  for (const i of [126, 128]) {
    const x = end[i]!,
      y = end[i + 1]!,
      u = observed[i]!,
      v = observed[i + 1]!;
    const length = Math.hypot(x, y);
    if (length < 0.045 || length < extent(target) * 0.6) continue;
    if (x * u + y * v < 0.55 * length * Math.max(0.025, Math.hypot(u, v))) return false;
  }
  return true;
}

function frameDist(a: number[], b: number[], scale = 1) {
  if (mask(a) !== mask(b)) return 1;
  let s = 0,
    c = 0;
  const hands = mask(a);
  for (let i = hands === 2 ? 63 : 0; i < (hands === 1 ? 63 : 126); i++)
    if (a[i] || b[i]) {
      s += (a[i]! - b[i]!) ** 2;
      c++;
    }
  let tr = 0;
  for (let i = 126; i < 130; i++) tr += (a[i]! * scale - b[i]!) ** 2;
  return Math.sqrt(s / Math.max(1, c)) + Math.sqrt(tr) * 0.9;
}
export function dtw(a: number[][], b: number[][], band = 6, scale = 1, limit = Infinity) {
  const n = a.length,
    m = b.length,
    INF = 1e9;
  let prev = new Array(m + 1).fill(INF);
  prev[0] = 0;
  let cur = new Array(m + 1).fill(INF);
  for (let i = 1; i <= n; i++) {
    cur.fill(INF);
    let low = INF;
    for (let j = Math.max(1, i - band); j <= Math.min(m, i + band); j++) {
      cur[j] = frameDist(a[i - 1]!, b[j - 1]!, scale) + Math.min(prev[j], cur[j - 1], prev[j - 1]);
      low = Math.min(low, cur[j]!);
    }
    if (low > limit * (n + m)) return Infinity;
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[m] / (n + m);
}
// Clean up a take before learning it. A single mistracked wrist should
// neither become a motion of its own nor extend a long idle tail.
export function trainMotionTake(input: TimedFrame[]): MotionTake | null {
  if (input.length < 6) return null;
  const frames = repairTracking(input);
  const filtered = frames.map((frame, i) => {
    const before = frames[i - 1],
      after = frames[i + 1];
    if (
      !before ||
      !after ||
      after.t - before.t > 220 ||
      mask(before.f) !== mask(frame.f) ||
      mask(after.f) !== mask(frame.f)
    )
      return frame;
    const jump = displacement(before.f, frame.f);
    const spike = displacement(before.f, after.f) < 0.045 && jump > 0.1;
    if (!spike && (jump > 0.1 || displacement(frame.f, after.f) > 0.1)) return frame;
    const weight = spike ? 0.5 : 0.16;
    return {
      t: frame.t,
      f: frame.f.map((v, k) => v + weight * (before.f[k]! + after.f[k]! - 2 * v)),
    };
  });
  const trimmed = trimIdle(filtered);
  if (trimmed.length < 6 || trimmed.some((f, i) => i > 0 && f.t - trimmed[i - 1]!.t > 400))
    return null;
  const duration = trimmed.at(-1)!.t - trimmed[0]!.t;
  if (duration < 220) return null;
  const seq = resample(trimmed);
  const sustained = seq.filter((f) => displacement(seq[0]!, f) > 0.04).length;
  return hasMotion(seq) && sustained >= 3 ? { frames: seq, duration } : null;
}

// Takes are immutable. Reuse pair distances when adding another example.
const pairCosts = new WeakMap<MotionTake, WeakMap<MotionTake, number>>();
function pairCost(a: MotionTake, b: MotionTake) {
  let row = pairCosts.get(a);
  if (!row) {
    row = new WeakMap();
    pairCosts.set(a, row);
  }
  const saved = row.get(b);
  if (saved !== undefined) return saved;
  const cost = dtw(a.frames, b.frames);
  row.set(b, cost);
  return cost;
}

export function radiusFor(takes: MotionTake[]) {
  if (takes.length < 2) return 0.075;
  const ds: number[] = [];
  for (let i = 0; i < takes.length; i++)
    for (let j = i + 1; j < takes.length; j++) ds.push(pairCost(takes[i]!, takes[j]!));
  const mean = ds.reduce((p, c) => p + c, 0) / ds.length;
  return Math.min(0.105, Math.max(0.055, mean * 1.6));
}
export type MotionRef = { label: string; takes: MotionTake[]; radius: number };
export const buildMotionRefs = (d: MotionDataset): MotionRef[] =>
  Object.entries(d)
    .filter(([, t]) => t.length)
    .map(([label, takes]) => {
      const reflected = takes
        .filter((t) => t.frames.every((f) => mask(f) === 1 || mask(f) === 2))
        .map((t) => ({
          duration: t.duration,
          frames: t.frames.map((f) => [
            ...mirrorShape(f.slice(0, 126)),
            -f[128]!,
            f[129]!,
            -f[126]!,
            f[127]!,
          ]),
        }));
      return { label, takes: [...takes, ...reflected], radius: radiusFor(takes) };
    });
/** Match the recent buffer against motion signs. Returns label + score (0..1) or null. */
function matchTrajectory(refs: MotionRef[], buffer: TimedFrame[]) {
  if (!refs.length || buffer.length < 5) return null;
  const now = buffer[buffer.length - 1]!.t;

  const original = buffer;
  buffer = repairTracking(buffer);
  const active = activeSpan(buffer);
  // Estimate the start independently of the take duration. Mid-sign pauses
  // otherwise move the beginning of a multi-part gesture too far forward.
  const first = buffer.findIndex((f) => displacement(buffer[0]!.f, f.f) > 0.018);
  const onset = now - buffer[Math.max(0, first - 1)]!.t;
  const recent = buffer.filter((f) => now - f.t <= 190);
  const settled = recent.length >= 3 && !moving(recent);
  const windows = new Map<number, { seq: number[][]; duration: number }>();
  const scores = refs
    .map((r) => {
      let best = Infinity;
      for (const take of r.takes) {
        if (mask(take.frames.at(-1)!) !== mask(buffer.at(-1)!.f)) continue;
        const spans = new Set([
          -Math.max(1, Math.round(onset)),
          -Math.max(1, Math.round(onset - 100)),
          -Math.round(take.duration / 100) * 100,
          active,
          ...[0.8, 1.15, 1.6].map((scale) => Math.round((take.duration * scale) / 100) * 100 + 160),
        ]);
        for (const span of spans) {
          if (
            Math.abs(span) < take.duration * 0.36 ||
            Math.abs(span) > take.duration * 2.5 + 350 ||
            now - buffer[0]!.t < take.duration * 0.36
          )
            continue;
          let window = windows.get(span);
          if (!window) {
            // A recorded take has already been trimmed. Also compare its full
            // duration so a second trim cannot remove the initial stroke.
            const win =
              span < 0
                ? original.filter((f) => f.t >= now + span - 1)
                : trimIdle(buffer.filter((f) => f.t >= now - span));
            const movingPart = span < 0 ? trimIdle(win) : win;
            const duration = movingPart.length ? movingPart.at(-1)!.t - movingPart[0]!.t : 0;
            const seq =
              win.length >= 5 && duration >= 180 && now - win.at(-1)!.t < 320 && moving(win)
                ? resample(win)
                : [];
            window = { seq, duration };
            windows.set(span, window);
          }
          const { seq, duration } = window;
          if (duration < take.duration * 0.39 || !hasMotion(seq)) continue;
          const target = take.frames;
          // Require the final pose and trajectory to agree before running DTW.
          const ratio = extent(seq) / extent(target);
          if (ratio < 0.55 || ratio > 1.85 || !Number.isFinite(ratio)) continue;
          // Compensate for camera distance while preserving direction and shape.
          const scale = Math.max(0.67, Math.min(1.5, 1 / ratio));
          if (!compatibleDirection(seq, target)) continue;
          if (frameDist(seq.at(-1)!, target.at(-1)!, scale) > 0.19) continue;
          const score = dtw(
            seq,
            target,
            6,
            scale,
            Math.min(best, r.radius * (settled ? 0.64 : 0.39) + 0.012),
          );
          // Require closer agreement for unusually fast takes, especially
          // when only the opening movement of a longer phrase is visible.
          const elapsed = duration / take.duration;
          if (elapsed < 0.8 && score > r.radius * (elapsed < 0.6 ? 0.32 : 0.39)) continue;
          best = Math.min(best, score + 0.012 * Math.abs(Math.log(ratio)));
        }
      }
      return { label: r.label, d: best, radius: r.radius };
    })
    .sort((a, b) => a.d - b.d);
  const b = scores[0];
  // A weak match during a stroke is often only a prefix of another sign.
  if (!b || b.d > b.radius * (settled ? 0.64 : 0.39)) return null;
  const next = scores[1];
  if (next && next.d - b.d < 0.012) return null;
  return { label: b.label, conf: Math.max(0, 1 - b.d / b.radius) };
}
export function validMotion(v: unknown): v is MotionDataset {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.values(v).every(
      (t) =>
        Array.isArray(t) &&
        t.every(
          (x) =>
            x &&
            Array.isArray(x.frames) &&
            x.frames.length === MOTION_FRAMES &&
            Number.isFinite(x.duration) &&
            x.duration > 0 &&
            x.frames.every(
              (f: unknown) => Array.isArray(f) && f.length === 130 && f.every(Number.isFinite),
            ),
        ),
    )
  );
}

// Repeated overlaps hide one hand from the tracker. Compare the visible
// landmarks for each hand independently, including mirrored performances.
function overlapSummary(frames: number[][]) {
  let overlaps = 0,
    last = 0;
  for (const f of frames) {
    const hands = mask(f);
    if (hands === 3 && last !== 3) overlaps++;
    last = hands;
  }
  if (overlaps < 2) return null;
  const poses = [];
  for (const offset of [0, 63]) {
    const visible = frames.filter((f) => mask(f) & (offset ? 2 : 1));
    if (visible.length < frames.length * 0.3 || visible.length > frames.length * 0.96) return null;
    poses.push(
      Array.from(
        { length: 63 },
        (_, i) => visible.reduce((sum, f) => sum + f[offset + i]!, 0) / visible.length,
      ),
    );
  }
  return poses;
}
const overlaps = new WeakMap<MotionTake, ReturnType<typeof overlapSummary>>();
function compareOverlap(seen: number[][], take: MotionTake) {
  if (!overlaps.has(take)) overlaps.set(take, overlapSummary(take.frames));
  const target = overlaps.get(take);
  if (!target) return Infinity;
  const mirrored = mirrorShape([...target[0]!, ...target[1]!]);
  return Math.min(
    Math.max(poseDistance(seen[0]!, target[0]!), poseDistance(seen[1]!, target[1]!)),
    Math.max(poseDistance(seen[0]!, mirrored), poseDistance(seen[1]!, mirrored.slice(63))),
  );
}

// Compact movement descriptors complement trajectory DTW. Compare the opening
// and closing poses, not absolute camera position or exact signing speed.
function poseDistance(a: number[], b: number[]) {
  let squared = 0;
  for (let i = 3; i < 63; i++) squared += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(squared / 60);
}

function poseSummary(frames: number[][]) {
  const side = mask(frames[0]!);
  if (side !== 1 && side !== 2) return null;
  const valid = frames.filter((f) => mask(f) === side);
  if (valid.length < frames.length * 0.85) return null;
  const offset = side === 1 ? 0 : 63;
  const wrist = side === 1 ? 126 : 128;
  const average = (part: number[][]) =>
    Array.from(
      { length: 63 },
      (_, i) => part.reduce((sum, f) => sum + f[offset + i]!, 0) / part.length,
    );
  const opening = average(valid.slice(0, 3)),
    closing = average(valid.slice(-3));
  // Hysteresis keeps tracking noise from counting as a direction reversal.
  let turns = 0,
    dir = 0,
    peak = 0;
  for (let i = 0; i < valid.length; i++) {
    const f = valid[i]!;
    const x = f[offset + 36]! + 3 * f[wrist]!;
    if (i === 0) peak = x;
    if (dir >= 0 && x < peak - 0.105) {
      if (dir) turns++;
      dir = -1;
      peak = x;
    } else if (dir <= 0 && x > peak + 0.105) {
      if (dir) turns++;
      dir = 1;
      peak = x;
    } else if ((dir > 0 && x > peak) || (dir < 0 && x < peak)) peak = x;
  }
  return {
    side,
    opening,
    closing,
    mean: average(valid),
    turns,
    change: poseDistance(opening, closing),
  };
}
const summaries = new WeakMap<MotionTake, ReturnType<typeof poseSummary>>();
function templateSummary(take: MotionTake) {
  if (!summaries.has(take)) summaries.set(take, poseSummary(take.frames));
  return summaries.get(take);
}

// Check a short hold against a central frame rather than the last wrist
// position, which may be the single bad observation in the window.
function steady(frames: TimedFrame[], tolerance: number) {
  if (frames.length < 3) return false;
  const center = Math.floor(frames.length / 2);
  return frames.slice(center - 1, center + 2).some((middle) => {
    let misses = 0;
    for (const frame of frames) {
      if (mask(frame.f) !== mask(middle.f) || displacement(middle.f, frame.f) > tolerance) misses++;
    }
    return misses <= Math.floor(frames.length * 0.2);
  });
}
function matchPoseChange(refs: MotionRef[], buffer: TimedFrame[]) {
  const now = buffer.at(-1)!.t;
  const recent = buffer.filter((f) => now - f.t <= 230);
  if (recent.length < 3 || now - recent[0]!.t < 110 || !steady(recent, 0.032)) return null;
  const scores = new Map<string, number>();
  for (const span of [850, 1550, 2600, 4200, 6500]) {
    const part = buffer.filter((f) => now - f.t <= span);
    if (part.length < 6 || now - part[0]!.t < 420) continue;
    const seq = resample(part);
    const seen = poseSummary(seq);
    if (!seen) {
      const pair = overlapSummary(seq);
      if (pair && now - part[0]!.t >= 800 && moving(part)) {
        for (const ref of refs)
          for (const take of ref.takes) {
            if (now - part[0]!.t < take.duration * 0.5) continue;
            const distance = compareOverlap(pair, take);
            if (distance < 0.125)
              scores.set(ref.label, Math.min(scores.get(ref.label) ?? Infinity, distance));
          }
      }
      continue;
    }
    if (!hasMotion(seq)) continue;
    for (const ref of refs)
      for (const take of ref.takes) {
        const target = templateSummary(take);
        if (!target || target.side !== seen.side) continue;
        const start = poseDistance(seen.opening, target.opening);
        const finish = poseDistance(seen.closing, target.closing);
        if (start > 0.145 || finish > 0.27) continue;
        const cyclic = target.change < 0.115 && target.turns >= 3;
        if (cyclic) {
          if (seen.turns < 3 || now - part[0]!.t < 800) continue;
          // Repeated cycles supply stronger evidence than the beginning of a wave.
          const holdMs = seen.turns >= 5 && refs.length === 1 ? 280 : 390;
          const hold = buffer.filter((f) => now - f.t <= holdMs);
          // A pause in wrist travel during a phrase may still include finger motion.
          if (!steady(hold, 0.028)) continue;
          const last = hold.at(-1)!.f;
          const offset = seen.side === 1 ? 0 : 63;
          if (
            hold.some(
              (f) =>
                poseDistance(f.f.slice(offset, offset + 63), last.slice(offset, offset + 63)) >
                0.0185,
            )
          )
            continue;
          // A wave can end on either side. Compare the cycle mean after
          // multiple reversals and the same stillness check as other waves.
          if (target.turns >= 5 && seen.turns >= 5 && seen.change < 0.19) {
            const cost = poseDistance(seen.mean, target.mean);
            if (cost < 0.085)
              scores.set(ref.label, Math.min(scores.get(ref.label) ?? Infinity, cost + 0.035));
          }
          if (seen.change > 0.13 || finish > 0.125) continue;
        } else {
          if (target.change < 0.15 || seen.change < 0.13 || seen.change < target.change * 0.48)
            continue;
          // Avoid treating a simple change of pose as a multi-stage gesture.
          if (target.turns >= 3 && seen.turns < 2) continue;
        }
        const thumb = Math.abs(seen.closing[12]! - target.closing[12]!);
        const score =
          start * 0.25 +
          finish * 0.48 +
          thumb * 0.19 +
          Math.abs(seen.change - target.change) * 0.12;
        if (score < (cyclic ? 0.14 : 0.205))
          scores.set(ref.label, Math.min(scores.get(ref.label) ?? Infinity, score));
      }
    if (part.length === buffer.length) break;
  }
  const [best, other] = [...scores].sort((a, b) => a[1] - b[1]);
  if (!best || (other && other[1] - best[1] < 0.022)) return null;
  return { label: best[0], conf: Math.max(0.55, 1 - best[1] * 2.4) };
}

export function matchMotion(refs: MotionRef[], buffer: TimedFrame[]) {
  if (!refs.length || buffer.length < 5) return null;
  const now = buffer.at(-1)!.t;
  const longest = Math.max(...refs.map((r) => Math.max(...r.takes.map((t) => t.duration))));
  const horizon = longest * 2.5 + 400;
  let first = buffer.length - 1;
  let active = false;
  const end = buffer[first]!.f;
  while (
    first > 0 &&
    buffer[first]!.t - buffer[first - 1]!.t <= 400 &&
    now - buffer[first - 1]!.t <= horizon
  ) {
    first--;
    if (!active && now - buffer[first]!.t <= (longest > 1800 ? 2400 : 550)) {
      active = displacement(buffer[first]!.f, end) > 0.026 || mask(buffer[first]!.f) !== mask(end);
    }
  }
  if (!active || buffer.length - first < 5) return null;
  const live = first ? buffer.slice(first) : buffer;
  return matchTrajectory(refs, live) ?? matchPoseChange(refs, live);
}
