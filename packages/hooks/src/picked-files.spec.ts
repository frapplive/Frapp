import { hasUnsavedWork } from "@repo/chat-core/unsaved-work";
import { afterEach, expect, it, vi } from "vitest";
import { dropAllKeptDrafts } from "./kept-drafts";
import {
  followPickedFiles,
  keptPickedFiles,
  pickedDropNotice,
  pickedFiles,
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
  uploads("House").set(1);
  expect(pickedDropNotice("sign-out")).toBe(
    "1 file you picked isn't uploaded yet. Signing out drops it.",
  );
  uploads("Kitchen").set(1);
  albums("formal").set(2);
  expect(pickedFiles()).toBe(4);
  expect(moved).toHaveBeenCalledTimes(3);
  expect(hasUnsavedWork()).toBe(true);
  stop();
});

it("keeps a store for each key until the chapter or the account changes", () => {
  const house = uploads("House");
  house.set(2);
  expect(uploads("House")).toBe(house);
  dropAllKeptDrafts();
  expect(house.files()).toBe(0);
  expect(pickedFiles()).toBe(0);
  expect(uploads("House")).not.toBe(house);
});
