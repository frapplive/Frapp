import { describe, expect, it } from "vitest";

import { createFactCache, keptByFacts } from "./fact-cache.js";

/** A cache on a clock the test moves, and a read that counts how often it ran. */
function setUp(options: { keptMs?: number; most?: number } = {}) {
  let at = 1_000;
  const cache = createFactCache({ now: () => at, ...options });
  let reads = 0;
  const read = (value = "answer") => () => {
    reads += 1;
    return Promise.resolve(`${value} ${reads}`);
  };
  return { cache, read, reads: () => reads, pass: (ms: number) => (at += ms) };
}

describe("the fact cache", () => {
  it("shares a read on its way, and keeps the answer for the next", async () => {
    const { cache, reads } = setUp();
    let finish: (value: string) => void = () => {};
    const slow = () => {
      return new Promise<string>((resolve) => (finish = resolve));
    };
    const first = cache.kept("a", { areas: ["issues"] }, slow);
    const second = cache.kept("a", { areas: ["issues"] }, () => Promise.resolve("not asked"));
    finish("once");
    expect(await first).toBe("once");
    expect(await second).toBe("once");
    expect(await cache.kept("a", { areas: ["issues"] }, () => Promise.resolve("not asked"))).toBe("once");
    expect(reads()).toBe(0);
  });

  it("reads again once an area it depends on is announced, and not for another area", async () => {
    const { cache, read } = setUp();
    expect(await cache.kept("a", { areas: ["issues", "pulls"] }, read())).toBe("answer 1");
    cache.heard({ areas: ["playbook"], facts: ["playbook"] });
    expect(await cache.kept("a", { areas: ["issues", "pulls"] }, read())).toBe("answer 1");
    cache.heard({ areas: ["pulls"], facts: ["pulls"] });
    expect(await cache.kept("a", { areas: ["issues", "pulls"] }, read())).toBe("answer 2");
  });

  it("drops only the named issue's reads when a change names one, besides its areas'", async () => {
    const { cache, read } = setUp();
    const one = { areas: [], issue: 1 } as const;
    const two = { areas: [], issue: 2 } as const;
    expect(await cache.kept("one", one, read("one"))).toBe("one 1");
    expect(await cache.kept("two", two, read("two"))).toBe("two 2");
    cache.heard({ areas: ["talk"], issue: 1, facts: ["talk", "issue:1"] });
    expect(await cache.kept("one", one, read("one"))).toBe("one 3");
    expect(await cache.kept("two", two, read("two"))).toBe("two 2");
  });

  it("goes by a change's facts, not its areas: a change to one item keeps every list's reads (#7186)", async () => {
    const { cache, read } = setUp();
    const list = { areas: ["issues", "pulls"] } as const;
    const item = keptByFacts(["issues", "issue:7"]);
    expect(item).toEqual({ areas: ["issues"], issue: 7 });
    expect(await cache.kept("list", list, read("list"))).toBe("list 1");
    expect(await cache.kept("item", item, read("item"))).toBe("item 2");
    // What add_comment announces: the server pages still hear its areas, the kept reads only its item.
    cache.heard({ areas: ["issues", "pulls", "agents"], issue: 7, facts: ["issue:7"] });
    expect(await cache.kept("list", list, read("list"))).toBe("list 1");
    expect(await cache.kept("item", item, read("item"))).toBe("item 3");
    // A read that names two items is dropped by a change to either.
    const both = keptByFacts(["issue:7", "issue:9"]);
    expect(both).toEqual({ areas: [], issue: [7, 9] });
    expect(await cache.kept("both", both, read("both"))).toBe("both 4");
    cache.heard({ areas: [], facts: ["issue:9"] });
    expect(await cache.kept("both", both, read("both"))).toBe("both 5");
    // A change that moves the list drops both.
    cache.heard({ areas: ["issues"], issue: 8, facts: ["issues", "issue:8"] });
    expect(await cache.kept("list", list, read("list"))).toBe("list 6");
    expect(await cache.kept("item", item, read("item"))).toBe("item 7");
  });

  it("reads again past its ceiling, its own or the cache's", async () => {
    const { cache, read, pass } = setUp({ keptMs: 60_000 });
    expect(await cache.kept("short", { areas: [], maxMs: 30_000 }, read("short"))).toBe("short 1");
    expect(await cache.kept("long", { areas: [] }, read("long"))).toBe("long 2");
    pass(30_000);
    expect(await cache.kept("short", { areas: [], maxMs: 30_000 }, read("short"))).toBe("short 3");
    expect(await cache.kept("long", { areas: [] }, read("long"))).toBe("long 2");
    pass(30_000);
    expect(await cache.kept("long", { areas: [] }, read("long"))).toBe("long 4");
  });

  it("keeps nothing with a ceiling of 0, which is how a test that writes behind the console's back runs", async () => {
    const { cache, read } = setUp({ keptMs: 0 });
    expect(await cache.kept("a", { areas: [] }, read())).toBe("answer 1");
    expect(await cache.kept("a", { areas: [] }, read())).toBe("answer 2");
    expect(cache.size()).toBe(0);
    expect(cache.tagOf("a", { areas: [] })).toBeNull();
  });

  it("holds at most its size, dropping the one used longest ago", async () => {
    const { cache, read } = setUp({ most: 2 });
    await cache.kept("a", { areas: [] }, read("a"));
    await cache.kept("b", { areas: [] }, read("b"));
    // Using "a" again makes "b" the one used longest ago.
    await cache.kept("a", { areas: [] }, read("a"));
    await cache.kept("c", { areas: [] }, read("c"));
    expect(cache.size()).toBe(2);
    expect(await cache.kept("a", { areas: [] }, read("a"))).toBe("a 1");
    expect(await cache.kept("b", { areas: [] }, read("b"))).toBe("b 4");
  });

  it("does not keep a read that failed", async () => {
    const { cache, read } = setUp();
    await expect(cache.kept("a", { areas: [] }, () => Promise.reject(new Error("no database")))).rejects.toThrow("no database");
    expect(await cache.kept("a", { areas: [] }, read())).toBe("answer 1");
  });

  it("gives one tag to one answer: the same while it stands, a new one once a change makes it stale, none before a read", async () => {
    const { cache, read } = setUp();
    const by = { areas: ["agents"] } as const;
    expect(cache.tagOf("a", by)).toBeNull();
    await cache.kept("a", by, read());
    const tag = cache.tagOf("a", by);
    expect(tag).toMatch(/^"[\w-]{22}"$/);
    expect(cache.tagOf("a", by)).toBe(tag);
    cache.heard({ areas: ["agents"], facts: ["agents"] });
    expect(cache.tagOf("a", by)).toBeNull();
    await cache.kept("a", by, read());
    expect(cache.tagOf("a", by)).not.toBe(tag);
    // Another process (a restart) never gives the same tag to its own first answer.
    const other = createFactCache({ now: () => 1_000 });
    await other.kept("a", by, read());
    expect(other.tagOf("a", by)).not.toBe(tag);
  });

  it("still shows the last answer that landed while a new one is read, however old", async () => {
    const { cache, read, pass } = setUp();
    await cache.kept("a", { areas: [], maxMs: 10 }, read());
    pass(1_000);
    expect(cache.peek<string>("a")).toEqual({ value: "answer 1", at: 1_000 });
    let finish: (value: string) => void = () => {};
    const next = cache.kept("a", { areas: [], maxMs: 10 }, () => new Promise<string>((resolve) => (finish = resolve)));
    expect(cache.peek<string>("a")?.value).toBe("answer 1");
    finish("answer 2");
    await next;
    expect(cache.peek<string>("a")?.value).toBe("answer 2");
    cache.drop("a");
    expect(cache.peek("a")).toBeUndefined();
  });
});
