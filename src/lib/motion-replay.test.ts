import { handMask } from "./sign-matching";
import { it, expect } from "vitest";
import bundled from "@/signsense-data.json?raw";
import { readLibrary } from "./library";
import {
  buildMotionRefs,
  matchMotion,
  trainMotionTake,
  type MotionTake,
  type TimedFrame,
} from "./motion";

const data = readLibrary(JSON.parse(bundled)).motion;
const refs = buildMotionRefs(data);
function replay(take: MotionTake, speed: number) {
  const duration = take.duration * speed;
  const frames: TimedFrame[] = [];
  for (let t = -550; t <= duration + 180; t += 50) {
    const p = Math.max(0, Math.min(23, (t / duration) * 23));
    const i = Math.floor(p),
      a = take.frames[i]!,
      b = take.frames[Math.min(23, i + 1)]!;
    const changed = handMask(a) !== handMask(b);
    const f = a.map((v, k) => {
      const x = changed ? (p - i < 0.5 ? v : b[k]!) : v + (b[k]! - v) * (p - i);
      if (k >= 126)
        return handMask(p - i < 0.5 ? a : b) & (k < 128 ? 1 : 2)
          ? x * 0.85 + 0.45 + 0.002 * Math.sin(k + t)
          : 0;
      return x === 0 ? 0 : x + 0.008 * Math.sin(k + t);
    });
    frames.push({ t, f });
  }
  return frames;
}
it("matches stored gestures across pace changes, camera jitter and pauses", () => {
  let correct = 0,
    wrong = 0,
    total = 0;
  for (const [label, takes] of Object.entries(data)) {
    for (const take of takes)
      for (const speed of [0.65, 1, 1.4]) {
        const frames = replay(take, speed);
        const hits = [4, 2, 0].map(
          (n) => matchMotion(refs, frames.slice(0, frames.length - n))?.label,
        );
        if (hits.filter((x) => x === label).length >= 2) correct++;

        if (hits.some((x) => x && x !== label)) wrong++;
        total++;
      }
  }
  expect(wrong).toBe(0);
  expect(correct).toBeGreaterThanOrEqual(total * 0.85);
});

it("identifies the first confirmed match during continuous playback", () => {
  let correct = 0,
    wrong = 0;
  for (const [label, takes] of Object.entries(data))
    for (const take of takes)
      for (const speed of [0.65, 1, 1.4]) {
        const frames = replay(take, speed);
        let prev = "";
        for (let i = 6; i <= frames.length; i += prev ? 1 : 2) {
          const hit = matchMotion(refs, frames.slice(0, i));
          if (hit && (hit.label === prev || hit.conf >= 0.85)) {
            if (hit.label === label) correct++;
            else wrong++;
            break;
          }
          prev = hit?.label ?? "";
        }
      }
  expect(wrong).toBe(0);
  expect(correct).toBe(Object.values(data).flat().length * 3);
}, 30000);

it("filters isolated wrist glitches and preserves intentional movement", () => {
  const frames = Array.from({ length: 35 }, (_, i) => {
    const f = Array<number>(130).fill(0);
    f[4] = 1;
    f[126] = i === 14 ? 0.8 : 0.4;
    f[127] = 0.4;
    return { t: i * 50, f };
  });
  expect(trainMotionTake(frames)).toBeNull();
  const stroke = frames.map(({ t, f }, i) => ({
    t,
    f: f.map((x, k) => (k === 127 ? x + 0.2 * Math.min(1, Math.max(0, (i - 6) / 14)) : x)),
  }));
  const take = trainMotionTake(stroke)!;
  expect(take.frames).toHaveLength(24);
  expect(take.duration).toBeLessThan(1000);
  expect(Math.max(...take.frames.map((f) => Math.abs(f[126]!)))).toBeLessThan(0.01);
  expect(trainMotionTake(stroke.filter((_, i) => i < 10 || i > 19))).toBeNull();
});

it("recognizes recordings excluded from motion training", () => {
  let correct = 0,
    wrong = 0;
  for (const [label, takes] of Object.entries(data)) {
    for (const take of takes) {
      const trained = buildMotionRefs({ ...data, [label]: takes.filter((t) => t !== take) });
      for (const pace of [0.65, 1, 1.4]) {
        const frames = replay(take, pace);
        // Include wrist drift and a brief tracking spike during the final hold.
        for (const frame of frames)
          for (const w of [126, 128]) {
            if (frame.f[w]) frame.f[w]! += 0.009 * Math.sin(frame.t * 0.031);
          }
        const end = frames.at(-1)!;
        for (let j = 1; j <= 5; j++)
          frames.push({
            t: end.t + j * 50,
            f: end.f.map((x, i) =>
              i >= 126 && x ? x + 0.009 * Math.sin(i + j) + (j === 2 ? 0.042 : 0) : x,
            ),
          });
        let prev = "",
          result = "";
        for (let i = 6; i <= frames.length; i += prev ? 1 : 2) {
          const hit = matchMotion(trained, frames.slice(0, i));
          if (hit && (hit.label === prev || hit.conf >= 0.85)) {
            result = hit.label;
            break;
          }
          prev = hit?.label ?? "";
        }
        if (result === label) correct++;
        else if (result) wrong++;
      }
    }
  }
  expect(wrong).toBe(0);
  expect(correct).toBeGreaterThanOrEqual(Object.values(data).flat().length * 3 * 0.9);
}, 30000);

it("rejects a held open hand, small wrist tremors and a single reach", () => {
  const palm = data["Hello"]![0]!.frames[0]!;
  for (const travel of [0, 0.003, 0.35]) {
    const frames = Array.from({ length: 70 }, (_, i) => {
      const f = palm.slice();
      f[126] = 0.35 + (travel < 0.01 ? travel * Math.sin(i) : travel * Math.min(1, i / 45));
      f[127] = 0.5;
      return { t: 50 * i, f };
    });
    expect(matchMotion(refs, frames)).toBeNull();
  }
});
