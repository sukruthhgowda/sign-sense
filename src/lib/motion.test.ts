import bundled from "../signsense-data.json?raw";
import { it, expect } from "vitest";
import { buildMotionRefs, matchMotion, resample, trimIdle, moving } from "./motion";
import { readLibrary } from "./library";
import { initMLP } from "./mlp";
import { handMask } from "./sign-matching";

function gesture(duration = 900, travel = 0.24, curl = 0, x = 0.4) {
  return Array.from({ length: 41 }, (_, i) => {
    const p = Math.max(0, Math.min(1, (i - 6) / 30));
    const f = Array<number>(130).fill(0);
    f[4] = 1;
    f.fill(0.2 + curl * p, 9, 27);
    f[126] = x;
    f[127] = 0.5 + travel * p;
    return { t: (i * duration) / 30, f };
  });
}
function record(frames = gesture()) {
  const win = trimIdle(frames);
  return { frames: resample(win), duration: win.at(-1)!.t - win[0]!.t };
}
const refs = buildMotionRefs({ down: [record()] });
it("recognizes vertical movement across speeds and starting positions on consecutive checks", () => {
  for (const duration of [620, 900, 1250]) {
    const frames = gesture(duration, 0.24, 0, 0.65);
    expect(handMask(frames[0]!.f)).toBe(1);
    for (const end of [duration * 1.2, duration * 1.2 + 95])
      expect(
        matchMotion(
          refs,
          frames.filter((f) => f.t <= end),
        )?.label,
      ).toBe("down");
  }
});
it("rejects reversed, partial, idle, and ambiguous motions", () => {
  for (const travel of [-0.24, 0.08, 0]) expect(matchMotion(refs, gesture(900, travel))).toBeNull();
  expect(matchMotion([...refs, { ...refs[0]!, label: "other" }], gesture())).toBeNull();
});
it("handles finger movement without wrist translation", () => {
  const frames = gesture(900, 0, 0.55);
  expect(moving(frames)).toBe(true);
  expect(matchMotion(buildMotionRefs({ curl: [record(frames)] }), frames)?.label).toBe("curl");
});
it("loads motion-only and complete exports, rejects bad frames and drops incompatible weights", () => {
  const motion = { down: [record()] };
  expect(readLibrary({ dataset: {}, motion }).motion).toEqual(motion);
  const dataset = { pose: [gesture()[0]!.f.slice(0, 126)] };
  const model = initMLP(["pose", "__none__"]);
  expect(readLibrary({ dataset, model, motion }).model).toBe(model);
  expect(readLibrary({ dataset: {}, model }).model).toBeNull();
  expect(() => readLibrary({ dataset, motion: { bad: [{ frames: [], duration: 1 }] } })).toThrow();
});

it("ships usable weights whenever the deployment contains static signs", () => {
  const { dataset, model } = readLibrary(JSON.parse(bundled));
  if (Object.keys(dataset).some((k) => k !== "__none__")) expect(model).not.toBeNull();
});

it("recognizes slower signs and compensates for distance and an isolated hand swap", () => {
  const frames = gesture(1950, 0.39);
  const f = frames[19]!.f;
  f.copyWithin(63, 0, 63);
  f.fill(0, 0, 63);
  expect(matchMotion(refs, frames)?.label).toBe("down");
  expect(matchMotion(refs, gesture(470, 0.15))?.label).toBe("down");
});
it("rejects reversed short strokes and late replays during a hold", () => {
  const small = buildMotionRefs({ down: [record(gesture(600, 0.09))] });
  expect(matchMotion(small, gesture(600, -0.09))).toBeNull();
  const frames = gesture();
  for (let i = 0; i < 25; i++) frames.push({ t: frames.at(-1)!.t + 40, f: frames.at(-1)!.f });
  expect(matchMotion(refs, frames)).toBeNull();
});
