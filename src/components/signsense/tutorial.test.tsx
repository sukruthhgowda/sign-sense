import { fireEvent, render, screen } from "@testing-library/react";
import { it, expect } from "vitest";
import { Tutorial } from "./tutorial";

it("offers the tutorial on entry, closes it and lets visitors replay it", () => {
  const { unmount } = render(<Tutorial busy={false} />);
  const player = () => screen.getByLabelText("How to sign on camera");
  expect(player()).toHaveAttribute("controls");
  expect(player().querySelector("track")).toHaveAttribute("kind", "captions");
  fireEvent.click(screen.getByText("Skip tutorial"));
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByText("How to use"));
  fireEvent.ended(player());
  fireEvent.click(screen.getByText("Continue"));
  expect(screen.queryByRole("dialog")).toBeNull();
  unmount();
});
