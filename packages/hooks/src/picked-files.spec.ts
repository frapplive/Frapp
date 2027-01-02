import { renderHook } from "@testing-library/react";
import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { afterEach, expect, it, vi } from "vitest";
import { dropAllKeptDrafts, keptKey } from "./kept-drafts";
import {
  followPickedFiles,
  keptPickedFiles,
  pickedDropNotice,
  pickedFiles,
  useDropGonePicks,
} from "./picked-files";

function makePicks() {
  let held = 0;
  const listeners = new Set<() => void>();
  const set = (count: number) => {
    held = count;
    listeners.forEach((listener) => listener());
  };
  return {
    set,
    files: () => held,
    unsaved: () => held > 0,
    follow: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    clear: () => set(0),
  };
}

const uploads = keptPickedFiles(makePicks);
const albums = keptPickedFiles(makePicks);

afterEach(dropAllKeptDrafts);

it("counts the files of every form, and says what an action would drop of them", () => {
  const moved = vi.fn();
  const stop = followPickedFiles(moved);
  expect(pickedDropNotice("sign-out")).toBeNull();
  uploads.of("House").set(1);
  expect(pickedDropNotice("sign-out")).toBe(
    "1 file you picked isn't uploaded yet. Signing out drops it.",
  );
  uploads.of("Kitchen").set(1);
  albums.of("formal").set(2);
  expect(pickedFiles()).toBe(4);
  expect(moved).toHaveBeenCalledTimes(3);
  expect(hasUnsavedWork()).toBe(true);
  stop();
});

it("keeps a store for each key until the chapter or the account changes", () => {
  const house = uploads.of("House");
  house.set(2);
  expect(uploads.of("House")).toBe(house);
  dropAllKeptDrafts();
  expect(house.files()).toBe(0);
  expect(pickedFiles()).toBe(0);
  expect(uploads.of("House")).not.toBe(house);
});

const at = (id: string) => uploads.of(keptKey(null, null, `folder:${id}`));
const withThere = (
  there: string[] | null,
  how?: Parameters<typeof useDropGonePicks<ReturnType<typeof makePicks>>>[3],
) =>
  renderHook(
    (ids: string[] | null) => useDropGonePicks(uploads, "folder", ids, how),
    { initialProps: there },
  );

it("lets go of what was picked for a folder that has gone, once the folders are known", () => {
  at("house").set(2);
  at("kitchen").set(1);
  at("").set(1);
  const { rerender } = withThere(null);
  expect(pickedFiles()).toBe(4);
  rerender(["kitchen"]);
  expect(pickedFiles()).toBe(2);
  expect(at("kitchen").files()).toBe(1);
  // What was picked for no folder in particular has none to go with.
  expect(at("").files()).toBe(1);
});

it("hands them on first, and leaves one still sending until that ends", () => {
  let sending = true;
  const takeOver = vi.fn((from: ReturnType<typeof makePicks>) =>
    at("").set(from.files()),
  );
  at("house").set(2);
  withThere([], { waits: () => sending, takeOver });
  expect(takeOver).not.toHaveBeenCalled();
  sending = false;
  at("house").set(1);
  expect(takeOver).toHaveBeenCalledOnce();
  expect(at("").files()).toBe(1);
  expect(pickedFiles()).toBe(1);
});
