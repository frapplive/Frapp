import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Photos } from "./photos";

type Asked = { src: string; onload: () => void; onerror: () => void };
let asked: Asked[];
let changed: number;
let photos: Photos;

beforeEach(() => {
  vi.useFakeTimers();
  asked = [];
  changed = 0;
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 100;
      naturalHeight = 100;
      constructor() {
        asked.push(this as never);
      }
    },
  );
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => ({ drawImage: () => {} }) }),
  });
  photos = new Photos(() => changed++);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("asks once, and shows the picture when it is in", () => {
  expect(photos.of("a", "https://a/1")).toBeNull();
  expect(photos.of("a", "https://a/1")).toBeNull();
  expect(asked.map(({ src }) => src)).toEqual(["https://a/1"]);
  asked[0]?.onload();
  expect(changed).toBe(1);
  expect(photos.of("a", "https://a/1")).not.toBeNull();
});

it("keeps the last picture up until the one at its new address is in", () => {
  photos.of("a", "https://a/1");
  asked[0]?.onload();
  const first = photos.of("a", "https://a/1");
  expect(photos.of("a", "https://a/1?t=2")).toBe(first);
  asked[1]?.onload();
  expect(photos.of("a", "https://a/1?t=2")).not.toBe(first);
  expect(photos.of("a", null)).toBeNull();
});

it("asks again twice when the network drops, and then leaves it", () => {
  photos.of("a", "https://a/1");
  for (let i = 0; i < 6; i++) {
    asked.at(-1)?.onerror();
    vi.advanceTimersByTime(60_000);
  }
  expect(asked).toHaveLength(3);
});
