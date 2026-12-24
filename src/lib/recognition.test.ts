import { it, expect } from "vitest";
import shipped from "@/signsense-data.json?raw";
import { readLibrary } from "./library";
import { buildReferences } from "./sign-matching";
import { cameraShape, mirrorShape, recognizeStatic } from "./recognition";
import { buildMotionRefs, matchMotion } from "./motion";

const library = readLibrary(JSON.parse(shipped));
const refs = buildReferences(library.dataset);
const model = library.model!;
it("recognizes saved poses on portrait cameras and either hand", () => {
  const missed: string[] = [];
  for (const [label, samples] of Object.entries(library.dataset)) {
    if (label === "__none__") continue;
    const recognized = [0, Math.floor(samples.length / 2), samples.length - 1].some((index) => {
      const sample = samples[index]!;
      const portrait = sample.map((v, i) => (i % 3 === 1 ? (v * 81) / 256 : v));
      const shape = cameraShape(portrait, 9 / 16);
      const test = shape.slice(63).some(Boolean) ? shape : mirrorShape(shape);
      return recognizeStatic(model, refs, test, test, 0.85)?.label === label;
    });
    if (!recognized) missed.push(label);
  }

  expect(missed).toEqual([]);
});
it("rejects noise and empty inputs", () => {
  for (const shape of [
    Array(126).fill(0),
    Array.from({ length: 126 }, (_, i) => (i < 63 ? Math.sin(i * 5) : 0)),
  ])
    expect(recognizeStatic(model, refs, shape, shape, 0.85)).toBeNull();
});
it("replays stored motion sequences", () => {
  const motion = buildMotionRefs(library.motion);
  for (const [label, takes] of Object.entries(library.motion)) {
    const results = takes.map(
      (take) =>
        matchMotion(
          motion,
          take.frames.map((f, i) => ({ t: (i * take.duration) / 23, f })),
        )?.label,
    );

    expect(results).toContain(label);
  }
});

it("handles rotation and depth variation in static poses", () => {
  let correct = 0,
    wrong = 0,
    total = 0;
  for (const [label, rows] of Object.entries(library.dataset)) {
    if (label === "__none__") continue;
    for (let k = 0; k < 10; k++) {
      const x = rows[Math.floor((rows.length * (k + 0.5)) / 10)]!;
      const a = 0.35 * Math.sin(k * 3.7);
      const shifted = x.map((v, i) => {
        const axis = i % 3;
        if (!v) return v;
        return (
          (axis === 2
            ? v * (1 + 0.35 * Math.cos(k))
            : v * Math.cos(a) + (axis ? x[i - 1]! : -x[i + 1]!) * Math.sin(a)) +
          0.018 * Math.sin(i * 7 + k)
        );
      });
      const result = recognizeStatic(model, refs, shifted, shifted, 0.85);
      if (result?.label === label) correct++;
      else if (result) wrong++;
      total++;
    }
  }
  expect(wrong).toBe(0);
  expect(correct).toBeGreaterThan(total * 0.95);
});
