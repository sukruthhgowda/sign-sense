// @ts-nocheck -- dense numeric loops; indices are bounds-safe by construction
// Compact 126-128-64-N MLP (ReLU, softmax) trained in-browser with Adam.
// Input: 63 normalised values per hand × 2 hands (right slot, then left slot).
export type MLPState = { labels: string[]; W: number[][][]; b: number[][] };

const SIZES = (n: number) => [126, 128, 64, n];

function randn() {
  return Math.sqrt(-2 * Math.log(Math.random() + 1e-12)) * Math.cos(2 * Math.PI * Math.random());
}

export function initMLP(labels: string[]): MLPState {
  const s = SIZES(labels.length);
  const W: number[][][] = [];
  const b: number[][] = [];
  for (let l = 0; l < 3; l++) {
    const scale = Math.sqrt(2 / s[l]);
    W.push(Array.from({ length: s[l + 1] }, () => Array.from({ length: s[l] }, () => randn() * scale)));
    b.push(new Array(s[l + 1]).fill(0));
  }
  return { labels, W, b };
}

function forward(m: MLPState, x: number[]) {
  const acts: number[][] = [x];
  let a = x;
  for (let l = 0; l < 3; l++) {
    const W = m.W[l], bb = m.b[l];
    const z = new Array(W.length);
    for (let i = 0; i < W.length; i++) {
      let s = bb[i];
      const row = W[i];
      for (let j = 0; j < a.length; j++) s += row[j] * a[j];
      z[i] = l < 2 ? Math.max(0, s) : s;
    }
    a = z;
    acts.push(a);
  }
  const mx = Math.max(...a);
  const e = a.map((v) => Math.exp(v - mx));
  const sum = e.reduce((p, c) => p + c, 0);
  return { acts, probs: e.map((v) => v / sum) };
}

export function predict(m: MLPState, x: number[]) {
  return forward(m, x).probs;
}

export async function train(
  labels: string[],
  data: { x: number[]; y: number }[],
  epochs = 60,
  onProgress?: (epoch: number, loss: number, acc: number) => void,
): Promise<MLPState> {
  const m = initMLP(labels);
  const lr = 0.003, b1 = 0.9, b2 = 0.999, eps = 1e-8;
  const mW = m.W.map((L) => L.map((r) => r.map(() => 0)));
  const vW = m.W.map((L) => L.map((r) => r.map(() => 0)));
  const mB = m.b.map((r) => r.map(() => 0));
  const vB = m.b.map((r) => r.map(() => 0));
  let t = 0;
  const batch = 32;
  for (let ep = 0; ep < epochs; ep++) {
    const idx = data.map((_, i) => i).sort(() => Math.random() - 0.5);
    let loss = 0, correct = 0;
    for (let s = 0; s < idx.length; s += batch) {
      const gW = m.W.map((L) => L.map((r) => r.map(() => 0)));
      const gB = m.b.map((r) => r.map(() => 0));
      const chunk = idx.slice(s, s + batch);
      for (const k of chunk) {
        // light augmentation: jitter
        const x = data[k].x.map((v) => v + (Math.random() - 0.5) * 0.02);
        const { acts, probs } = forward(m, x);
        const y = data[k].y;
        loss -= Math.log(probs[y] + 1e-9);
        if (probs.indexOf(Math.max(...probs)) === y) correct++;
        let delta = probs.map((p, i) => p - (i === y ? 1 : 0));
        for (let l = 2; l >= 0; l--) {
          const aPrev = acts[l];
          for (let i = 0; i < delta.length; i++) {
            gB[l][i] += delta[i];
            const g = gW[l][i];
            for (let j = 0; j < aPrev.length; j++) g[j] += delta[i] * aPrev[j];
          }
          if (l > 0) {
            const nd = new Array(aPrev.length).fill(0);
            for (let i = 0; i < delta.length; i++) {
              const row = m.W[l][i];
              for (let j = 0; j < aPrev.length; j++) nd[j] += row[j] * delta[i];
            }
            delta = nd.map((v, j) => (aPrev[j] > 0 ? v : 0));
          }
        }
      }
      t++;
      const n = chunk.length;
      for (let l = 0; l < 3; l++) {
        for (let i = 0; i < m.W[l].length; i++) {
          for (let j = 0; j < m.W[l][i].length; j++) {
            const g = gW[l][i][j] / n;
            mW[l][i][j] = b1 * mW[l][i][j] + (1 - b1) * g;
            vW[l][i][j] = b2 * vW[l][i][j] + (1 - b2) * g * g;
            m.W[l][i][j] -= (lr * (mW[l][i][j] / (1 - b1 ** t))) / (Math.sqrt(vW[l][i][j] / (1 - b2 ** t)) + eps);
          }
          const g = gB[l][i] / n;
          mB[l][i] = b1 * mB[l][i] + (1 - b1) * g;
          vB[l][i] = b2 * vB[l][i] + (1 - b2) * g * g;
          m.b[l][i] -= (lr * (mB[l][i] / (1 - b1 ** t))) / (Math.sqrt(vB[l][i] / (1 - b2 ** t)) + eps);
        }
      }
    }
    onProgress?.(ep + 1, loss / data.length, correct / data.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return m;
}

// Normalise 21 landmarks of one hand: translate to wrist, scale by max distance.
export function normalize(lm: { x: number; y: number; z: number }[]): number[] {
  const w = lm[0];
  const pts = lm.map((p) => [p.x - w.x, p.y - w.y, p.z - w.z]);
  let max = 1e-6;
  for (const p of pts) max = Math.max(max, Math.hypot(p[0], p[1], p[2]));
  return pts.flatMap((p) => p.map((v) => v / max));
}

// Combine up to 2 detected hands into a fixed 126-dim vector:
// first 63 = right hand, next 63 = left hand, zero-filled when a hand is absent.
export function combineHands(
  landmarks: { x: number; y: number; z: number }[][],
  handedness: { categoryName: string }[][],
): number[] {
  const right = new Array(63).fill(0);
  const left = new Array(63).fill(0);
  for (let i = 0; i < landmarks.length; i++) {
    const feat = normalize(landmarks[i]);
    const handed = handedness?.[i]?.[0]?.categoryName;
    if (handed === "Left") left.splice(0, 63, ...feat);
    else right.splice(0, 63, ...feat);
  }
  return [...right, ...left];
}
