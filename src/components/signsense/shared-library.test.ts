import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useSignSense } from "./use-signsense";
import bundled from "@/signsense-data.json?raw";
import { readLibrary } from "@/lib/library";

it("opens the shared vocabulary without overriding earlier browser recordings", () => {
  const original = JSON.stringify({ older: [Array(126).fill(0.1)] });
  localStorage.setItem("signsense.dataset.v2", original);
  const { result, unmount } = renderHook(() => useSignSense());
  const shared = readLibrary(JSON.parse(bundled));
  expect(result.current.model?.labels).toEqual(shared.model?.labels);
  expect(result.current.motionLabels).toEqual(Object.keys(shared.motion));
  act(() => result.current.switchLibrary("browser"));
  expect(result.current.labels).toEqual(["older"]);
  act(() => result.current.switchLibrary("shared"));
  expect(result.current.source).toBe("shared");
  expect(localStorage.getItem("signsense.dataset.v2")).toBe(original);
  unmount();
  localStorage.clear();
});

it("recovers a draft when only background samples invalidated the shared model", () => {
  const shared = readLibrary(JSON.parse(bundled));
  const draft = { ...shared.dataset, __none__: [Array(126).fill(0.2)] };
  localStorage.setItem("draft.signsense.dataset.v2", JSON.stringify(draft));
  localStorage.setItem("signsense.source", "draft");
  const { result, unmount } = renderHook(() => useSignSense());
  expect(result.current.model?.labels).toEqual(shared.model?.labels);
  expect(result.current.dataset["__none__"]).toBeUndefined();
  unmount();
  localStorage.clear();
});
