import {
  SEARCH_BURST,
  SEARCH_GAP_MS,
  SEARCH_MINUTE_MAX,
} from "@repo/validation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSearchPace } from "./search-pace";

/** The debounce both search boxes keep, and a letter just as it lets go. */
const LETTER_MS = 201;

describe("createSearchPace", () => {
  let pace: ReturnType<typeof createSearchPace>;
  let sent: { word: string; at: number }[];
  beforeEach(() => {
    vi.useFakeTimers();
    pace = createSearchPace();
    sent = [];
  });
  afterEach(() => vi.useRealTimers());

  /** Asks for `word` as the search box does; the next word stops it. */
  let stop = new AbortController();
  const ask = (word: string) => {
    stop.abort();
    stop = new AbortController();
    void pace.turn(stop.signal).then(
      () => sent.push({ word, at: performance.now() }),
      () => undefined,
    );
  };
  const type = async (words: string) => {
    for (let letters = 3; letters <= words.length; letters += 1) {
      ask(words.slice(0, letters));
      await vi.advanceTimersByTimeAsync(LETTER_MS);
    }
  };
  /** The most that went in any one minute. */
  const busiest = () =>
    Math.max(
      ...sent.map(
        ({ at }) =>
          sent.filter((one) => one.at >= at && one.at < at + 60_000).length,
      ),
    );

  it("sends a name typed slowly letter by letter, with no wait", async () => {
    const name = "Winter formal set";
    await type(name);
    expect(sent.map(({ word }) => word)).toEqual(
      Array.from({ length: name.length - 2 }, (_, i) => name.slice(0, i + 3)),
    );
  });

  it("stays under the API's limit however long somebody types, and ends on what they typed", async () => {
    const name = "The annual alumni and family weekend planning committee";
    for (let again = 0; again < 25; again += 1) await type(name);
    await vi.advanceTimersByTimeAsync(SEARCH_GAP_MS);
    expect(busiest()).toBeGreaterThan(60);
    expect(busiest()).toBeLessThan(SEARCH_MINUTE_MAX);
    expect(sent.at(-1)?.word).toBe(name);
  });

  it("drops a search that waits once another is typed", async () => {
    for (let one = 0; one < SEARCH_BURST; one += 1) await pace.turn();
    ask("alu");
    await vi.advanceTimersByTimeAsync(SEARCH_GAP_MS / 2);
    ask("alum");
    await vi.advanceTimersByTimeAsync(SEARCH_GAP_MS);
    expect(sent.map(({ word }) => word)).toEqual(["alum"]);
  });

  it("holds every search until the API lets go, and says so meanwhile", async () => {
    const heard = vi.fn();
    const unsubscribe = pace.subscribe(heard);
    pace.hold("37");
    expect(pace.isHeld()).toBe(true);
    ask("alumni");
    await vi.advanceTimersByTimeAsync(36_999);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent.map(({ word }) => word)).toEqual(["alumni"]);
    expect(pace.isHeld()).toBe(false);
    expect(heard).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it("waits a minute when the refusal names no time", async () => {
    pace.hold(null);
    ask("alumni");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toHaveLength(1);
  });
});
