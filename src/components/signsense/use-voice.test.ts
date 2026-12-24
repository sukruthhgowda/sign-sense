import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useVoice } from "./use-voice";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});
function setup() {
  const engine = Object.assign(new EventTarget(), {
    cancel: vi.fn(),
    speak: vi.fn(),
    getVoices: vi.fn(() => [] as object[]),
  });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal(
    "SpeechSynthesisUtterance",
    class {
      constructor(public text: string) {}
    },
  );
  return engine;
}
it("queues recognized signs and lets manual playback interrupt them", () => {
  const engine = setup();
  const { result, unmount } = renderHook(useVoice);
  act(() => {
    result.current.speak("One", true);
    result.current.speak("Two", true);
  });
  expect(engine.cancel).not.toHaveBeenCalled();
  expect(engine.speak.mock.calls.map((c) => c[0].text)).toEqual(["One", "Two"]);
  act(() => result.current.speak("One Two"));
  expect(engine.cancel).toHaveBeenCalledTimes(1);
  act(() => engine.speak.mock.calls[0]?.[0].onend());
  expect(result.current.playing).toBe(true);
  act(() => result.current.stopVoice());
  expect(result.current.playing).toBe(false);
  unmount();
});
it("selects voices after delayed discovery and remembers speed and preference", () => {
  const engine = setup();
  const first = renderHook(useVoice);
  act(() => first.result.current.changeVoice({ preference: "female", rate: 1.2 }));
  act(() => first.result.current.speak("Test"));
  expect(engine.speak.mock.calls[0]?.[0].pitch).toBe(1.15);
  const voices = ["Microsoft David", "Microsoft Zira"].map((name) => ({
    name,
    voiceURI: name,
    lang: "en-US",
    localService: true,
  }));
  engine.getVoices.mockReturnValue(voices);
  act(() => {
    engine.dispatchEvent(new Event("voiceschanged"));
  });
  act(() => first.result.current.speak("Test"));
  expect(engine.speak.mock.calls[1]?.[0].voice).toBe(voices[1]);
  act(() => first.result.current.changeVoice({ preference: "male" }));
  first.unmount();
  const second = renderHook(useVoice);
  act(() => second.result.current.speak("Test"));
  expect(engine.speak.mock.calls[2]?.[0]).toMatchObject({ rate: 1.2, voice: voices[0] });
  second.unmount();
});
