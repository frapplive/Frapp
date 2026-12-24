import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  chapters: undefined as unknown,
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  // The Window's Toaster reads it.
  usePathname: () => null,
  useRouter: () => ({ replace: state.replace }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useListChapters: () => ({ data: state.chapters }),
}));
// The drawing says nothing.
vi.mock("../../house/house", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHouse: () => ({ arrived: true, hurry: () => undefined }),
  useHouseStage: () => "up",
}));

import { HOME_PATH } from "../../routes";
import { FirstFind } from "./first-find";

const find = <p>Find</p>;
const open = (chapters: unknown) => {
  state.chapters = chapters;
  return render(<FirstFind>{find}</FirstFind>);
};

beforeEach(() => {
  state.replace.mockReset();
  window.history.replaceState(null, "");
});
afterEach(cleanup);

it("is Find for as long as there is no chapter, and the app on the way back to it after", () => {
  // Next's own words in the entry are left in it.
  window.history.replaceState({ __NA: true }, "");
  open([]);
  screen.getByText("Find");
  expect(window.history.state).toMatchObject({ __NA: true });
  cleanup();

  // Nothing is said of a chapter until it is known.
  open(undefined);
  screen.getByText("Find");
  expect(state.replace).not.toHaveBeenCalled();
  cleanup();

  open([{ id: "ch-ktg" }]);
  expect(screen.queryByText("Find")).toBe(null);
  expect(state.replace).toHaveBeenCalledExactlyOnceWith(HOME_PATH);
});

it("goes into the app where the first one comes while it is open", () => {
  const { rerender } = open([]);
  state.chapters = [{ id: "ch-ktg" }];
  rerender(<FirstFind>{find}</FirstFind>);
  expect(state.replace).toHaveBeenCalledExactlyOnceWith(HOME_PATH);
});

it("is Find for a member who asks for another chapter", () => {
  open([{ id: "ch-ktg" }]);
  screen.getByText("Find");
  expect(state.replace).not.toHaveBeenCalled();
});
