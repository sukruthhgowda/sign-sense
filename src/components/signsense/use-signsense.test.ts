import bundled from "@/signsense-data.json?raw";
import { act, renderHook } from "@testing-library/react";
import { it, vi, expect, afterEach } from "vitest";
import { useSignSense } from "./use-signsense";

const detectForVideo = vi.hoisted(() => vi.fn());
vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: async () => ({}) },
  HandLandmarker: { createFromOptions: async () => ({ detectForVideo, close: vi.fn() }) },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});
it("commits motion and mirrored portrait signs to text and speech once each", async () => {
  let now = 1000;
  let tick = () => {};
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => {
    tick = fn;
    return 1;
  });
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  const { result, unmount } = renderHook(() => useSignSense());
  expect(getUserMedia).not.toHaveBeenCalled();
  const video = { readyState: 2, currentTime: 0, play: vi.fn() };
  const ctx = {
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
  };
  Object.assign(result.current.videoRef, { current: video });
  Object.assign(result.current.canvasRef, { current: { getContext: () => ctx } });
  function feed(elapsed: number) {
    const y = 0.35 + 0.24 * Math.min(1, Math.max(0, (elapsed - 300) / 900));
    detectForVideo.mockReturnValue({
      landmarks: [Array.from({ length: 21 }, (_, i) => ({ x: 0.4 + i * 0.006, y, z: 0 }))],
      handedness: [[{ categoryName: "Right", score: 1 }]],
    });
    now += 50;
    video.currentTime += 0.05;
    tick();
  }
  feed(0);
  await act(async () => {
    await result.current.start();
  });
  act(() => result.current.startMotionRecording("Down"));
  act(() => {
    for (let i = 50; i <= 8050; i += 50) feed(i - 3000);
  });
  expect(result.current.motionLabels).toContain("Down");
  expect(speak).not.toHaveBeenCalled();
  act(() => {
    for (let i = 0; i <= 2200; i += 50) feed(i);
  });
  expect(result.current.sentence.trim()).toBe("Down");
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.calls[0]?.[0].text).toBe("Down");
  // Replay a held pose from a mirrored portrait camera with wrist drift.
  const sample = JSON.parse(bundled).dataset["1"][0];
  Object.assign(video, { videoWidth: 540, videoHeight: 960 });
  act(() => {
    for (let j = 0; j < 55; j++) {
      const landmarks = Array.from({ length: 21 }, (_, i) => ({
        x: 0.5 - sample[3 * i] * 0.4 + 0.022 * Math.sin(j * 0.5),
        y: 0.65 + (sample[3 * i + 1] * 0.4 * 81) / 256,
        z: sample[3 * i + 2] * 0.4,
      }));
      detectForVideo.mockReturnValue({
        landmarks: [landmarks],
        handedness: [[{ categoryName: "Left", score: 0.7 }]],
      });
      now += 50;
      video.currentTime += 0.05;
      tick();
    }
  });
  expect(result.current.sentence.trim()).toBe("Down 1");
  expect(result.current.studio.stats).toMatchObject({total:2,motion:1});
  expect(speak).toHaveBeenCalledTimes(2);
  unmount();
});
