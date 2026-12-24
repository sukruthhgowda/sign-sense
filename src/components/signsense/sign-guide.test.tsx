import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { SignGuide } from "./sign-guide";
import { readLibrary } from "@/lib/library";
import shared from "@/signsense-data.json?raw";
const data = readLibrary(JSON.parse(shared));
afterEach(cleanup);
it("shows the recorded A shape and lets the user choose a symbol without camera access", () => {
  const choose = vi.fn();
  render(
    <SignGuide {...data} choice={{ label: "A", motion: false }} choose={choose} close={vi.fn()} />,
  );
  expect(screen.getByRole("img").getAttribute("aria-label")).toMatch(
    /A hand diagram. Curl all four fingers/,
  );
  fireEvent.click(screen.getByLabelText("Next sign"));
  expect(choose).toHaveBeenCalledWith({ label: "B", motion: false });
});
it("plays and scrubs a motion on request", () => {
  render(
    <SignGuide
      {...data}
      choice={{ label: "Hello", motion: true }}
      choose={vi.fn()}
      close={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByLabelText("Play example"));
  expect(screen.getByLabelText("Pause example")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Motion step"), { target: { value: 10 } });
  expect(screen.getByText("11/24")).toBeTruthy();
  expect(screen.getByLabelText("Play example")).toBeTruthy();
});

it("scores each confirmed sign once and releases practice on close", () => {
  const practice: { current: ((label: string, motion: boolean) => void) | null } = {
    current: null,
  };
  const { unmount } = render(
    <SignGuide
      {...data}
      choice={{ label: "A", motion: false }}
      choose={vi.fn()}
      close={vi.fn()}
      practice={practice}
      running
    />,
  );
  fireEvent.click(screen.getByText("Practice"));
  act(() => practice.current?.("B", false));
  expect(screen.getByRole("status").textContent).toContain("Try again");
  act(() => {
    practice.current?.("A", false);
    practice.current?.("A", false);
  });
  expect(screen.getByRole("progressbar")).toHaveProperty("value", 1);
  expect(screen.getByRole("status").textContent).toContain("Matched A");
  unmount();
  expect(practice.current).toBeNull();
});
