import { predict, type MLPState } from "./mlp";
import { handMask, type Reference } from "./sign-matching";

// The original samples use a 16:9 camera. MediaPipe measures x and z in
// image widths, y in image heights. Keep the 126-value model input intact.
export function cameraShape(raw: number[], aspect: number) {
  if (!Number.isFinite(aspect) || aspect <= 0 || Math.abs(aspect - 16 / 9) < 0.01) return raw;
  const out = raw.slice();
  for (const start of [0, 63]) {
    let longest = 0;
    for (let i = start; i < start + 63; i += 3) {
      out[i + 1] = (out[i + 1]! * (16 / 9)) / aspect;
      longest = Math.max(longest, Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!));
    }
    if (longest) for (let i = start; i < start + 63; i++) out[i] = out[i]! / longest;
  }
  return out;
}

export function mirrorShape(raw: number[]) {
  return raw.map((_, i) => raw[(i + 63) % 126]! * (i % 3 === 0 ? -1 : 1));
}

const masks = new WeakMap<number[], number>();
function sampleMask(x: number[]) {
  let mask = masks.get(x);
  if (mask === undefined) {
    mask = handMask(x);
    masks.set(x, mask);
  }
  return mask;
}

// Fit a bounded in-plane rotation to each saved example. Larger rotations
// remain distinct, e.g. a finger pointing up versus pointing sideways.
function nearest(refs: Reference[], raw: number[]) {
  const mask = handMask(raw);
  const start = mask === 2 ? 63 : 0,
    end = mask === 1 ? 63 : 126;
  let best = Infinity,
    second = Infinity,
    angle = 0,
    depth = 1,
    winner: Reference | undefined;
  for (const ref of refs) {
    let distance = Infinity,
      rotation = 0,
      depthScale = 1;
    for (const sample of ref.samples) {
      if (sampleMask(sample) !== mask) continue;
      let dot = 0,
        cross = 0,
        total = 0,
        zz = 0,
        zr = 0,
        rr = 0;
      for (let i = start; i < end; i += 3) {
        const x = raw[i]!,
          y = raw[i + 1]!,
          u = sample[i]!,
          v = sample[i + 1]!;
        dot += x * u + y * v;
        cross += x * v - y * u;
        total += x * x + y * y + u * u + v * v;
        const z = raw[i + 2]!,
          r = sample[i + 2]!;
        zz += z * z;
        zr += z * r;
        rr += r * r;
      }
      // Fit a bounded depth correction. Regularization preserves depth
      // distinctions when the hand is nearly flat or edge-on.
      const prior = 0.06;
      const scale = Math.max(0.75, Math.min(1.4, (zr + prior) / (zz + prior)));
      total += zz * scale * scale - 2 * zr * scale + rr + prior * (scale - 1) ** 2;
      const a = Math.max(-0.36, Math.min(0.36, Math.atan2(cross, dot)));
      const d =
        Math.sqrt(
          Math.max(0, total - 2 * (Math.cos(a) * dot + Math.sin(a) * cross)) / (end - start),
        ) +
        0.035 * Math.abs(a);
      if (d < distance) {
        distance = d;
        rotation = a;
        depthScale = scale;
      }
    }
    if (distance < best) {
      second = best;
      best = distance;
      winner = ref;
      angle = rotation;
      depth = depthScale;
    } else second = Math.min(second, distance);
  }
  if (
    !winner ||
    winner.label === "__none__" ||
    best > Math.max(0.09, winner.radius) ||
    second - best < 0.008
  )
    return null;
  return { angle, depth, label: winner.label, best };
}

export function recognizeStatic(
  model: MLPState,
  refs: Reference[],
  raw: number[],
  smooth: number[],
  threshold: number,
) {
  const mask = handMask(raw);
  if (!mask) return null;
  const mirrored =
    mask !== 3 &&
    !refs.some((r) => r.label !== "__none__" && r.samples.some((x) => sampleMask(x) === mask));
  const match = nearest(refs, mirrored ? mirrorShape(raw) : raw);
  if (!match) return null;
  const aligned = mirrored ? mirrorShape(smooth) : smooth.slice();
  const c = Math.cos(match.angle),
    s = Math.sin(match.angle);
  for (let i = 0; i < 126; i += 3) {
    const x = aligned[i]!,
      y = aligned[i + 1]!;
    aligned[i + 2] = aligned[i + 2]! * match.depth;
    aligned[i] = c * x - s * y;
    aligned[i + 1] = s * x + c * y;
  }
  const probs = predict(model, aligned);
  const i = model.labels.indexOf(match.label),
    conf = probs[i] ?? 0;
  const runner = Math.max(0, ...probs.filter((_, j) => j !== i));
  return conf >= threshold && conf - runner >= 0.2 ? { label: match.label, conf } : null;
}
